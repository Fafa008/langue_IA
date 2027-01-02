"""US65 : suivi des présences d'un atelier (formateur responsable, consultation administrateur en lecture seule)."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.models import Presence, Reservation, Role, StatutPresence, StatutReservation
from app.services import ateliers as service
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import (
    ajouter_abonnement,
    ajouter_diagnostic,
    creer_apprenant_pret,
    creer_atelier,
    creer_formateur,
)

API = "/api/v1"


def _inscrire(client, db, atelier, email: str, prenom: str, nom: str):
    apprenant = creer_utilisateur(db, Role.APPRENANT, email=email, prenom=prenom, nom=nom)
    ajouter_diagnostic(db, apprenant, "en", "B2")
    ajouter_abonnement(db, apprenant)
    reponse = client.post(
        f"{API}/ateliers/{atelier.id_atelier}/reservations",
        headers=entete(apprenant),
    )
    assert reponse.status_code == 201
    return apprenant, reponse.json()


def _participants(client, db, atelier, formateur):
    reponse = client.get(f"{API}/ateliers/{atelier.id_atelier}/presences", headers=entete(formateur))
    assert reponse.status_code == 200
    return reponse.json()


class TestConsultationPresences:
    def test_formateur_consulte_les_reservations_confirmees_par_defaut_non_renseigne(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant_zora, reservation_zora = _inscrire(client, db, atelier, "zora@exemple.com", "Zora", "ZEBU")
        apprenant_aina, reservation_aina = _inscrire(client, db, atelier, "aina@exemple.com", "Aina", "ALPHA")
        annulee, reservation_annulee = _inscrire(client, db, atelier, "annule@exemple.com", "Annulé", "BETA")
        assert (
            client.delete(
                f"{API}/reservations/{reservation_annulee['id_reservation']}",
                headers=entete(annulee),
            ).status_code
            == 200
        )

        participants = _participants(client, db, atelier, formateur)
        assert participants == [
            {
                "id_reservation": reservation_aina["id_reservation"],
                "id_user": apprenant_aina.id_user,
                "nom": "ALPHA",
                "prenom": "Aina",
                "statut_presence": "NON_RENSEIGNE",
                "date_saisie_presence": None,
            },
            {
                "id_reservation": reservation_zora["id_reservation"],
                "id_user": apprenant_zora.id_user,
                "nom": "ZEBU",
                "prenom": "Zora",
                "statut_presence": "NON_RENSEIGNE",
                "date_saisie_presence": None,
            },
        ]
        assert "annule@exemple.com" not in str(participants)
        assert "mot_de_passe" not in str(participants)

    def test_administrateur_consulte_en_lecture_seule(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant, reservation = _inscrire(client, db, atelier, "rova@exemple.com", "Rova", "RAKOTO")

        reponse = client.get(f"{API}/ateliers/{atelier.id_atelier}/presences", headers=admin_entete)
        assert reponse.status_code == 200
        assert reponse.json()[0]["id_user"] == apprenant.id_user
        assert reponse.json()[0]["statut_presence"] == "NON_RENSEIGNE"

        refus = client.put(
            f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence",
            json={"statut_presence": "PRESENT"},
            headers=admin_entete,
        )
        assert refus.status_code == 403
        assert refus.json() == {"detail": "Droits insuffisants."}

    def test_roles_non_autorises_et_atelier_introuvable(self, client, db):
        formateur = creer_formateur(db)
        autre_formateur = creer_formateur(db, "autre@exemple.com")
        atelier = creer_atelier(db, formateur)
        apprenant, reservation = _inscrire(client, db, atelier, "rova@exemple.com", "Rova", "RAKOTO")
        url_presences = f"{API}/ateliers/{atelier.id_atelier}/presences"
        url_presence = f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence"

        assert client.get(url_presences).status_code == 401
        assert client.put(url_presence, json={"statut_presence": "PRESENT"}).status_code == 401
        for headers in (entete(apprenant), entete(autre_formateur)):
            assert client.get(url_presences, headers=headers).status_code == 403
            assert client.put(url_presence, json={"statut_presence": "PRESENT"}, headers=headers).status_code == 403
        assert client.get(f"{API}/ateliers/99999/presences", headers=entete(formateur)).status_code == 404
        assert (
            client.put(
                f"{API}/ateliers/99999/reservations/{reservation['id_reservation']}/presence",
                json={"statut_presence": "PRESENT"},
                headers=entete(formateur),
            ).status_code
            == 404
        )


class TestEnregistrementPresence:
    def test_formateur_enregistre_puis_modifie_sans_doublon(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant, reservation = _inscrire(client, db, atelier, "rova@exemple.com", "Rova", "RAKOTO")
        url = f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence"

        for statut in ("PRESENT", "ABSENT", "EXCUSE", "PRESENT"):
            reponse = client.put(url, json={"statut_presence": statut}, headers=entete(formateur))
            assert reponse.status_code == 200
            assert reponse.json() == {
                "id_reservation": reservation["id_reservation"],
                "id_user": apprenant.id_user,
                "nom": "RAKOTO",
                "prenom": "Rova",
                "statut_presence": statut,
                "date_saisie_presence": reponse.json()["date_saisie_presence"],
            }
            assert reponse.json()["date_saisie_presence"] is not None

        assert db.scalar(select(func.count()).select_from(Presence)) == 1
        presence = db.scalar(select(Presence))
        assert presence.saisi_par == formateur.id_user
        assert presence.statut_presence == StatutPresence.PRESENT
        assert _participants(client, db, atelier, formateur)[0]["statut_presence"] == "PRESENT"

    def test_service_conserve_une_seule_presence_et_met_a_jour_la_date(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant, reservation = _inscrire(client, db, atelier, "rova@exemple.com", "Rova", "RAKOTO")
        premier_instant = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
        second_instant = premier_instant + timedelta(hours=2)

        premiere = service.enregistrer_presence(
            db,
            atelier.id_atelier,
            reservation["id_reservation"],
            StatutPresence.PRESENT,
            formateur.id_user,
            premier_instant,
        )
        seconde = service.enregistrer_presence(
            db,
            atelier.id_atelier,
            reservation["id_reservation"],
            StatutPresence.ABSENT,
            formateur.id_user,
            second_instant,
        )

        assert premiere.statut_presence == StatutPresence.PRESENT
        assert seconde.statut_presence == StatutPresence.ABSENT
        assert seconde.date_saisie_presence == second_instant
        assert seconde.id_user == apprenant.id_user
        assert db.scalar(select(func.count()).select_from(Presence)) == 1

    def test_refuse_statut_non_renseigne_ou_invalide_sans_ecriture(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        _, reservation = _inscrire(client, db, atelier, "rova@exemple.com", "Rova", "RAKOTO")
        url = f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence"

        for statut in ("NON_RENSEIGNE", "INCONNU"):
            reponse = client.put(url, json={"statut_presence": statut}, headers=entete(formateur))
            assert reponse.status_code == 422
        assert db.scalar(select(func.count()).select_from(Presence)) == 0

    def test_refuse_reservation_annulee_ou_d_un_autre_atelier(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        autre_atelier = creer_atelier(db, formateur, dans=timedelta(days=5))
        annule, reservation = _inscrire(client, db, atelier, "annule@exemple.com", "Annulé", "BETA")
        _, autre_reservation = _inscrire(client, db, autre_atelier, "autre@exemple.com", "Autre", "OMEGA")

        assert (
            client.put(
                f"{API}/ateliers/{atelier.id_atelier}/reservations/{autre_reservation['id_reservation']}/presence",
                json={"statut_presence": "PRESENT"},
                headers=entete(formateur),
            ).status_code
            == 404
        )
        client.delete(
            f"{API}/reservations/{reservation['id_reservation']}",
            headers=entete(annule),
        )
        reponse = client.put(
            f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence",
            json={"statut_presence": "PRESENT"},
            headers=entete(formateur),
        )
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "RESERVATION_NON_CONFIRMEE"
        assert db.scalar(select(func.count()).select_from(Presence)) == 0

    def test_saisie_possible_sans_restriction_de_date(self, client, db):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur, dans=timedelta(days=-2))
        apprenant = creer_apprenant_pret(db, "passe@exemple.com")
        reservation = Reservation(
            id_apprenant=apprenant.id_user,
            id_atelier=atelier.id_atelier,
            statut=StatutReservation.CONFIRMEE,
        )
        db.add(reservation)
        db.commit()

        reponse = client.put(
            f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation.id_reservation}/presence",
            json={"statut_presence": "PRESENT"},
            headers=entete(formateur),
        )
        assert reponse.status_code == 200
        assert reponse.json()["statut_presence"] == "PRESENT"
