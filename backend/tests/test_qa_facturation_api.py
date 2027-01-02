"""QA US172 / T9-03 : API du paiement simulé — rôles, propriété, erreurs, idempotence et rollback."""

import json
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.facturation import gerer_erreur_facturation
from app.core.config import get_settings
from app.main import app
from app.models import (
    Abonnement,
    CompteurFacture,
    Facture,
    LigneFacture,
    ModePaiement,
    Paiement,
    Role,
    StatutAbonnement,
    StatutFacture,
    StatutPaiement,
    StatutUtilisateur,
)
from app.services.facturation import CodeErreurFacturation, ErreurFacturation
from tests.conftest import creer_utilisateur, entete
from tests.fabriques_facturation import (
    compter,
    corps_paiement,
    creer_abonnement,
    creer_formule,
    formule_par_libelle,
    url_paiement,
)


class TestRolesEtPropriete:
    def test_apprenant_proprietaire_autorise_et_contrat_respecte(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps_paiement(formule, cle="CLE-QA-API-OK", mode="Orange Money"),
        )

        assert reponse.status_code == 200, reponse.text
        corps = reponse.json()
        annee = date.today().year
        assert set(corps) == {"facture", "paiement", "abonnement"}
        facture = corps["facture"]
        paiement = corps["paiement"]
        abonnement_out = corps["abonnement"]
        assert facture["id_apprenant"] == utilisateur.id_user
        assert facture["id_abonnement"] == abonnement.id_abonnement
        assert facture["numero_facture"] == f"FAC/{annee}/00001"
        assert facture["statut"] == "PAYEE"
        assert facture["montant_total"] == 300000
        assert facture["montant_paye"] == 300000
        assert facture["montant_remise"] == 0
        assert facture["devise"] == "MGA"
        assert len(facture["lignes"]) == 1
        ligne = facture["lignes"][0]
        assert ligne["id_formule"] == formule.id_formule
        assert ligne["designation"] == "Abonnement Luxe"
        assert (ligne["quantite"], ligne["prix_unitaire"], ligne["montant"]) == (3, 100000, 300000)
        assert paiement["id_facture"] == facture["id_facture"]
        assert paiement["statut"] == "VALIDE"
        assert paiement["montant"] == 300000
        assert paiement["reference"] == f"SIM-{annee}-00001"
        assert paiement["est_simule"] is True
        assert paiement["mode_paiement"]["libelle"] == "Orange Money"
        assert abonnement_out["id_abonnement"] == abonnement.id_abonnement
        assert abonnement_out["statut"] == "ACTIF"
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1

    @pytest.mark.parametrize("role", [Role.ADMINISTRATEUR, Role.FORMATEUR])
    def test_roles_non_apprenant_refuses_403(self, client, db, role):
        _apprenant, abonnement, formule = creer_abonnement(db)
        autre = creer_utilisateur(db, role=role, email=f"qa-{role.value.lower()}@exemple.com")

        for id_abonnement in (abonnement.id_abonnement, 999999):
            reponse = client.post(
                url_paiement(id_abonnement),
                headers=entete(autre),
                json=corps_paiement(formule, cle="CLE-QA-API-ROLE"),
            )
            assert reponse.status_code == 403
            assert reponse.json()["detail"] == "Droits insuffisants."

        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_non_authentifie_ou_jeton_invalide_refuse_401(self, client, db):
        _apprenant, abonnement, formule = creer_abonnement(db)
        corps = corps_paiement(formule, cle="CLE-QA-API-401")

        for entetes in ({}, {"Authorization": "Bearer pas-un-jeton"}):
            reponse = client.post(
                url_paiement(abonnement.id_abonnement),
                headers=entetes,
                json=corps,
            )
            assert reponse.status_code == 401

        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_compte_suspendu_apres_emission_du_jeton_est_refuse_401(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        en_tete = entete(utilisateur)
        utilisateur.statut = StatutUtilisateur.SUSPENDU
        db.commit()

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-SUSPENDU"),
        )

        assert reponse.status_code == 401
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0

    def test_identite_du_proprietaire_vient_du_jwt_et_non_du_corps(self, client, db):
        proprietaire, abonnement_proprietaire, formule = creer_abonnement(db, email="qa-prop@exemple.com")
        intrus, abonnement_intrus, _ = creer_abonnement(db, email="qa-intrus@exemple.com", formule=formule)

        corps_avec_identifiant = {
            **corps_paiement(formule, cle="CLE-QA-API-IDENTITE"),
            "id_apprenant": proprietaire.id_user,
        }
        interdit = client.post(
            url_paiement(abonnement_intrus.id_abonnement),
            headers=entete(intrus),
            json=corps_avec_identifiant,
        )
        assert interdit.status_code == 422
        assert compter(db, Facture) == 0

        etranger = client.post(
            url_paiement(abonnement_proprietaire.id_abonnement),
            headers=entete(intrus),
            json=corps_paiement(formule, cle="CLE-QA-API-IDENTITE"),
        )
        assert etranger.status_code == 404
        assert etranger.json()["code"] == "ABONNEMENT_INTROUVABLE"

        propre = client.post(
            url_paiement(abonnement_intrus.id_abonnement),
            headers=entete(intrus),
            json=corps_paiement(formule, cle="CLE-QA-API-IDENTITE"),
        )
        assert propre.status_code == 200
        assert propre.json()["facture"]["id_apprenant"] == intrus.id_user
        assert propre.json()["facture"]["id_abonnement"] == abonnement_intrus.id_abonnement
        db.expire_all()
        assert db.get(Abonnement, abonnement_proprietaire.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
        assert db.get(Abonnement, abonnement_intrus.id_abonnement).statut == StatutAbonnement.ACTIF
        assert compter(db, Facture) == 1

    def test_facture_detail_et_liste_cloisonnees_par_apprenant(self, client, db):
        proprietaire, abonnement, formule = creer_abonnement(db, email="qa-prop-facture@exemple.com")
        paiement = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(proprietaire),
            json=corps_paiement(formule, cle="CLE-QA-API-FACTURE"),
        )
        assert paiement.status_code == 200, paiement.text
        id_facture = paiement.json()["facture"]["id_facture"]

        intrus = creer_utilisateur(db, email="qa-intrus-facture@exemple.com")

        etrangere = client.get(f"/api/v1/abonnements/factures/{id_facture}", headers=entete(intrus))
        assert etrangere.status_code == 404
        assert etrangere.json()["detail"] == "Facture introuvable."
        assert client.get("/api/v1/abonnements/factures", headers=entete(intrus)).json() == []

        inexistante = client.get("/api/v1/abonnements/factures/999999", headers=entete(intrus))
        assert inexistante.status_code == 404

        propre = client.get(f"/api/v1/abonnements/factures/{id_facture}", headers=entete(proprietaire))
        assert propre.status_code == 200
        assert propre.json()["id_facture"] == id_facture
        assert propre.json()["id_apprenant"] == proprietaire.id_user
        assert [
            f["id_facture"] for f in client.get("/api/v1/abonnements/factures", headers=entete(proprietaire)).json()
        ] == [id_facture]

    def test_abonnement_d_un_autre_ou_inexistant_renvoie_le_meme_404(self, client, db):
        _proprietaire, abonnement, formule = creer_abonnement(db, email="qa-prop2@exemple.com")
        intrus = creer_utilisateur(db, email="qa-intrus2@exemple.com")
        corps = corps_paiement(formule, cle="CLE-QA-API-404")

        etranger = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(intrus),
            json=corps,
        )
        inexistant = client.post(
            url_paiement(999999),
            headers=entete(intrus),
            json=corps,
        )

        assert etranger.status_code == inexistant.status_code == 404
        assert etranger.json() == inexistant.json()
        assert etranger.json()["code"] == "ABONNEMENT_INTROUVABLE"
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE


class TestErreursEtIdempotenceApi:
    @pytest.mark.parametrize(
        ("code", "statut_attendu"),
        [
            (CodeErreurFacturation.ABONNEMENT_INTROUVABLE, 404),
            (CodeErreurFacturation.FORMULE_INCOMPATIBLE, 409),
            (CodeErreurFacturation.ABONNEMENT_NON_PAYABLE, 409),
            (CodeErreurFacturation.MODE_PAIEMENT_INCONNU, 422),
            (CodeErreurFacturation.PAIEMENT_SIMULE_INTERDIT, 403),
            (CodeErreurFacturation.CLE_IDEMPOTENCE_INVALIDE, 422),
            (CodeErreurFacturation.MONTANT_INVALIDE, 422),
            (CodeErreurFacturation.NUMEROTATION_EPUISEE, 409),
        ],
    )
    def test_mapping_http_des_codes_t9_03_inchange(self, code, statut_attendu):
        reponse = gerer_erreur_facturation(None, ErreurFacturation(code))

        corps = json.loads(reponse.body)
        assert reponse.status_code == statut_attendu
        assert corps["code"] == code.value
        assert corps["detail"]

    @pytest.mark.parametrize(
        "modification",
        [
            {"cle_idempotence": ""},
            {"cle_idempotence": "   "},
            {"cle_idempotence": "x" * 101},
            {"mode_paiement": "   "},
            {"scenario": "INCONNU"},
            {"id_formule": "abc"},
            {"numero_carte": "4111111111111111"},
        ],
    )
    def test_corps_invalide_refuse_422_sans_ecriture(self, client, db, modification):
        utilisateur, abonnement, formule = creer_abonnement(db)
        corps = {**corps_paiement(formule, cle="CLE-QA-API-422"), **modification}

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps,
        )

        assert reponse.status_code == 422
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_cle_absente_refusee_422_sans_ecriture(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        corps = corps_paiement(formule, cle="CLE-QA-API-ABSENTE")
        del corps["cle_idempotence"]

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps,
        )

        assert reponse.status_code == 422
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0

    def test_formule_invalide_ou_inconnue_donne_409_formule_incompatible(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        simple = formule_par_libelle(db, "Simple")
        en_tete = entete(utilisateur)

        for mauvais_id in (simple.id_formule, 999999):
            corps = {**corps_paiement(formule, cle=f"CLE-QA-API-FORM-{mauvais_id}"), "id_formule": mauvais_id}
            reponse = client.post(url_paiement(abonnement.id_abonnement), headers=en_tete, json=corps)
            assert reponse.status_code == 409
            assert reponse.json()["code"] == "FORMULE_INCOMPATIBLE"

        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_formule_a_prix_nul_donne_422_montant_invalide(self, client, db):
        formule = creer_formule(
            db,
            libelle="QA API Zero",
            prix_mensuel=Decimal("0.00"),
            duree_mois=1,
            quota_heures=0,
            quota_ateliers=0,
        )
        utilisateur, abonnement, _ = creer_abonnement(db, formule=formule)

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps_paiement(formule, cle="CLE-QA-API-MONTANT"),
        )

        assert reponse.status_code == 422
        assert reponse.json()["code"] == "MONTANT_INVALIDE"
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_mode_inconnu_ou_inactif_donne_422_mode_inconnu(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        mode = db.scalar(select(ModePaiement).where(ModePaiement.libelle == "Espèces"))
        assert mode is not None
        mode.est_actif = False
        db.commit()

        for libelle in ("Espèces", "Bitcoin"):
            reponse = client.post(
                url_paiement(abonnement.id_abonnement),
                headers=entete(utilisateur),
                json=corps_paiement(formule, cle="CLE-QA-API-MODE", mode=libelle),
            )
            assert reponse.status_code == 422
            assert reponse.json()["code"] == "MODE_PAIEMENT_INCONNU"

        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_paiement_simule_interdit_en_production_api(self, client, db, monkeypatch):
        utilisateur, abonnement, formule = creer_abonnement(db)
        monkeypatch.setattr(get_settings(), "environment", "production")

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps_paiement(formule, cle="CLE-QA-API-PROD"),
        )

        assert reponse.status_code == 403
        assert reponse.json()["code"] == "PAIEMENT_SIMULE_INTERDIT"
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_numerotation_epuisee_renvoie_409_sans_ecriture(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        annee = date.today().year
        db.add(CompteurFacture(annee=annee, derniere_valeur=99999))
        db.commit()

        reponse = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=corps_paiement(formule, cle="CLE-QA-API-EPUISEE"),
        )

        assert reponse.status_code == 409
        assert reponse.json()["code"] == "NUMEROTATION_EPUISEE"
        db.expire_all()
        assert db.get(CompteurFacture, annee).derniere_valeur == 99999
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_meme_cle_meme_formule_renvoie_la_meme_operation(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        en_tete = entete(utilisateur)
        premier = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-REJEU"),
        )
        assert premier.status_code == 200

        second = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-REJEU", mode="Espèces", scenario="ECHEC"),
        )

        assert second.status_code == 200
        assert second.json()["facture"]["id_facture"] == premier.json()["facture"]["id_facture"]
        assert second.json()["paiement"]["id_paiement"] == premier.json()["paiement"]["id_paiement"]
        assert second.json()["paiement"]["statut"] == "VALIDE"
        assert second.json()["paiement"]["mode_paiement"]["libelle"] == "MVola"
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1

    def test_cle_deja_utilisee_avec_une_autre_formule_donne_409_sans_modification(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        en_tete = entete(utilisateur)
        premier = client.post(
            url_paiement(abonnement.id_abonnement),
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-CONFLIT"),
        )
        assert premier.status_code == 200
        simple = formule_par_libelle(db, "Simple")

        for autre_formule_id in (simple.id_formule, 999999):
            corps = {**corps_paiement(formule, cle="CLE-QA-API-CONFLIT"), "id_formule": autre_formule_id}
            reponse = client.post(url_paiement(abonnement.id_abonnement), headers=en_tete, json=corps)
            assert reponse.status_code == 409
            assert reponse.json()["code"] == "FORMULE_INCOMPATIBLE"

        db.expire_all()
        assert compter(db, Facture) == 1
        assert compter(db, Paiement) == 1
        facture = db.scalar(select(Facture))
        assert facture.montant_total == Decimal("300000.00")
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_echec_puis_rejeu_puis_nouvelle_cle(self, client, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        en_tete = entete(utilisateur)
        url = url_paiement(abonnement.id_abonnement)

        echec = client.post(
            url,
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-ECHEC", scenario="ECHEC"),
        )
        assert echec.status_code == 200
        corps_echec = echec.json()
        assert corps_echec["abonnement"]["statut"] == "EN_ATTENTE"
        assert corps_echec["facture"]["statut"] == "EN_ATTENTE"
        assert corps_echec["facture"]["montant_paye"] == 0
        assert corps_echec["paiement"]["statut"] == "ECHOUE"
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1

        rejeu = client.post(
            url,
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-ECHEC", scenario="SUCCES"),
        )
        assert rejeu.status_code == 200
        assert rejeu.json()["facture"]["id_facture"] == corps_echec["facture"]["id_facture"]
        assert rejeu.json()["paiement"]["id_paiement"] == corps_echec["paiement"]["id_paiement"]
        assert rejeu.json()["paiement"]["statut"] == "ECHOUE"
        assert rejeu.json()["abonnement"]["statut"] == "EN_ATTENTE"
        assert compter(db, Facture) == 1
        assert compter(db, Paiement) == 1

        succes = client.post(
            url,
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-RETRY", scenario="SUCCES"),
        )
        assert succes.status_code == 200
        corps_succes = succes.json()
        assert corps_succes["abonnement"]["statut"] == "ACTIF"
        assert corps_succes["facture"]["statut"] == "PAYEE"
        assert corps_succes["facture"]["montant_paye"] == 300000
        assert corps_succes["paiement"]["statut"] == "VALIDE"
        assert compter(db, Facture) == 2
        assert compter(db, LigneFacture) == 2
        assert compter(db, Paiement) == 2

        db.expire_all()
        factures = db.scalars(select(Facture).order_by(Facture.id_facture)).all()
        assert [facture.statut for facture in factures] == [StatutFacture.EN_ATTENTE, StatutFacture.PAYEE]
        assert [facture.montant_paye for facture in factures] == [Decimal("0.00"), Decimal("300000.00")]
        paiements = db.scalars(select(Paiement).order_by(Paiement.id_paiement)).all()
        assert [paiement.statut for paiement in paiements] == [StatutPaiement.ECHOUE, StatutPaiement.VALIDE]
        total_valide = sum(
            (paiement.montant for paiement in paiements if paiement.statut == StatutPaiement.VALIDE),
            Decimal("0.00"),
        )
        assert total_valide == Decimal("300000.00")

        apres = client.post(
            url,
            headers=en_tete,
            json=corps_paiement(formule, cle="CLE-QA-API-APRES", scenario="SUCCES"),
        )
        assert apres.status_code == 409
        assert apres.json()["code"] == "ABONNEMENT_NON_PAYABLE"
        assert compter(db, Facture) == 2
        assert compter(db, Paiement) == 2
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_erreur_transactionnelle_renvoie_500_et_annule_tout(self, db, monkeypatch):
        utilisateur, abonnement, formule = creer_abonnement(db)

        def commit_en_panne(self):
            raise RuntimeError("panne transactionnelle API QA")

        with monkeypatch.context() as contexte:
            contexte.setattr(Session, "commit", commit_en_panne)
            client_sans_exception = TestClient(app, raise_server_exceptions=False)
            reponse = client_sans_exception.post(
                url_paiement(abonnement.id_abonnement),
                headers=entete(utilisateur),
                json=corps_paiement(formule, cle="CLE-QA-API-PANNE"),
            )

        assert reponse.status_code == 500
        assert "panne transactionnelle API QA" not in reponse.text
        db.expire_all()
        assert compter(db, Facture) == 0
        assert compter(db, LigneFacture) == 0
        assert compter(db, Paiement) == 0
        assert compter(db, CompteurFacture) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
