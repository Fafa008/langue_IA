"""QA Sprint 8 : sécurité et RBAC du module ateliers (jetons, rôles, identifiants forgés)."""

from datetime import UTC, datetime, timedelta

from jose import jwt
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.security import USAGE_ACCES, creer_jeton_reinitialisation
from app.models import (
    Atelier,
    Permission,
    Presence,
    Reservation,
    RoleRBAC,
    StatutReservation,
    StatutUtilisateur,
    role_permission,
)
from app.services import ateliers as service
from tests.conftest import entete
from tests.fabriques_ateliers import creer_apprenant_pret, creer_atelier, creer_formateur

API = "/api/v1"


def _corps_creation(formateur):
    return {
        "titre": "Atelier sécurité",
        "description": "Contrôle des droits.",
        "date_heure": (datetime.now(UTC) + timedelta(days=5)).replace(microsecond=0).isoformat(),
        "duree": 60,
        "capacite_max": 8,
        "salle": "Salle QA",
        "id_formateur": formateur.id_user,
        "code_langue": "en",
        "code_niveau": "B1",
    }


def _jeton_expire(id_user: int) -> str:
    settings = get_settings()
    maintenant = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(id_user),
            "usage": USAGE_ACCES,
            "iat": maintenant - timedelta(hours=2),
            "exp": maintenant - timedelta(hours=1),
        },
        settings.secret_key,
        algorithm=settings.algorithm,
    )


class TestJetons:
    def test_toutes_les_routes_protegees_refusent_absence_jeton_invalide_expire_ou_reinitialisation(self, client, db):
        formateur = creer_formateur(db)
        apprenant = creer_apprenant_pret(db)
        atelier = creer_atelier(db, formateur)
        reservation = service.reserver(db, apprenant.id_user, atelier.id_atelier)
        corps_atelier = _corps_creation(formateur)
        cas = [
            ("GET", f"{API}/ateliers", None),
            ("GET", f"{API}/reservations/mes", None),
            ("POST", f"{API}/ateliers/{atelier.id_atelier}/reservations", None),
            ("GET", f"{API}/formateur/ateliers", None),
            ("POST", f"{API}/ateliers", corps_atelier),
            ("PATCH", f"{API}/ateliers/{atelier.id_atelier}", {"titre": "X"}),
            ("POST", f"{API}/ateliers/{atelier.id_atelier}/annuler", {"motif": "Raison valide"}),
            ("GET", f"{API}/ateliers/{atelier.id_atelier}/inscrits", None),
            ("GET", f"{API}/ateliers/{atelier.id_atelier}/presences", None),
            (
                "PUT",
                f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation.id_reservation}/presence",
                {"statut_presence": "PRESENT"},
            ),
        ]
        variantes = [
            None,
            {"Authorization": "Bearer pas-un-jeton"},
            {"Authorization": f"Bearer {_jeton_expire(formateur.id_user)}"},
            {"Authorization": f"Bearer {creer_jeton_reinitialisation(formateur.id_user, formateur.mot_de_passe)}"},
        ]
        for methode, url, corps in cas:
            for headers in variantes:
                reponse = client.request(methode, url, json=corps, headers=headers)
                assert reponse.status_code == 401, (methode, url, headers)

    def test_suspension_du_compte_revoque_immediatement_le_jeton(self, client, db):
        apprenant = creer_apprenant_pret(db)
        atelier = creer_atelier(db, creer_formateur(db))
        headers = entete(apprenant)
        assert client.get(f"{API}/ateliers", headers=headers).status_code == 200

        apprenant.statut = StatutUtilisateur.SUSPENDU
        db.commit()

        assert client.get(f"{API}/ateliers", headers=headers).status_code == 401
        assert client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=headers).status_code == 401


class TestCloisonnementRoles:
    def test_formateur_sans_permission_refuse_et_admin_sans_workshops_manage_refuse(self, client, db, admin_entete):
        hery = creer_formateur(db)
        atelier = creer_atelier(db, hery)
        headers_hery = entete(hery)
        assert client.post(f"{API}/ateliers", json=_corps_creation(hery), headers=headers_hery).status_code == 403
        assert (
            client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"titre": "X"}, headers=headers_hery).status_code
            == 403
        )
        assert (
            client.post(
                f"{API}/ateliers/{atelier.id_atelier}/annuler",
                json={"motif": "Raison valide"},
                headers=headers_hery,
            ).status_code
            == 403
        )

        id_role = db.scalar(select(RoleRBAC.id_role).where(RoleRBAC.code == "ADMINISTRATEUR"))
        id_permission = db.scalar(select(Permission.id_permission).where(Permission.code == "workshops:manage"))
        db.execute(
            role_permission.delete().where(
                role_permission.c.id_role == id_role, role_permission.c.id_permission == id_permission
            )
        )
        db.commit()

        assert client.post(f"{API}/ateliers", json=_corps_creation(hery), headers=admin_entete).status_code == 403
        assert (
            client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"titre": "X"}, headers=admin_entete).status_code
            == 403
        )
        assert (
            client.post(
                f"{API}/ateliers/{atelier.id_atelier}/annuler",
                json={"motif": "Raison valide"},
                headers=admin_entete,
            ).status_code
            == 403
        )

    def test_un_formateur_n_accede_pas_aux_inscrits_ni_presences_d_un_autre(self, client, db, admin_entete):
        hery = creer_formateur(db)
        lova = creer_formateur(db, "lova@exemple.com")
        atelier = creer_atelier(db, hery)
        apprenant = creer_apprenant_pret(db)
        reservation = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant)).json()

        for url in (
            f"{API}/ateliers/{atelier.id_atelier}/inscrits",
            f"{API}/ateliers/{atelier.id_atelier}/presences",
        ):
            assert client.get(url, headers=entete(lova)).status_code == 403
            assert client.get(url, headers=entete(apprenant)).status_code == 403
            assert client.get(url, headers=admin_entete).status_code == 200

        refus = client.put(
            f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence",
            json={"statut_presence": "PRESENT"},
            headers=entete(lova),
        )
        assert refus.status_code == 403
        assert db.scalar(select(func.count()).select_from(Presence)) == 0

    def test_role_non_autorise_refuse_avant_de_reveler_l_existence_de_l_atelier(self, client, db):
        apprenant = entete(creer_apprenant_pret(db))
        for url in (f"{API}/ateliers/999999/inscrits", f"{API}/ateliers/999999/presences"):
            reponse = client.get(url, headers=apprenant)
            assert reponse.status_code == 403
            assert reponse.json() == {"detail": "Droits insuffisants."}

    def test_admin_lecture_seule_des_presences_et_roles_refuses_en_ecriture(self, client, db, admin_entete):
        hery = creer_formateur(db)
        atelier = creer_atelier(db, hery)
        apprenant = creer_apprenant_pret(db)
        reservation = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant)).json()
        url = f"{API}/ateliers/{atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence"

        assert client.put(url, json={"statut_presence": "PRESENT"}, headers=entete(apprenant)).status_code == 403
        assert client.put(url, json={"statut_presence": "PRESENT"}, headers=admin_entete).status_code == 403
        assert client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=admin_entete).status_code == 403
        assert db.scalar(select(func.count()).select_from(Presence)) == 0


class TestIdentifiantsForges:
    def test_un_apprenant_ne_peut_pas_annuler_la_reservation_d_un_autre(self, client, db):
        atelier = creer_atelier(db, creer_formateur(db))
        proprietaire = creer_apprenant_pret(db, "proprietaire@exemple.com")
        autre = entete(creer_apprenant_pret(db, "autre@exemple.com"))
        reservation = client.post(
            f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(proprietaire)
        ).json()

        for methode, url in (
            ("DELETE", f"{API}/reservations/{reservation['id_reservation']}"),
            ("POST", f"{API}/reservations/{reservation['id_reservation']}/annuler"),
        ):
            reponse = client.request(methode, url, headers=autre)
            assert reponse.status_code == 404
            assert reponse.json()["code"] == "RESERVATION_INTROUVABLE"

        db.expire_all()
        persistee = db.get(Reservation, reservation["id_reservation"])
        assert (persistee.statut, persistee.date_annulation, persistee.annulee_par) == (
            StatutReservation.CONFIRMEE,
            None,
            None,
        )

    def test_couplage_atelier_reservation_verifie_pour_la_presence(self, client, db):
        hery = creer_formateur(db)
        atelier = creer_atelier(db, hery, dans=timedelta(days=3))
        autre_atelier = creer_atelier(db, hery, dans=timedelta(days=5))
        apprenant = creer_apprenant_pret(db)
        reservation = client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(apprenant)).json()

        reponse = client.put(
            f"{API}/ateliers/{autre_atelier.id_atelier}/reservations/{reservation['id_reservation']}/presence",
            json={"statut_presence": "PRESENT"},
            headers=entete(hery),
        )
        assert reponse.status_code == 404
        assert reponse.json()["code"] == "RESERVATION_INTROUVABLE"
        assert db.scalar(select(func.count()).select_from(Presence)) == 0

    def test_identifiants_inexistants_renvoient_404(self, client, db, admin_entete):
        apprenant = creer_apprenant_pret(db)
        assert client.get(f"{API}/ateliers/999999", headers=entete(apprenant)).status_code == 404
        assert client.post(f"{API}/ateliers/999999/reservations", headers=entete(apprenant)).status_code == 404
        assert client.delete(f"{API}/reservations/999999", headers=entete(apprenant)).status_code == 404
        assert client.patch(f"{API}/ateliers/999999", json={"titre": "X"}, headers=admin_entete).status_code == 404
        assert (
            client.post(
                f"{API}/ateliers/999999/annuler", json={"motif": "Raison valide"}, headers=admin_entete
            ).status_code
            == 404
        )
        assert db.scalar(select(func.count()).select_from(Atelier)) == 0

    def test_un_formateur_ne_gere_pas_les_ateliers_et_un_apprenant_ne_reserve_pas_pour_un_autre(
        self, client, db, admin_entete
    ):
        formateur = creer_formateur(db)
        atelier = creer_atelier(db, formateur)
        apprenant = creer_apprenant_pret(db, "a@exemple.com")
        autre = creer_apprenant_pret(db, "b@exemple.com")
        headers_a = entete(apprenant)
        assert client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=headers_a).status_code == 201

        assert client.get(f"{API}/formateur/ateliers", headers=headers_a).status_code == 403
        assert client.post(f"{API}/ateliers", json=_corps_creation(formateur), headers=headers_a).status_code == 403
        assert (
            client.patch(f"{API}/ateliers/{atelier.id_atelier}", json={"titre": "X"}, headers=headers_a).status_code
            == 403
        )
        assert (
            client.post(
                f"{API}/ateliers/{atelier.id_atelier}/annuler",
                json={"motif": "Raison valide"},
                headers=headers_a,
            ).status_code
            == 403
        )
        # L'apprenant B ne peut pas consulter les réservations de A ni réserver à sa place.
        assert client.get(f"{API}/reservations/mes", headers=entete(autre)).json() == []
        assert (
            client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=entete(autre)).status_code == 201
        )
        assert client.post(f"{API}/ateliers/{atelier.id_atelier}/reservations", headers=admin_entete).status_code == 403

    def test_role_formateur_requis_pour_le_planning_formateur(self, client, db, admin_entete):
        apprenant = creer_apprenant_pret(db)
        assert client.get(f"{API}/formateur/ateliers", headers=entete(apprenant)).status_code == 403
        assert client.get(f"{API}/formateur/ateliers", headers=admin_entete).status_code == 403
        assert client.get(f"{API}/formateur/ateliers").status_code == 401
