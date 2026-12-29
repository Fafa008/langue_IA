"""QA Sprint 8 : cas fonctionnels complémentaires des ateliers et réservations (API + service)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.models import Atelier, Reservation, StatutAtelier, StatutDiagnostic, StatutReservation
from app.models import TestDiagnostic as ModeleTestDiagnostic
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import (
    creer_apprenant_pret,
    creer_atelier,
    creer_formateur,
    langue,
    niveau,
)

API = "/api/v1"


def _corps_creation(formateur, **surcharges):
    corps = {
        "titre": "Atelier QA",
        "description": "Vérification fonctionnelle.",
        "date_heure": (datetime.now(UTC) + timedelta(days=5)).replace(microsecond=0).isoformat(),
        "duree": 60,
        "capacite_max": 8,
        "salle": "Salle QA",
        "id_formateur": formateur.id_user,
        "code_langue": "en",
        "code_niveau": "B1",
    }
    return corps | surcharges


def _diagnostic(db, apprenant, code_niveau: str, date_fin: datetime) -> ModeleTestDiagnostic:
    test = ModeleTestDiagnostic(
        id_apprenant=apprenant.id_user,
        id_langue=langue(db, "en").id_langue,
        id_niveau=niveau(db, code_niveau).id_niveau,
        id_niveau_final=niveau(db, code_niveau).id_niveau,
        statut=StatutDiagnostic.TERMINE,
        date_fin=date_fin,
    )
    db.add(test)
    db.commit()
    return test


class TestValidationCreation:
    @pytest.mark.parametrize("capacite", [7, 11])
    def test_capacite_hors_8_10_refusee(self, client, db, admin_entete, capacite):
        formateur = creer_formateur(db)
        reponse = client.post(
            f"{API}/ateliers", json=_corps_creation(formateur, capacite_max=capacite), headers=admin_entete
        )
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "CAPACITE_INVALIDE"
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    @pytest.mark.parametrize("salle", ["", "   "])
    def test_salle_obligatoire(self, client, db, admin_entete, salle):
        formateur = creer_formateur(db)
        reponse = client.post(f"{API}/ateliers", json=_corps_creation(formateur, salle=salle), headers=admin_entete)
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "SALLE_OBLIGATOIRE"
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    @pytest.mark.parametrize("duree", [0, -15, 601])
    def test_duree_invalide_refusee(self, client, db, admin_entete, duree):
        formateur = creer_formateur(db)
        reponse = client.post(f"{API}/ateliers", json=_corps_creation(formateur, duree=duree), headers=admin_entete)
        assert reponse.status_code == 422
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    def test_date_passee_refusee(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        passe = (datetime.now(UTC) - timedelta(hours=1)).replace(microsecond=0).isoformat()
        reponse = client.post(
            f"{API}/ateliers", json=_corps_creation(formateur, date_heure=passe), headers=admin_entete
        )
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "ATELIER_PASSE"
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    def test_date_sans_fuseau_refusee(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        naif = datetime.now().replace(microsecond=0) + timedelta(days=5)
        reponse = client.post(
            f"{API}/ateliers", json=_corps_creation(formateur, date_heure=naif.isoformat()), headers=admin_entete
        )
        assert reponse.status_code == 422
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    def test_formateur_qui_n_enseigne_pas_la_langue(self, client, db, admin_entete):
        formateur = creer_formateur(db, code_langue="fr")
        reponse = client.post(f"{API}/ateliers", json=_corps_creation(formateur), headers=admin_entete)
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "FORMATEUR_LANGUE"
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0


class TestValidationModification:
    def test_modification_entrainant_un_chevauchement_formateur(self, client, db, admin_entete):
        formateur = creer_formateur(db)
        premier = creer_atelier(db, formateur, dans=timedelta(days=5))
        second = creer_atelier(db, formateur, dans=timedelta(days=6))
        date_origine = second.date_heure
        chevauchement = (premier.date_heure + timedelta(minutes=30)).isoformat()
        reponse = client.patch(
            f"{API}/ateliers/{second.id_atelier}", json={"date_heure": chevauchement}, headers=admin_entete
        )
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "CHEVAUCHEMENT_FORMATEUR"
        db.refresh(second)
        assert second.date_heure == date_origine

    def test_modification_d_un_atelier_annule_refusee(self, client, db, admin_entete):
        atelier = creer_atelier(db, creer_formateur(db), statut=StatutAtelier.ANNULE)
        reponse = client.patch(
            f"{API}/ateliers/{atelier.id_atelier}", json={"titre": "Nouveau titre"}, headers=admin_entete
        )
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "ATELIER_NON_OUVERT"
        db.refresh(atelier)
        assert atelier.titre == "Conversation"

    def test_avec_inscrits_seuls_les_champs_autorises_sont_modifiables(self, client, db, admin_entete):
        atelier = creer_atelier(db, creer_formateur(db))
        apprenant = creer_apprenant_pret(db)
        assert (
            client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant)).status_code
            == 201
        )

        refuse = client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"duree": 90}, headers=admin_entete)
        assert refuse.status_code == 409
        assert refuse.json()["code"] == "ATELIER_AVEC_RESERVATIONS"

        accepte = client.patch(
            f"{API}/ateliers/{atelier.id_atelier}",
            json={"titre": "Titre modifié", "salle": "Salle 2", "capacite_max": 10},
            headers=admin_entete,
        )
        assert accepte.status_code == 200
        assert (accepte.json()["titre"], accepte.json()["salle"], accepte.json()["capacite_max"]) == (
            "Titre modifié",
            "Salle 2",
            10,
        )

    def test_capacite_inferieure_aux_confirmes_refusee(self, client, db, admin_entete):
        atelier = creer_atelier(db, creer_formateur(db), capacite=8)
        for i in range(8):
            apprenant = creer_apprenant_pret(db, f"qa{i}@exemple.com")
            assert (
                client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant)).status_code
                == 201
            )
        reponse = client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"capacite_max": 7}, headers=admin_entete)
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "CAPACITE_INVALIDE"

    def test_salle_videe_refusee(self, client, db, admin_entete):
        atelier = creer_atelier(db, creer_formateur(db))
        reponse = client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"salle": "   "}, headers=admin_entete)
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "SALLE_OBLIGATOIRE"


class TestReservationsComplement:
    def test_nouvelle_reservation_apres_annulation_du_meme_apprenant(self, client, db):
        atelier = creer_atelier(db, creer_formateur(db))
        apprenant = creer_apprenant_pret(db)
        headers = entete(apprenant)
        premiere = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=headers)
        assert premiere.status_code == 201
        id_premiere = premiere.json()["id_reservation"]

        assert client.delete(f"{API}/reservations/{id_premiere}", headers=headers).status_code == 200
        seconde = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=headers)
        assert seconde.status_code == 201
        assert seconde.json()["id_reservation"] != id_premiere
        statuts = sorted(
            db.scalars(select(Reservation.statut).where(Reservation.id_apprenant == apprenant.id_user)).all()
        )
        assert statuts == sorted([StatutReservation.CONFIRMEE, StatutReservation.ANNULEE])

    def test_chevauchement_des_reservations_de_l_apprenant_refuse(self, client, db):
        premier = creer_atelier(db, creer_formateur(db), dans=timedelta(days=5), duree=60)
        second = creer_atelier(
            db,
            creer_formateur(db, "lova@exemple.com"),
            dans=timedelta(days=5, minutes=30),
            duree=60,
        )
        apprenant = entete(creer_apprenant_pret(db))
        assert client.post(f"{API}/ateliers/{premier.id_atelier}/reservations", headers=apprenant).status_code == 201

        reponse = client.post(f"{API}/ateliers/{second.id_atelier}/reservations", headers=apprenant)
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "CHEVAUCHEMENT_APPRENANT"
        assert db.scalar(select(func.count()).select_from(Reservation)) == 1

    def test_annulation_libere_un_creneau_pour_un_autre_atelier(self, client, db):
        premier = creer_atelier(db, creer_formateur(db), dans=timedelta(days=5), duree=60)
        second = creer_atelier(
            db,
            creer_formateur(db, "lova@exemple.com"),
            dans=timedelta(days=5, minutes=30),
            duree=60,
        )
        apprenant = creer_apprenant_pret(db)
        headers = entete(apprenant)
        reservation = client.post(f"{API}/ateliers/{premier.id_atelier}/reservations", headers=headers).json()
        assert client.delete(f"{API}/reservations/{reservation['id_reservation']}", headers=headers).status_code == 200
        assert client.post(f"{API}/ateliers/{second.id_atelier}/reservations", headers=headers).status_code == 201

    def test_le_dernier_diagnostic_termine_determine_le_niveau_courant(self, client, db):
        apprenant = creer_utilisateur(db, email="niveau@exemple.com")
        maintenant = datetime.now(UTC)
        _diagnostic(db, apprenant, "B2", maintenant - timedelta(days=10))
        _diagnostic(db, apprenant, "A2", maintenant - timedelta(days=1))
        atelier = creer_atelier(db, creer_formateur(db), code_niveau="B1")

        reponse = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant))
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "NIVEAU_INSUFFISANT"
        assert db.scalar(select(func.count()).select_from(Reservation)) == 0
