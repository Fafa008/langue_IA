"""QA Sprint 8 : parcours complets API (A réservation, B annulation anticipée, C annulation tardive,
D annulation par le centre, E parcours multirôle)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.models import Presence, Reservation, StatutPresence, StatutReservation
from tests.conftest import entete
from tests.fabriques_ateliers import creer_apprenant_pret, creer_formateur

API = "/api/v1"


def _date_dans(delta: timedelta) -> str:
    return (datetime.now(UTC) + delta).replace(microsecond=0).isoformat()


def _creer_atelier_api(client, admin_entete, formateur, *, code_niveau="B1", delta=timedelta(days=5)):
    reponse = client.post(
        f"{API}/ateliers",
        json={
            "titre": "Atelier parcours QA",
            "description": "Parcours de bout en bout.",
            "date_heure": _date_dans(delta),
            "duree": 60,
            "capacite_max": 8,
            "salle": "Salle QA",
            "id_formateur": formateur.id_user,
            "code_langue": "en",
            "code_niveau": code_niveau,
        },
        headers=admin_entete,
    )
    assert reponse.status_code == 201, reponse.text
    return reponse.json()


class TestParcoursAReservationNormale:
    def test_creation_visibilite_reservation_places_et_espace_personnel(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        apprenant = creer_apprenant_pret(db)
        headers = entete(apprenant)

        atelier = _creer_atelier_api(client, admin_entete, formateur)
        id_atelier = atelier["id_atelier"]

        # Visible dans le calendrier général (liste filtrable) et réservable.
        page = client.get(
            f"{API}/ateliers",
            params={"a_partir_du": _date_dans(timedelta(days=1)), "code_langue": "en"},
            headers=headers,
        ).json()
        item = next(a for a in page["items"] if a["id_atelier"] == id_atelier)
        assert (item["statut"], item["places_restantes"], item["capacite_max"]) == ("OUVERT", 8, 8)

        detail = client.get(f"{API}/ateliers/{id_atelier}", headers=headers).json()
        assert (detail["statut"], detail["places_restantes"], detail["reservable"]) == ("OUVERT", 8, True)

        reservation = client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=headers)
        assert reservation.status_code == 201
        corps = reservation.json()
        assert (corps["statut"], corps["id_atelier"], corps["date_annulation"]) == ("CONFIRMEE", id_atelier, None)

        detail = client.get(f"{API}/ateliers/{id_atelier}", headers=headers).json()
        assert detail["places_restantes"] == 7
        assert detail["ma_reservation"] == {
            "id_reservation": corps["id_reservation"],
            "statut": "CONFIRMEE",
        }
        mes = client.get(f"{API}/reservations/mes", headers=headers).json()
        assert [(r["id_reservation"], r["id_atelier"], r["statut"]) for r in mes] == [
            (corps["id_reservation"], id_atelier, "CONFIRMEE")
        ]


class TestParcoursBAnnulationAnticipee:
    def test_annulation_plus_de_24h_persiste_la_trace_et_libere_la_place(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        apprenant = creer_apprenant_pret(db)
        headers = entete(apprenant)
        atelier = _creer_atelier_api(client, admin_entete, formateur, delta=timedelta(days=5))
        id_atelier = atelier["id_atelier"]
        reservation = client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=headers).json()
        id_reservation = reservation["id_reservation"]

        reponse = client.delete(f"{API}/reservations/{id_reservation}", headers=headers)
        assert reponse.status_code == 200
        corps = reponse.json()
        assert (corps["reservation"]["statut"], corps["quota_restitue"]) == ("ANNULEE", None)
        assert corps["reservation"]["date_annulation"] is not None

        db.expire_all()
        persistee = db.get(Reservation, id_reservation)
        assert persistee.statut == StatutReservation.ANNULEE
        assert persistee.date_annulation is not None
        assert persistee.annulee_par == apprenant.id_user

        detail = client.get(f"{API}/ateliers/{id_atelier}", headers=headers).json()
        assert (detail["statut"], detail["places_restantes"], detail["ma_reservation"]) == ("OUVERT", 8, None)

        autre = creer_apprenant_pret(db, "autre.qa@exemple.com")
        assert client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=entete(autre)).status_code == 201


class TestParcoursCAnnulationTardive:
    def test_annulation_moins_de_24h_refusee_sans_etat_incoherent(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        apprenant = creer_apprenant_pret(db)
        headers = entete(apprenant)
        atelier = _creer_atelier_api(client, admin_entete, formateur, delta=timedelta(hours=23))
        id_atelier = atelier["id_atelier"]
        reservation = client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=headers).json()
        id_reservation = reservation["id_reservation"]

        reponse = client.delete(f"{API}/reservations/{id_reservation}", headers=headers)
        assert reponse.status_code == 409
        assert reponse.json() == {
            "detail": "L'annulation n'est plus possible à moins de 24 h du début de l'atelier.",
            "code": "DELAI_ANNULATION_DEPASSE",
        }

        db.expire_all()
        persistee = db.get(Reservation, id_reservation)
        assert (persistee.statut, persistee.date_annulation, persistee.annulee_par) == (
            StatutReservation.CONFIRMEE,
            None,
            None,
        )
        detail = client.get(f"{API}/ateliers/{id_atelier}", headers=headers).json()
        assert (detail["statut"], detail["places_restantes"]) == ("OUVERT", 7)


class TestParcoursDAnnulationParLeCentre:
    def test_annulation_centre_avec_motif_annule_reservations_et_rend_atelier_non_reservable(
        self, client, db, admin, admin_entete
    ):
        formateur = creer_formateur(db)
        premier = creer_apprenant_pret(db, "premier.qa@exemple.com")
        second = creer_apprenant_pret(db, "second.qa@exemple.com")
        troisieme = creer_apprenant_pret(db, "troisieme.qa@exemple.com")
        atelier = _creer_atelier_api(client, admin_entete, formateur)
        id_atelier = atelier["id_atelier"]
        reservations = [
            client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=entete(apprenant)).json()
            for apprenant in (premier, second)
        ]

        reponse = client.post(
            f"{API}/ateliers/{id_atelier}/annuler",
            json={"motif": "Formateur malade"},
            headers=admin_entete,
        )
        assert reponse.status_code == 200
        assert (reponse.json()["statut"], reponse.json()["motif_annulation"]) == ("ANNULE", "Formateur malade")

        db.expire_all()
        for reservation in reservations:
            persistee = db.get(Reservation, reservation["id_reservation"])
            assert persistee.statut == StatutReservation.ANNULEE
            assert persistee.date_annulation is not None
            assert persistee.annulee_par == admin.id_user

        detail = client.get(f"{API}/ateliers/{id_atelier}", headers=entete(premier)).json()
        assert (detail["statut"], detail["motif_annulation"]) == ("ANNULE", "Formateur malade")
        assert (detail["reservable"], detail["raison_non_reservable"]) == (False, "ATELIER_NON_OUVERT")

        refus = client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=entete(troisieme))
        assert refus.status_code == 409
        assert refus.json()["code"] == "ATELIER_NON_OUVERT"

        historique = client.get(f"{API}/reservations/mes", params={"a_venir": False}, headers=entete(premier)).json()
        assert historique[0]["statut"] == "ANNULEE"
        assert (historique[0]["atelier"]["statut"], historique[0]["atelier"]["motif_annulation"]) == (
            "ANNULE",
            "Formateur malade",
        )
        assert client.get(f"{API}/ateliers/{id_atelier}/presences", headers=admin_entete).json() == []


class TestParcoursEMultirole:
    def test_admin_formateur_apprenant_voient_des_donnees_coherentes_et_presence_suivie(self, client, db, admin_entete):
        hery = creer_formateur(db)
        lova = creer_formateur(db, "lova.qa@exemple.com")
        apprenant = creer_apprenant_pret(db)
        autre = creer_apprenant_pret(db, "autre.qa@exemple.com")
        atelier = _creer_atelier_api(client, admin_entete, hery)
        id_atelier = atelier["id_atelier"]
        reservation = client.post(f"{API}/ateliers/{id_atelier}/reservations", headers=entete(apprenant)).json()
        id_reservation = reservation["id_reservation"]

        # Espace administrateur : atelier et compteur à jour.
        admin_liste = client.get(f"{API}/ateliers", headers=admin_entete).json()["items"]
        admin_atelier = next(a for a in admin_liste if a["id_atelier"] == id_atelier)
        assert (admin_atelier["places_restantes"], admin_atelier["capacite_max"]) == (7, 8)

        # Espace formateur : seulement ses ateliers, avec inscrits et présences.
        formateur_liste = client.get(f"{API}/formateur/ateliers", headers=entete(hery)).json()
        son_atelier = next(a for a in formateur_liste["a_venir"] if a["id_atelier"] == id_atelier)
        assert (son_atelier["nombre_inscrits"], son_atelier["places_restantes"]) == (1, 7)
        assert all(
            a["id_atelier"] != id_atelier
            for a in client.get(f"{API}/formateur/ateliers", headers=entete(lova)).json()["a_venir"]
        )

        inscrits = client.get(f"{API}/ateliers/{id_atelier}/inscrits", headers=entete(hery))
        assert inscrits.status_code == 200
        assert inscrits.json() == [{"id_user": apprenant.id_user, "nom": "RAKOTO", "prenom": "Rova"}]
        assert "exemple.com" not in inscrits.text and "mot_de_passe" not in inscrits.text
        assert client.get(f"{API}/ateliers/{id_atelier}/inscrits", headers=entete(lova)).status_code == 403

        presences = client.get(f"{API}/ateliers/{id_atelier}/presences", headers=entete(hery)).json()
        assert [(p["id_reservation"], p["statut_presence"]) for p in presences] == [(id_reservation, "NON_RENSEIGNE")]

        enregistrement = client.put(
            f"{API}/ateliers/{id_atelier}/reservations/{id_reservation}/presence",
            json={"statut_presence": "PRESENT"},
            headers=entete(hery),
        )
        assert enregistrement.status_code == 200
        assert enregistrement.json()["statut_presence"] == "PRESENT"
        db.expire_all()
        presence = db.scalar(select(Presence))
        assert (presence.statut_presence, presence.saisi_par) == (StatutPresence.PRESENT, hery.id_user)
        assert db.scalar(select(func.count()).select_from(Presence)) == 1
        assert (
            client.get(f"{API}/ateliers/{id_atelier}/presences", headers=admin_entete).json()[0]["statut_presence"]
            == "PRESENT"
        )

        # Espace apprenant : sa réservation existe, celle d'un autre non ; il ne peut pas saisir la présence.
        mes = client.get(f"{API}/reservations/mes", headers=entete(apprenant)).json()
        assert [(r["id_reservation"], r["statut"]) for r in mes] == [(id_reservation, "CONFIRMEE")]
        assert client.get(f"{API}/reservations/mes", headers=entete(autre)).json() == []
        assert (
            client.put(
                f"{API}/ateliers/{id_atelier}/reservations/{id_reservation}/presence",
                json={"statut_presence": "ABSENT"},
                headers=entete(apprenant),
            ).status_code
            == 403
        )
        assert (
            client.put(
                f"{API}/ateliers/{id_atelier}/reservations/{id_reservation}/presence",
                json={"statut_presence": "ABSENT"},
                headers=admin_entete,
            ).status_code
            == 403
        )
        corps_invalide = {"titre": "Interdit", "code_langue": "en"}
        assert client.post(f"{API}/ateliers", json=corps_invalide, headers=entete(hery)).status_code == 403
        assert client.post(f"{API}/ateliers", json=corps_invalide, headers=entete(apprenant)).status_code == 403
        assert db.scalar(select(Reservation.statut).where(Reservation.id_reservation == id_reservation)) == (
            StatutReservation.CONFIRMEE
        )
        assert db.scalar(select(func.count()).select_from(Reservation)) == 1
