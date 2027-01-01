"""US180 : administration des formules (/admin/formules) et effets sur le catalogue public."""

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.models import Abonnement, Facture, Formule, Langue, LigneFacture, Role, StatutFacture, Utilisateur
from app.models.facturation import formule_langue
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_ateliers import ajouter_diagnostic, creer_atelier, creer_formateur

URL_ADMIN = "/api/v1/admin/formules"
URL_PUBLIQUE = "/api/v1/formules"

CORPS_VALIDE = {
    "libelle": "Intensif",
    "prix_mensuel": "120000.00",
    "duree_mois": 3,
    "quota_heures": 15,
    "quota_ateliers": 4,
    "langues": ["en", "fr"],
}


def compter(db, modele) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(modele))


def creer_formule(client, admin_entete, **surcharges) -> dict:
    corps = {**CORPS_VALIDE, **surcharges}
    reponse = client.post(URL_ADMIN, headers=admin_entete, json=corps)
    assert reponse.status_code == 201, reponse.text
    return reponse.json()


def etat_formule(db, id_formule: int) -> tuple:
    db.expire_all()
    formule = db.get(Formule, id_formule)
    assert formule is not None
    return (
        formule.libelle,
        formule.prix_mensuel,
        formule.duree_mois,
        formule.quota_heures,
        formule.quota_ateliers,
        formule.est_actif,
        tuple(sorted(langue.code for langue in formule.langues)),
    )


def ids_langues(db) -> dict[str, int]:
    return {langue.code: langue.id_langue for langue in db.scalars(select(Langue))}


ROUTES_ADMIN_FORMULES = [
    ("GET", URL_ADMIN, None),
    ("GET", f"{URL_ADMIN}/9999", None),
    ("POST", URL_ADMIN, CORPS_VALIDE),
    ("PATCH", f"{URL_ADMIN}/9999", {"libelle": "Modifiée"}),
    ("DELETE", f"{URL_ADMIN}/9999", None),
    ("POST", f"{URL_ADMIN}/9999/desactiver", None),
    ("POST", f"{URL_ADMIN}/9999/reactiver", None),
]


class TestPermissions:
    @pytest.mark.parametrize("role", [Role.APPRENANT, Role.FORMATEUR])
    @pytest.mark.parametrize("methode, url, corps", ROUTES_ADMIN_FORMULES)
    def test_routes_reservees_a_l_administrateur(self, client, db, role, methode, url, corps):
        en_tete = entete(creer_utilisateur(db, role, email=f"{role.name.lower()}@exemple.com"))
        avant = compter(db, Formule)
        reponse = client.request(methode, url, headers=en_tete, json=corps)
        assert reponse.status_code == 403
        assert compter(db, Formule) == avant

    @pytest.mark.parametrize("methode, url, corps", ROUTES_ADMIN_FORMULES)
    def test_routes_refusees_sans_jeton(self, client, db, methode, url, corps):
        avant = compter(db, Formule)
        reponse = client.request(methode, url, json=corps)
        assert reponse.status_code == 401
        assert compter(db, Formule) == avant

    def test_le_catalogue_public_reste_accessible_sans_jeton(self, client):
        assert client.get(URL_PUBLIQUE).status_code == 200


class TestListeEtConsultation:
    def test_liste_paginee_avec_formules_actives_et_desactivees(self, client, admin_entete):
        creer_formule(client, admin_entete, libelle="Alpha", prix_mensuel="70000.00")
        beta = creer_formule(client, admin_entete, libelle="Beta", prix_mensuel="130000.00")
        assert client.post(f"{URL_ADMIN}/{beta['id_formule']}/desactiver", headers=admin_entete).status_code == 200

        reponse = client.get(URL_ADMIN, headers=admin_entete)
        assert reponse.status_code == 200
        corps = reponse.json()
        assert corps["total"] == 5
        assert (corps["page"], corps["page_size"]) == (1, 10)
        assert [item["libelle"] for item in corps["items"]] == ["Simple", "Alpha", "Luxe", "Beta", "Premium"]
        beta_admin = next(item for item in corps["items"] if item["libelle"] == "Beta")
        assert beta_admin["est_actif"] is False
        simple = next(item for item in corps["items"] if item["libelle"] == "Simple")
        assert simple["est_actif"] is True

        deuxieme = client.get(URL_ADMIN, headers=admin_entete, params={"page": 2, "page_size": 10}).json()
        assert deuxieme["items"] == []
        assert deuxieme["total"] == 5

        par_page = client.get(URL_ADMIN, headers=admin_entete, params={"page_size": 20}).json()
        assert len(par_page["items"]) == 5

    def test_filtres_recherche_et_activation(self, client, admin_entete):
        alpha = creer_formule(client, admin_entete, libelle="Alpha Été", prix_mensuel="70000.00")
        creer_formule(client, admin_entete, libelle="Beta", prix_mensuel="130000.00")
        assert client.post(f"{URL_ADMIN}/{alpha['id_formule']}/desactiver", headers=admin_entete).status_code == 200

        recherche = client.get(URL_ADMIN, headers=admin_entete, params={"search": "ete"}).json()
        assert [item["libelle"] for item in recherche["items"]] == ["Alpha Été"]

        inactives = client.get(URL_ADMIN, headers=admin_entete, params={"est_actif": "false"}).json()
        assert [item["libelle"] for item in inactives["items"]] == ["Alpha Été"]
        actives = client.get(URL_ADMIN, headers=admin_entete, params={"est_actif": "true"}).json()
        assert "Alpha Été" not in [item["libelle"] for item in actives["items"]]

    def test_taille_de_page_invalide(self, client, admin_entete):
        assert client.get(URL_ADMIN, headers=admin_entete, params={"page_size": 15}).status_code == 422

    def test_consulter_une_formule_et_404(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        reponse = client.get(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete)
        assert reponse.status_code == 200
        assert reponse.json() == formule

        inconnue = client.get(f"{URL_ADMIN}/9999", headers=admin_entete)
        assert inconnue.status_code == 404
        assert inconnue.json()["code"] == "FORMULE_INTROUVABLE"


class TestCreation:
    def test_cree_une_formule_avec_des_codes_de_langue(self, client, db, admin_entete):
        avant = compter(db, Formule)
        reponse = client.post(
            URL_ADMIN,
            headers=admin_entete,
            json={**CORPS_VALIDE, "libelle": "  Intensif   Premium  ", "langues": ["FR", "en", "fr"]},
        )
        assert reponse.status_code == 201, reponse.text
        corps = reponse.json()
        assert corps["libelle"] == "Intensif Premium"
        assert corps["prix_mensuel"] == 120000
        assert (corps["duree_mois"], corps["quota_heures"], corps["quota_ateliers"]) == (3, 15, 4)
        assert corps["est_actif"] is True
        assert corps["langues"] == [
            {"code": "en", "libelle": "Anglais"},
            {"code": "fr", "libelle": "Français"},
        ]
        assert compter(db, Formule) == avant + 1
        enregistree = db.get(Formule, corps["id_formule"])
        assert enregistree is not None
        assert enregistree.est_actif is True
        assert sorted(langue.code for langue in enregistree.langues) == ["en", "fr"]

    def test_cree_avec_des_identifiants_de_langue_et_quotas_nuls(self, client, db, admin_entete):
        ids = ids_langues(db)
        corps = {
            "libelle": "Découverte",
            "prix_mensuel": "0.00",
            "duree_mois": 1,
            "quota_heures": 0,
            "quota_ateliers": 0,
            "id_langues": [ids["de"], ids["zh"]],
        }
        reponse = client.post(URL_ADMIN, headers=admin_entete, json=corps)
        assert reponse.status_code == 201, reponse.text
        assert [langue["code"] for langue in reponse.json()["langues"]] == ["de", "zh"]

    @pytest.mark.parametrize(
        "champ, valeur",
        [
            ("libelle", ""),
            ("libelle", "   "),
            ("libelle", "x" * 101),
            ("prix_mensuel", "-0.01"),
            ("prix_mensuel", "10000000000.00"),
            ("prix_mensuel", "12.345"),
            ("prix_mensuel", "beaucoup"),
            ("duree_mois", 0),
            ("duree_mois", -1),
            ("quota_heures", -1),
            ("quota_ateliers", -2),
            ("langues", []),
            ("langues", ["xx"]),
            ("id_langues", [9999]),
        ],
    )
    def test_creation_invalide_sans_ecriture(self, client, db, admin_entete, champ, valeur):
        avant = compter(db, Formule)
        corps = {**CORPS_VALIDE, champ: valeur}
        if champ == "id_langues":
            corps.pop("langues")
        reponse = client.post(URL_ADMIN, headers=admin_entete, json=corps)
        assert reponse.status_code == 422, reponse.text
        assert compter(db, Formule) == avant

    @pytest.mark.parametrize(
        "corps, code_attendu",
        [
            ({k: v for k, v in CORPS_VALIDE.items() if k != "langues"}, None),
            ({**CORPS_VALIDE, "langues": []}, None),
            ({**CORPS_VALIDE, "langues": ["xx"]}, "LANGUE_INCONNUE"),
            ({k: v for k, v in CORPS_VALIDE.items() if k != "langues"} | {"id_langues": [9999]}, "LANGUE_INCONNUE"),
            ({**CORPS_VALIDE, "id_langues": [1]}, None),
        ],
    )
    def test_langues_obligatoires_et_existantes(self, client, db, admin_entete, corps, code_attendu):
        avant = compter(db, Formule)
        reponse = client.post(URL_ADMIN, headers=admin_entete, json=corps)
        assert reponse.status_code == 422, reponse.text
        if code_attendu is not None:
            assert reponse.json()["code"] == code_attendu
        assert compter(db, Formule) == avant


class TestModification:
    def test_modifie_partiellement_et_remplace_les_langues(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        ids = ids_langues(db)

        partielle = client.patch(
            f"{URL_ADMIN}/{formule['id_formule']}",
            headers=admin_entete,
            json={"prix_mensuel": "150000.50", "quota_ateliers": 9},
        )
        assert partielle.status_code == 200, partielle.text
        corps = partielle.json()
        assert corps["libelle"] == "Intensif"
        assert corps["prix_mensuel"] == 150000.5
        assert (corps["duree_mois"], corps["quota_heures"], corps["quota_ateliers"]) == (3, 15, 9)
        assert [langue["code"] for langue in corps["langues"]] == ["en", "fr"]

        langues = client.patch(
            f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete, json={"id_langues": [ids["it"]]}
        )
        assert langues.status_code == 200, langues.text
        assert langues.json()["langues"] == [{"code": "it", "libelle": "Italien"}]

        vide = client.patch(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete, json={})
        assert vide.status_code == 200
        assert vide.json() == langues.json()

    def test_modifier_une_formule_inconnue_renvoie_404(self, client, admin_entete):
        reponse = client.patch(f"{URL_ADMIN}/9999", headers=admin_entete, json={"libelle": "A"})
        assert reponse.status_code == 404
        assert reponse.json()["code"] == "FORMULE_INTROUVABLE"

    @pytest.mark.parametrize(
        "champ, valeur",
        [
            ("libelle", ""),
            ("libelle", "   "),
            ("libelle", "x" * 101),
            ("prix_mensuel", "-0.01"),
            ("prix_mensuel", "10000000000.00"),
            ("prix_mensuel", "12.345"),
            ("duree_mois", 0),
            ("duree_mois", -1),
            ("quota_heures", -1),
            ("quota_ateliers", -2),
            ("langues", []),
            ("langues", ["xx"]),
            ("id_langues", [9999]),
            ("id_formule", 1),
        ],
    )
    def test_modification_invalide_sans_ecriture(self, client, db, admin_entete, champ, valeur):
        formule = creer_formule(client, admin_entete)
        avant = etat_formule(db, formule["id_formule"])
        reponse = client.patch(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete, json={champ: valeur})
        assert reponse.status_code == 422, reponse.text
        assert etat_formule(db, formule["id_formule"]) == avant

    def test_modification_refuse_les_deux_champs_de_langues(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        avant = etat_formule(db, formule["id_formule"])
        reponse = client.patch(
            f"{URL_ADMIN}/{formule['id_formule']}",
            headers=admin_entete,
            json={"langues": ["en"], "id_langues": [1]},
        )
        assert reponse.status_code == 422
        assert etat_formule(db, formule["id_formule"]) == avant


class TestInstantanesAbonnementEtFacture:
    def test_modification_ne_change_ni_abonnement_existant_ni_facture_emise(self, client, db, admin_entete):
        formule = creer_formule(
            client,
            admin_entete,
            libelle="Formule Initiale",
            prix_mensuel="120000.00",
            duree_mois=2,
            quota_heures=15,
            quota_ateliers=4,
            langues=["en", "fr"],
        )
        inscription = client.post(
            "/api/v1/auth/register",
            json={
                "prenom": "Rova",
                "nom": "RAKOTO",
                "email": "rova@exemple.com",
                "mot_de_passe": "Langue2026",
                "date_naissance": "2000-05-01",
                "langues": ["en"],
                "id_formule": formule["id_formule"],
            },
        )
        assert inscription.status_code == 201, inscription.text
        apprenant = db.scalar(select(Utilisateur).where(Utilisateur.email == "rova@exemple.com"))
        assert apprenant is not None
        abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
        assert abonnement is not None
        en_tete = entete(apprenant)

        paiement = client.post(
            f"/api/v1/abonnements/{abonnement.id_abonnement}/paiements/simules",
            headers=en_tete,
            json={
                "id_formule": formule["id_formule"],
                "cle_idempotence": "CLE-US180-FIGEE",
                "mode_paiement": "MVola",
                "scenario": "SUCCES",
            },
        )
        assert paiement.status_code == 200, paiement.text
        facture_id = paiement.json()["facture"]["id_facture"]

        abonnement_avant = client.get("/api/v1/abonnements/me", headers=en_tete).json()
        facture_avant = client.get(f"/api/v1/abonnements/factures/{facture_id}", headers=en_tete).json()
        assert abonnement_avant["formule"]["libelle"] == "Formule Initiale"
        assert abonnement_avant["formule"]["prix_mensuel"] == 120000
        assert [langue["code"] for langue in abonnement_avant["formule"]["langues"]] == ["en", "fr"]
        assert facture_avant["montant_total"] == 240000
        assert facture_avant["lignes"][0]["designation"] == "Abonnement Formule Initiale"
        assert facture_avant["lignes"][0]["prix_unitaire"] == 120000
        assert facture_avant["lignes"][0]["quantite"] == 2

        modification = client.patch(
            f"{URL_ADMIN}/{formule['id_formule']}",
            headers=admin_entete,
            json={
                "libelle": "Formule Renommée",
                "prix_mensuel": "250000.00",
                "duree_mois": 6,
                "quota_heures": 99,
                "quota_ateliers": 50,
                "langues": ["it"],
            },
        )
        assert modification.status_code == 200, modification.text

        db.expire_all()
        abonnement_apres = db.get(Abonnement, abonnement.id_abonnement)
        assert abonnement_apres is not None
        assert abonnement_apres.libelle_formule == "Formule Initiale"
        assert abonnement_apres.prix_mensuel_formule == Decimal("120000.00")
        assert abonnement_apres.duree_mois_formule == 2
        assert (abonnement_apres.quota_heures, abonnement_apres.quota_ateliers) == (15, 4)
        assert abonnement_apres.date_fin == date.fromisoformat(abonnement_avant["date_fin"])
        assert [langue.code for langue in abonnement_apres.langues_formule] == ["en", "fr"]
        assert client.get("/api/v1/abonnements/me", headers=en_tete).json() == abonnement_avant
        assert client.get(f"/api/v1/abonnements/factures/{facture_id}", headers=en_tete).json() == facture_avant

        # Les langues modifiées de la formule ne retirent pas le droit de réserver un atelier de l'ancien instantané
        atelier = creer_atelier(db, creer_formateur(db))
        ajouter_diagnostic(db, apprenant, "en", "B2")
        reservation = client.post(f"/api/v1/ateliers/{atelier.id_atelier}/reservations", headers=en_tete)
        assert reservation.status_code == 201, reservation.text

    def test_paiement_ulterieur_utilise_l_instantane_de_souscription(self, client, db, admin_entete):
        formule = creer_formule(
            client,
            admin_entete,
            libelle="Formule Souscrite",
            prix_mensuel="80000.00",
            duree_mois=2,
            quota_heures=10,
            quota_ateliers=2,
        )
        assert (
            client.post(
                "/api/v1/auth/register",
                json={
                    "prenom": "Rova",
                    "nom": "RAKOTO",
                    "email": "rova@exemple.com",
                    "mot_de_passe": "Langue2026",
                    "date_naissance": "2000-05-01",
                    "langues": ["en"],
                    "id_formule": formule["id_formule"],
                },
            ).status_code
            == 201
        )
        apprenant = db.scalar(select(Utilisateur).where(Utilisateur.email == "rova@exemple.com"))
        assert apprenant is not None
        abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
        assert abonnement is not None
        en_tete = entete(apprenant)

        assert (
            client.patch(
                f"{URL_ADMIN}/{formule['id_formule']}",
                headers=admin_entete,
                json={
                    "libelle": "Formule Modifiée",
                    "prix_mensuel": "200000.00",
                    "duree_mois": 5,
                    "langues": ["it"],
                },
            ).status_code
            == 200
        )

        paiement = client.post(
            f"/api/v1/abonnements/{abonnement.id_abonnement}/paiements/simules",
            headers=en_tete,
            json={
                "id_formule": formule["id_formule"],
                "cle_idempotence": "CLE-US180-INSTANTANE",
                "mode_paiement": "MVola",
                "scenario": "SUCCES",
            },
        )
        assert paiement.status_code == 200, paiement.text
        corps = paiement.json()
        assert corps["facture"]["montant_total"] == 160000
        ligne = corps["facture"]["lignes"][0]
        assert ligne["designation"] == "Abonnement Formule Souscrite"
        assert (ligne["quantite"], ligne["prix_unitaire"], ligne["montant"]) == (2, 80000, 160000)
        assert corps["abonnement"]["formule"]["libelle"] == "Formule Souscrite"
        assert corps["abonnement"]["formule"]["prix_mensuel"] == 80000
        assert corps["abonnement"]["formule"]["duree_mois"] == 2


class TestDesactivation:
    def test_desactivation_retire_du_catalogue_et_refuse_les_nouvelles_souscriptions(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        assert formule["libelle"] in [item["libelle"] for item in client.get(URL_PUBLIQUE).json()]

        desactivee = client.post(f"{URL_ADMIN}/{formule['id_formule']}/desactiver", headers=admin_entete)
        assert desactivee.status_code == 200, desactivee.text
        assert desactivee.json()["est_actif"] is False
        assert formule["libelle"] not in [item["libelle"] for item in client.get(URL_PUBLIQUE).json()]

        admin = client.get(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete)
        assert admin.status_code == 200
        assert admin.json()["est_actif"] is False

        avant = compter(db, Utilisateur)
        inscription = client.post(
            "/api/v1/auth/register",
            json={
                "prenom": "Rova",
                "nom": "RAKOTO",
                "email": "rova@exemple.com",
                "mot_de_passe": "Langue2026",
                "date_naissance": "2000-05-01",
                "langues": ["en"],
                "id_formule": formule["id_formule"],
            },
        )
        assert inscription.status_code == 422
        assert inscription.json()["code"] == "FORMULE_INACTIVE"
        assert compter(db, Utilisateur) == avant

        # Réactivation : la formule revient dans le catalogue et accepte une nouvelle inscription
        reactivee = client.post(f"{URL_ADMIN}/{formule['id_formule']}/reactiver", headers=admin_entete)
        assert reactivee.status_code == 200
        assert reactivee.json()["est_actif"] is True
        assert formule["libelle"] in [item["libelle"] for item in client.get(URL_PUBLIQUE).json()]
        assert (
            client.post(
                "/api/v1/auth/register",
                json={
                    "prenom": "Rova",
                    "nom": "RAKOTO",
                    "email": "rova@exemple.com",
                    "mot_de_passe": "Langue2026",
                    "date_naissance": "2000-05-01",
                    "langues": ["en"],
                    "id_formule": formule["id_formule"],
                },
            ).status_code
            == 201
        )

    def test_desactivation_idempotente_et_inconnue(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        assert client.post(f"{URL_ADMIN}/{formule['id_formule']}/desactiver", headers=admin_entete).status_code == 200
        seconde = client.post(f"{URL_ADMIN}/{formule['id_formule']}/desactiver", headers=admin_entete)
        assert seconde.status_code == 200
        assert seconde.json()["est_actif"] is False

        inconnue = client.post(f"{URL_ADMIN}/9999/desactiver", headers=admin_entete)
        assert inconnue.status_code == 404
        assert inconnue.json()["code"] == "FORMULE_INTROUVABLE"
        assert client.post(f"{URL_ADMIN}/9999/reactiver", headers=admin_entete).status_code == 404

    def test_patch_peut_aussi_desactiver_et_reactiver(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        desactivee = client.patch(
            f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete, json={"est_actif": False}
        )
        assert desactivee.status_code == 200
        assert desactivee.json()["est_actif"] is False
        reactivee = client.patch(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete, json={"est_actif": True})
        assert reactivee.status_code == 200
        assert reactivee.json()["est_actif"] is True

    def test_abonnement_existant_continue_de_fonctionner_apres_desactivation(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        assert (
            client.post(
                "/api/v1/auth/register",
                json={
                    "prenom": "Rova",
                    "nom": "RAKOTO",
                    "email": "rova@exemple.com",
                    "mot_de_passe": "Langue2026",
                    "date_naissance": "2000-05-01",
                    "langues": ["en"],
                    "id_formule": formule["id_formule"],
                },
            ).status_code
            == 201
        )
        apprenant = db.scalar(select(Utilisateur).where(Utilisateur.email == "rova@exemple.com"))
        assert apprenant is not None
        abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
        assert abonnement is not None
        en_tete = entete(apprenant)

        assert client.post(f"{URL_ADMIN}/{formule['id_formule']}/desactiver", headers=admin_entete).status_code == 200

        lecture = client.get("/api/v1/abonnements/me", headers=en_tete)
        assert lecture.status_code == 200
        assert lecture.json()["formule"]["libelle"] == "Intensif"
        paiement = client.post(
            f"/api/v1/abonnements/{abonnement.id_abonnement}/paiements/simules",
            headers=en_tete,
            json={
                "id_formule": formule["id_formule"],
                "cle_idempotence": "CLE-US180-DESACTIVEE",
                "mode_paiement": "MVola",
                "scenario": "SUCCES",
            },
        )
        assert paiement.status_code == 200, paiement.text
        assert paiement.json()["abonnement"]["statut"] == "ACTIF"


class TestSuppression:
    def test_supprime_une_formule_inutilisee(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        id_formule = formule["id_formule"]
        assert (
            db.scalar(select(func.count()).select_from(formule_langue).where(formule_langue.c.id_formule == id_formule))
            == 2
        )

        reponse = client.delete(f"{URL_ADMIN}/{id_formule}", headers=admin_entete)
        assert reponse.status_code == 204
        assert reponse.content == b""
        db.expire_all()
        assert db.get(Formule, id_formule) is None
        assert (
            db.scalar(select(func.count()).select_from(formule_langue).where(formule_langue.c.id_formule == id_formule))
            == 0
        )
        assert formule["libelle"] not in [item["libelle"] for item in client.get(URL_PUBLIQUE).json()]
        assert client.get(f"{URL_ADMIN}/{id_formule}", headers=admin_entete).status_code == 404
        assert client.delete(f"{URL_ADMIN}/{id_formule}", headers=admin_entete).status_code == 404

    def test_refuse_suppression_formule_utilisee_par_un_abonnement(self, client, db, admin_entete):
        formule = creer_formule(client, admin_entete)
        assert (
            client.post(
                "/api/v1/auth/register",
                json={
                    "prenom": "Rova",
                    "nom": "RAKOTO",
                    "email": "rova@exemple.com",
                    "mot_de_passe": "Langue2026",
                    "date_naissance": "2000-05-01",
                    "langues": ["en"],
                    "id_formule": formule["id_formule"],
                },
            ).status_code
            == 201
        )
        reponse = client.delete(f"{URL_ADMIN}/{formule['id_formule']}", headers=admin_entete)
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "FORMULE_UTILISEE"
        db.expire_all()
        assert db.get(Formule, formule["id_formule"]) is not None

    def test_refuse_suppression_formule_utilisee_par_une_ligne_de_facture(self, client, db, admin_entete):
        cible = creer_formule(client, admin_entete, libelle="Cible Facture")
        support = creer_formule(client, admin_entete, libelle="Support Facture")
        apprenant = creer_utilisateur(db, email="rova@exemple.com")
        abonnement = Abonnement(
            id_apprenant=apprenant.id_user,
            id_formule=support["id_formule"],
            date_debut=date.today(),
            date_fin=date.today(),
            quota_heures=support["quota_heures"],
            quota_ateliers=support["quota_ateliers"],
        )
        db.add(abonnement)
        db.flush()
        facture = Facture(
            id_apprenant=apprenant.id_user,
            id_abonnement=abonnement.id_abonnement,
            numero_facture="FAC/2027/00001",
            date_emission=date.today(),
            date_echeance=date.today(),
            montant_remise=Decimal("0.00"),
            montant_total=Decimal("60000.00"),
            montant_paye=Decimal("60000.00"),
            statut=StatutFacture.PAYEE,
            lignes=[
                LigneFacture(
                    id_formule=cible["id_formule"],
                    designation="Abonnement Cible Facture",
                    quantite=1,
                    prix_unitaire=Decimal("60000.00"),
                    montant=Decimal("60000.00"),
                )
            ],
        )
        db.add(facture)
        db.commit()

        reponse = client.delete(f"{URL_ADMIN}/{cible['id_formule']}", headers=admin_entete)
        assert reponse.status_code == 409
        assert reponse.json()["code"] == "FORMULE_UTILISEE"
        db.expire_all()
        assert db.get(Formule, cible["id_formule"]) is not None
        ligne = db.scalar(select(LigneFacture).where(LigneFacture.id_formule == cible["id_formule"]))
        assert ligne is not None

    def test_supprimer_une_formule_inconnue_renvoie_404(self, client, admin_entete):
        reponse = client.delete(f"{URL_ADMIN}/9999", headers=admin_entete)
        assert reponse.status_code == 404
        assert reponse.json()["code"] == "FORMULE_INTROUVABLE"
