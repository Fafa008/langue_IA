"""US60 : annulation d'un atelier notifiée aux inscrits avec son motif, et rappel 24 h avant sans doublon."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import main
from app.core.config import get_settings
from app.main import app
from app.models import Reservation, StatutAtelier, StatutReservation, StatutUtilisateur
from app.services import email as service_email
from app.services import notifications_ateliers as notifications
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import creer_atelier, creer_formateur

API = "/api/v1"
MOTIF = "Le formateur est souffrant."


@pytest.fixture
def boite(monkeypatch):
    """E-mails qui seraient envoyés : (destinataire, sujet, corps)."""
    envoyes: list[tuple[str, str, str]] = []
    monkeypatch.setattr(service_email, "envoyer_email", lambda *message: envoyes.append(message))
    return envoyes


def _inscrire(db, atelier, adresse, **champs):
    apprenant = creer_utilisateur(db, email=adresse)
    reservation = Reservation(
        id_apprenant=apprenant.id_user, id_atelier=atelier.id_atelier, date_reservation=datetime.now(UTC), **champs
    )
    db.add(reservation)
    db.commit()
    return apprenant, reservation


class TestAnnulationParLeCentre:
    def _annuler(self, client, atelier, en_tete, motif=MOTIF):
        return client.post(f"{API}/ateliers/{atelier.id_atelier}/annuler", json={"motif": motif}, headers=en_tete)

    def test_inscrits_prevenus_avec_le_motif(self, client, db, admin_entete, boite):
        atelier = creer_atelier(db, creer_formateur(db))
        rova, _ = _inscrire(db, atelier, "rova@exemple.com")
        _inscrire(db, atelier, "mamy@exemple.com")
        _inscrire(
            db,
            atelier,
            "parti@exemple.com",
            statut=StatutReservation.ANNULEE,
            date_annulation=datetime.now(UTC) + timedelta(seconds=1),
        )

        reponse = self._annuler(client, atelier, admin_entete, f"  {MOTIF}  ")
        assert reponse.status_code == 200
        assert (reponse.json()["statut"], reponse.json()["motif_annulation"]) == ("ANNULE", MOTIF)

        # Seules les réservations confirmées sont concernées, un message par inscrit
        assert [m[0] for m in boite] == ["rova@exemple.com", "mamy@exemple.com"]
        _, sujet, corps = boite[0]
        assert sujet == "Atelier annulé : Conversation – La Digithèque"
        assert f"Motif : {MOTIF}" in corps

        # Visible dans l'interface : statut, date et motif
        params = {"a_venir": False}
        mes = client.get(f"{API}/reservations/mes", params=params, headers=entete(rova)).json()
        assert (mes[0]["statut"], mes[0]["date_annulation"] is not None) == ("ANNULEE", True)
        assert (mes[0]["atelier"]["statut"], mes[0]["atelier"]["motif_annulation"]) == ("ANNULE", MOTIF)

    def test_seconde_annulation_sans_nouvel_email(self, client, db, admin_entete, boite):
        atelier = creer_atelier(db, creer_formateur(db))
        _inscrire(db, atelier, "rova@exemple.com")
        self._annuler(client, atelier, admin_entete)
        reponse = self._annuler(client, atelier, admin_entete, "Une autre raison")
        assert (reponse.status_code, reponse.json()["motif_annulation"]) == (200, MOTIF)
        assert len(boite) == 1

    def test_sans_inscrit_aucun_email(self, client, db, admin_entete, boite):
        atelier = creer_atelier(db, creer_formateur(db))
        assert self._annuler(client, atelier, admin_entete).status_code == 200
        assert boite == []

    @pytest.mark.parametrize("corps", [None, {}, {"motif": "   "}, {"motif": "abcd"}, {"motif": "x" * 501}])
    def test_motif_obligatoire(self, client, db, admin_entete, boite, corps):
        atelier = creer_atelier(db, creer_formateur(db))
        _inscrire(db, atelier, "rova@exemple.com")
        reponse = client.post(f"{API}/ateliers/{atelier.id_atelier}/annuler", json=corps, headers=admin_entete)
        assert reponse.status_code == 422
        db.refresh(atelier)
        assert (atelier.statut, boite) == (StatutAtelier.OUVERT, [])

    def test_atelier_non_annule_sans_motif(self, client, db, admin_entete):
        atelier = creer_atelier(db, creer_formateur(db))
        detail = client.get(f"{API}/ateliers/{atelier.id_atelier}", headers=admin_entete).json()
        assert detail["motif_annulation"] is None


class TestRappel:
    def test_un_seul_rappel_par_reservation(self, db, boite):
        atelier = creer_atelier(db, creer_formateur(db), dans=timedelta(hours=23))
        _, reservation = _inscrire(db, atelier, "rova@exemple.com")
        instant = datetime.now(UTC)

        assert notifications.envoyer_rappels(db, instant) == 1
        assert notifications.envoyer_rappels(db, instant + timedelta(minutes=15)) == 0
        assert [m[0] for m in boite] == ["rova@exemple.com"]
        assert "Salle Tana" in boite[0][2]
        db.refresh(reservation)
        assert reservation.rappel_envoye_le == instant

    @pytest.mark.parametrize(
        ("avant", "attendu"),
        [
            (timedelta(hours=24, seconds=1), 0),
            (timedelta(hours=24), 1),
            (timedelta(minutes=1), 1),
            (timedelta(0), 0),
        ],
    )
    def test_bornes_des_24_h(self, db, boite, avant, attendu):
        atelier = creer_atelier(db, creer_formateur(db))
        _inscrire(db, atelier, "rova@exemple.com")
        assert notifications.envoyer_rappels(db, atelier.date_heure - avant) == attendu
        assert len(boite) == attendu

    def test_seules_les_reservations_confirmees_d_un_atelier_maintenu(self, db, boite):
        formateur = creer_formateur(db)
        maintenu = creer_atelier(db, formateur, dans=timedelta(hours=10))
        annule = creer_atelier(db, formateur, dans=timedelta(hours=14), statut=StatutAtelier.ANNULE)
        _inscrire(
            db,
            maintenu,
            "parti@exemple.com",
            statut=StatutReservation.ANNULEE,
            date_annulation=datetime.now(UTC) + timedelta(seconds=1),
        )
        suspendu, _ = _inscrire(db, maintenu, "suspendu@exemple.com")
        suspendu.statut = StatutUtilisateur.SUSPENDU
        _inscrire(db, annule, "rova@exemple.com")
        db.commit()
        assert notifications.envoyer_rappels(db) == 0
        assert boite == []

    def test_deux_passages_concurrents_sans_doublon(self, db, boite):
        from concurrent.futures import ThreadPoolExecutor

        atelier = creer_atelier(db, creer_formateur(db), dans=timedelta(hours=5))
        for i in range(4):
            _inscrire(db, atelier, f"a{i}@exemple.com")

        with ThreadPoolExecutor(4) as fils:
            for passage in [fils.submit(notifications._passage) for _ in range(4)]:
                passage.result()
        assert sorted(m[0] for m in boite) == [f"a{i}@exemple.com" for i in range(4)]


class TestTacheDeFond:
    @pytest.mark.parametrize("actif", [True, False])
    def test_lancee_seulement_si_activee(self, monkeypatch, actif):
        etats = []

        async def boucle():
            etats.append("lancee")
            try:
                await asyncio.Event().wait()
            finally:
                etats.append("arretee")

        monkeypatch.setattr(main, "boucle_rappels", boucle)
        monkeypatch.setattr(get_settings(), "rappel_ateliers_actif", actif)
        with TestClient(app) as client:
            assert client.get("/health").status_code == 200
        assert etats == (["lancee", "arretee"] if actif else [])

    def test_une_erreur_n_arrete_pas_la_boucle(self, monkeypatch):
        passages = []

        def passage():
            passages.append(1)
            if len(passages) == 1:
                raise RuntimeError("base indisponible")

        async def attente(secondes):
            assert secondes == 15 * 60
            if len(passages) == 2:
                raise asyncio.CancelledError

        monkeypatch.setattr(notifications, "_passage", passage)
        monkeypatch.setattr(notifications.asyncio, "sleep", attente)
        with pytest.raises(asyncio.CancelledError):
            asyncio.run(notifications.boucle_rappels())
        assert len(passages) == 2


class TestMessages:
    def test_date_en_heure_du_centre_et_titre_sur_une_ligne(self, boite):
        debut = datetime(2026, 12, 3, 22, 30, tzinfo=UTC)
        service_email.envoyer_rappel_atelier("a@exemple.com", "Rova", "Small\ntalk", debut, "S1")
        assert boite[0][1] == "Rappel : atelier Small talk – La Digithèque"
        assert "vendredi 4 décembre 2026 à 01:30 (heure d'Antananarivo)" in boite[0][2]
