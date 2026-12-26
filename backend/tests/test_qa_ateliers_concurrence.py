"""QA Sprint 8 : concurrence transactionnelle des ateliers et réservations (PostgreSQL réelle)."""

import threading
from datetime import timedelta

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.models import Atelier, Presence, Reservation, Role, StatutAtelier, StatutPresence, StatutReservation
from app.services import ateliers as service
from app.services.ateliers import ErreurAtelier
from tests.conftest import creer_utilisateur
from tests.fabriques_ateliers import creer_apprenant_pret, creer_atelier, creer_formateur


def _en_parallele(appels):
    """Exécute des appels de service dans des sessions distinctes et renvoie leurs résultats dans l'ordre."""
    depart = threading.Barrier(len(appels))
    resultats: list[str | None] = [None] * len(appels)
    erreurs_inattendues: list[BaseException] = []
    verrou = threading.Lock()

    def travail(index: int, fonction, args, kwargs) -> None:
        with SessionLocal() as session:
            try:
                depart.wait(timeout=15)
                resultat = fonction(session, *args, **kwargs)
            except ErreurAtelier as erreur:
                resultat = erreur.code.value
            except BaseException as erreur:  # capture pour échouer explicitement après jointure
                with verrou:
                    erreurs_inattendues.append(erreur)
                return
            resultats[index] = resultat

    fils = [
        threading.Thread(target=travail, args=(index, fonction, args, kwargs))
        for index, (fonction, args, kwargs) in enumerate(appels)
    ]
    for fil in fils:
        fil.start()
    for fil in fils:
        fil.join(timeout=60)
    assert all(not fil.is_alive() for fil in fils)
    assert erreurs_inattendues == []
    return resultats


def _reserver(session, id_apprenant: int, id_atelier: int) -> str:
    reservation = service.reserver(session, id_apprenant, id_atelier)
    return f"ok:{reservation.id_reservation}"


def _annuler(session, id_apprenant: int, id_reservation: int) -> str:
    resultat = service.annuler_reservation(session, id_apprenant, id_reservation)
    return f"ok:{resultat.reservation.statut.value}"


def _modifier_atelier(session, id_atelier: int, changements: dict) -> str:
    atelier = service.modifier_atelier(session, id_atelier, changements)
    return f"ok:{atelier.titre}:{atelier.salle}"


def _annuler_atelier(session, id_atelier: int, id_auteur: int) -> str:
    resultat = service.annuler_atelier(session, id_atelier, id_auteur=id_auteur, motif="Annulation concurrente")
    return f"ok:{len(resultat.ids_apprenants)}"


def _enregistrer_presence(session, id_atelier: int, id_reservation: int, statut, id_formateur: int) -> str:
    participant = service.enregistrer_presence(session, id_atelier, id_reservation, statut, id_formateur)
    return f"ok:{participant.statut_presence.value}"


class TestConcurrenceReservations:
    def test_meme_apprenant_deux_demandes_simultanees_sur_le_meme_atelier(self, db):
        atelier = creer_atelier(db, creer_formateur(db))
        apprenant = creer_apprenant_pret(db)

        resultats = _en_parallele([(_reserver, (apprenant.id_user, atelier.id_atelier), {})] * 2)

        issues = sorted(str(resultat).split(":")[0] for resultat in resultats)
        assert issues == ["DOUBLE_RESERVATION", "ok"]
        assert service.nombre_confirmees(db, atelier.id_atelier) == 1
        assert db.scalar(select(func.count()).select_from(Reservation)) == 1

    def test_plusieurs_reservations_simultanees_ne_depassent_pas_la_capacite(self, db):
        atelier = creer_atelier(db, creer_formateur(db), capacite=8)
        candidats = [creer_apprenant_pret(db, f"qa{i}@exemple.com").id_user for i in range(7)]
        for id_apprenant in candidats[:7]:
            service.reserver(db, id_apprenant, atelier.id_atelier)

        # 5 candidats pour 1 seule place restante
        derniers = [creer_apprenant_pret(db, f"qad{i}@exemple.com").id_user for i in range(5)]
        resultats = _en_parallele([(_reserver, (id_apprenant, atelier.id_atelier), {}) for id_apprenant in derniers])

        issues = [str(resultat).split(":")[0] for resultat in resultats]
        assert issues.count("ok") == 1
        assert issues.count("ATELIER_COMPLET") == 4
        assert service.nombre_confirmees(db, atelier.id_atelier) == 8
        db.expire_all()
        assert db.get(Atelier, atelier.id_atelier).statut == StatutAtelier.COMPLET


class TestConcurrenceAnnulations:
    def test_deux_annulations_simultanees_de_la_meme_reservation(self, db):
        atelier = creer_atelier(db, creer_formateur(db), dans=timedelta(days=3))
        apprenant = creer_apprenant_pret(db)
        reservation = service.reserver(db, apprenant.id_user, atelier.id_atelier)

        resultats = _en_parallele(
            [
                (_annuler, (apprenant.id_user, reservation.id_reservation), {}),
                (_annuler, (apprenant.id_user, reservation.id_reservation), {}),
            ]
        )

        issues = sorted(str(resultat).split(":")[0] for resultat in resultats)
        assert issues == ["ANNULATION_IMPOSSIBLE", "ok"]
        db.expire_all()
        persistee = db.get(Reservation, reservation.id_reservation)
        assert persistee.statut == StatutReservation.ANNULEE
        assert persistee.date_annulation is not None
        assert persistee.annulee_par == apprenant.id_user
        assert db.scalar(select(func.count()).select_from(Reservation)) == 1

    def test_reservation_et_annulation_par_le_centre_simultanees(self, db):
        atelier = creer_atelier(db, creer_formateur(db), dans=timedelta(days=3))
        apprenant = creer_apprenant_pret(db)
        admin = creer_utilisateur(db, Role.ADMINISTRATEUR, email="admin.qa@exemple.com")

        resultats = _en_parallele(
            [
                (_reserver, (apprenant.id_user, atelier.id_atelier), {}),
                (_annuler_atelier, (atelier.id_atelier, admin.id_user), {}),
            ]
        )

        reserve, annulation = (str(resultat) for resultat in resultats)
        assert annulation.startswith("ok:")
        db.expire_all()
        persistee = db.get(Atelier, atelier.id_atelier)
        assert (persistee.statut, persistee.motif_annulation) == (
            StatutAtelier.ANNULE,
            "Annulation concurrente",
        )
        reservations = db.scalars(select(Reservation).where(Reservation.id_atelier == atelier.id_atelier)).all()
        assert all(r.statut == StatutReservation.ANNULEE for r in reservations)
        if reserve.startswith("ok:"):
            assert annulation == "ok:1"
            assert len(reservations) == 1
            assert reservations[0].annulee_par == admin.id_user
            assert reservations[0].date_annulation is not None
        else:
            assert reserve == "ATELIER_NON_OUVERT"
            assert annulation == "ok:0"
            assert reservations == []


class TestConcurrenceModifications:
    def test_deux_modifications_simultanees_du_meme_atelier_conserve_les_deux_changements(self, db):
        atelier = creer_atelier(db, creer_formateur(db))

        resultats = _en_parallele(
            [
                (_modifier_atelier, (atelier.id_atelier, {"titre": "Titre QA"}), {}),
                (_modifier_atelier, (atelier.id_atelier, {"salle": "Salle QA"}), {}),
            ]
        )

        assert sorted(str(resultat).split(":")[0] for resultat in resultats) == ["ok", "ok"]
        db.expire_all()
        persistee = db.get(Atelier, atelier.id_atelier)
        assert (persistee.titre, persistee.salle) == ("Titre QA", "Salle QA")


class TestConcurrencePresences:
    def test_deux_saisies_simultanees_conservent_une_seule_presence(self, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant = creer_apprenant_pret(db)
        reservation = service.reserver(db, apprenant.id_user, atelier.id_atelier)

        resultats = _en_parallele(
            [
                (
                    _enregistrer_presence,
                    (atelier.id_atelier, reservation.id_reservation, StatutPresence.PRESENT, formateur.id_user),
                    {},
                ),
                (
                    _enregistrer_presence,
                    (atelier.id_atelier, reservation.id_reservation, StatutPresence.ABSENT, formateur.id_user),
                    {},
                ),
            ]
        )

        assert sorted(str(resultat).split(":")[0] for resultat in resultats) == ["ok", "ok"]
        assert db.scalar(select(func.count()).select_from(Presence)) == 1
        presence = db.scalar(select(Presence))
        assert presence.statut_presence in {StatutPresence.PRESENT, StatutPresence.ABSENT}
        assert presence.saisi_par == formateur.id_user
        assert presence.date_saisie_presence is not None
