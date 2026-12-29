"""Tests PostgreSQL du paiement simulé d'abonnement et de son idempotence (US172)."""

import threading
from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models import (
    Abonnement,
    CompteurFacture,
    Facture,
    Formule,
    LigneFacture,
    ModePaiement,
    Paiement,
    Role,
    StatutAbonnement,
    StatutFacture,
)
from app.services.facturation import ScenarioPaiementSimule, payer_abonnement_simule
from tests.conftest import creer_utilisateur, entete

INSCRIPTION = {
    "prenom": "Rova",
    "nom": "RAKOTO",
    "email": "rova@exemple.com",
    "mot_de_passe": "Langue2026",
    "date_naissance": "2000-05-01",
    "langues": ["en"],
    "id_formule": 2,
}


def _url(id_abonnement: int) -> str:
    return f"/api/v1/abonnements/{id_abonnement}/paiements/simules"


def _formule(db: Session, libelle: str = "Luxe") -> Formule:
    formule = db.scalar(select(Formule).where(Formule.libelle == libelle))
    assert formule is not None
    return formule


def _abonnement(
    db: Session,
    email: str = "rova@exemple.com",
    libelle: str = "Luxe",
    statut: StatutAbonnement = StatutAbonnement.EN_ATTENTE,
):
    utilisateur = creer_utilisateur(db, email=email)
    formule = _formule(db, libelle)
    abonnement = Abonnement(
        id_apprenant=utilisateur.id_user,
        id_formule=formule.id_formule,
        date_debut=date.today(),
        date_fin=date.today() + timedelta(days=30 * formule.duree_mois),
        statut=statut,
        quota_heures=formule.quota_heures,
        quota_ateliers=formule.quota_ateliers,
    )
    db.add(abonnement)
    db.commit()
    db.refresh(abonnement)
    return utilisateur, abonnement, formule


def _corps(
    formule: Formule,
    *,
    cle: str = "cle-paiement-1",
    mode: str = "MVola",
    scenario: str = "SUCCES",
) -> dict:
    return {
        "id_formule": formule.id_formule,
        "cle_idempotence": cle,
        "mode_paiement": mode,
        "scenario": scenario,
    }


def _compter(db: Session, modele) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(modele))


class TestInscriptionEnAttente:
    def test_l_inscription_cree_un_abonnement_en_attente_sans_facture(self, client, db):
        reponse = client.post("/api/v1/auth/register", json=INSCRIPTION)
        assert reponse.status_code == 201, reponse.text

        abonnement = db.scalar(select(Abonnement))
        assert abonnement.statut == StatutAbonnement.EN_ATTENTE
        assert abonnement.formule.libelle == "Luxe"
        assert (abonnement.quota_heures, abonnement.quota_ateliers) == (12, 3)
        assert _compter(db, Facture) == 0
        assert _compter(db, Paiement) == 0


class TestPaiementSimule:
    def test_succes_active_l_abonnement_et_solde_la_facture(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)

        reponse = client.post(_url(abonnement.id_abonnement), headers=entete(utilisateur), json=_corps(formule))

        assert reponse.status_code == 200, reponse.text
        corps = reponse.json()
        assert corps["abonnement"]["statut"] == "ACTIF"
        assert corps["facture"]["statut"] == "PAYEE"
        assert corps["facture"]["montant_total"] == 300000
        assert corps["facture"]["montant_paye"] == 300000
        assert corps["facture"]["devise"] == "MGA"
        assert corps["facture"]["numero_facture"] == f"FAC/{date.today().year}/00001"
        assert corps["paiement"]["statut"] == "VALIDE"
        assert corps["paiement"]["est_simule"] is True
        assert corps["paiement"]["montant"] == 300000
        assert corps["paiement"]["mode_paiement"]["libelle"] == "MVola"
        assert corps["paiement"]["reference"] == f"SIM-{date.today().year}-00001"
        assert len(corps["facture"]["lignes"]) == 1
        assert corps["facture"]["lignes"][0]["designation"] == "Abonnement Luxe"
        assert corps["facture"]["lignes"][0]["quantite"] == 3

        db.expire_all()
        ligne = db.scalar(select(LigneFacture))
        assert (ligne.prix_unitaire, ligne.montant) == (Decimal("100000.00"), Decimal("300000.00"))
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_echec_conserve_la_facture_sans_activer_l_abonnement(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)

        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=_corps(formule, scenario="ECHEC"),
        )

        assert reponse.status_code == 200, reponse.text
        corps = reponse.json()
        assert corps["abonnement"]["statut"] == "EN_ATTENTE"
        assert corps["facture"]["statut"] == "EN_ATTENTE"
        assert corps["facture"]["montant_paye"] == 0
        assert corps["paiement"]["statut"] == "ECHOUE"
        assert corps["paiement"]["est_simule"] is True
        assert _compter(db, Facture) == 1
        assert _compter(db, Paiement) == 1
        facture = db.scalar(select(Facture))
        assert facture.statut == StatutFacture.EN_ATTENTE
        assert facture.montant_paye == Decimal("0.00")

    def test_meme_cle_meme_formule_renvoie_le_meme_resultat_sans_doublon(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)
        en_tete = entete(utilisateur)

        premier = client.post(_url(abonnement.id_abonnement), headers=en_tete, json=_corps(formule, cle="K1"))
        assert premier.status_code == 200
        second = client.post(
            _url(abonnement.id_abonnement),
            headers=en_tete,
            # Même clé et même formule : mode et scénario différents sont ignorés
            json=_corps(formule, cle="K1", mode="Espèces", scenario="ECHEC"),
        )

        assert second.status_code == 200
        assert second.json()["facture"]["id_facture"] == premier.json()["facture"]["id_facture"]
        assert second.json()["paiement"]["id_paiement"] == premier.json()["paiement"]["id_paiement"]
        assert second.json()["paiement"]["statut"] == "VALIDE"
        assert second.json()["paiement"]["mode_paiement"]["libelle"] == "MVola"
        assert _compter(db, Facture) == 1
        assert _compter(db, Paiement) == 1
        assert _compter(db, LigneFacture) == 1
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_meme_cle_formule_differente_donne_409_sans_modification(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)
        en_tete = entete(utilisateur)
        premier = client.post(_url(abonnement.id_abonnement), headers=en_tete, json=_corps(formule, cle="K1"))
        assert premier.status_code == 200
        simple = _formule(db, "Simple")

        conflit = client.post(
            _url(abonnement.id_abonnement),
            headers=en_tete,
            json=_corps(simple, cle="K1"),
        )

        assert conflit.status_code == 409
        assert conflit.json()["code"] == "FORMULE_INCOMPATIBLE"
        assert _compter(db, Facture) == 1
        assert _compter(db, Paiement) == 1
        facture = db.scalar(select(Facture))
        assert facture.montant_total == Decimal("300000.00")
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_cle_different_formule_incompatible_avec_l_abonnement_donne_409(self, client, db):
        utilisateur, abonnement, _formule_luxe = _abonnement(db)
        simple = _formule(db, "Simple")

        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=_corps(simple, cle="K-AUTRE"),
        )

        assert reponse.status_code == 409
        assert reponse.json()["code"] == "FORMULE_INCOMPATIBLE"
        assert _compter(db, Facture) == 0
        assert _compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_paiement_repete_apres_succes_avec_une_autre_cle_est_refuse(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)
        en_tete = entete(utilisateur)
        premier = client.post(_url(abonnement.id_abonnement), headers=en_tete, json=_corps(formule, cle="K1"))
        assert premier.status_code == 200

        repete = client.post(
            _url(abonnement.id_abonnement),
            headers=en_tete,
            json=_corps(formule, cle="K2"),
        )

        assert repete.status_code == 409
        assert repete.json()["code"] == "ABONNEMENT_NON_PAYABLE"
        assert _compter(db, Facture) == 1
        assert _compter(db, Paiement) == 1

    def test_abonnement_d_un_autre_apprenant_donne_404(self, client, db):
        _proprietaire, abonnement, formule = _abonnement(db, email="proprietaire@exemple.com")
        intrus = creer_utilisateur(db, email="intrus@exemple.com")

        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(intrus),
            json=_corps(formule, cle="K1"),
        )

        assert reponse.status_code == 404
        assert reponse.json()["code"] == "ABONNEMENT_INTROUVABLE"
        assert _compter(db, Facture) == 0
        assert _compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    @pytest.mark.parametrize("role", [Role.FORMATEUR, Role.ADMINISTRATEUR])
    def test_autre_role_donne_403(self, client, db, role):
        _apprenant, abonnement, formule = _abonnement(db)
        autre = creer_utilisateur(db, role=role, email=f"{role.value.lower()}@exemple.com")

        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(autre),
            json=_corps(formule, cle="K1"),
        )

        assert reponse.status_code == 403
        assert _compter(db, Facture) == 0
        assert _compter(db, Paiement) == 0

    def test_paiement_simule_refuse_en_production(self, client, db, monkeypatch):
        utilisateur, abonnement, formule = _abonnement(db)
        monkeypatch.setattr(get_settings(), "environment", "production")

        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=_corps(formule, cle="K-PROD"),
        )

        assert reponse.status_code == 403
        assert reponse.json()["code"] == "PAIEMENT_SIMULE_INTERDIT"
        assert _compter(db, Facture) == 0
        assert _compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_champ_sensible_ou_inconnu_refuse_avec_422(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)
        corps = {**_corps(formule), "numero_carte": "4111111111111111"}
        reponse = client.post(_url(abonnement.id_abonnement), headers=entete(utilisateur), json=corps)
        assert reponse.status_code == 422
        assert _compter(db, Facture) == 0

    def test_mode_paiement_inconnu_ou_inactif_refuse_avec_422(self, client, db):
        utilisateur, abonnement, formule = _abonnement(db)
        reponse = client.post(
            _url(abonnement.id_abonnement),
            headers=entete(utilisateur),
            json=_corps(formule, mode="Bitcoin"),
        )
        assert reponse.status_code == 422
        assert reponse.json()["code"] == "MODE_PAIEMENT_INCONNU"
        assert _compter(db, Facture) == 0


class TestConcurrenceEtTransactions:
    def test_deux_paiements_simultanes_avec_la_meme_cle_creent_une_seule_facture(self, db):
        utilisateur, abonnement, formule = _abonnement(db)
        depart = threading.Barrier(2)
        resultats: list[tuple[int, int]] = []
        erreurs: list[Exception] = []

        def tenter() -> None:
            with SessionLocal() as session:
                depart.wait()
                try:
                    resultat = payer_abonnement_simule(
                        session,
                        id_apprenant=utilisateur.id_user,
                        id_abonnement=abonnement.id_abonnement,
                        id_formule=formule.id_formule,
                        cle_idempotence="CLE-CONCURRENTE",
                        libelle_mode_paiement="MVola",
                        scenario=ScenarioPaiementSimule.SUCCES,
                    )
                    resultats.append((resultat.facture.id_facture, resultat.paiement.id_paiement))
                except Exception as erreur:  # pragma: no cover - remonté à l'assertion
                    erreurs.append(erreur)

        fils = [threading.Thread(target=tenter) for _ in range(2)]
        for fil in fils:
            fil.start()
        for fil in fils:
            fil.join(timeout=30)

        assert all(not fil.is_alive() for fil in fils)
        assert erreurs == []
        assert len(resultats) == 2
        assert resultats[0] == resultats[1]
        assert _compter(db, Facture) == 1
        assert _compter(db, LigneFacture) == 1
        assert _compter(db, Paiement) == 1
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_deux_paiements_simultanes_sur_le_meme_abonnement_avec_des_cles_differentes(self, db):
        utilisateur, abonnement, formule = _abonnement(db)
        depart = threading.Barrier(2)
        resultats: list[str] = []
        erreurs: list[Exception] = []

        def tenter(cle: str) -> None:
            with SessionLocal() as session:
                depart.wait()
                try:
                    payer_abonnement_simule(
                        session,
                        id_apprenant=utilisateur.id_user,
                        id_abonnement=abonnement.id_abonnement,
                        id_formule=formule.id_formule,
                        cle_idempotence=cle,
                        libelle_mode_paiement="MVola",
                        scenario=ScenarioPaiementSimule.SUCCES,
                    )
                    resultats.append("ok")
                except Exception as erreur:
                    resultats.append(getattr(getattr(erreur, "code", None), "value", type(erreur).__name__))
                    if not hasattr(erreur, "code"):
                        erreurs.append(erreur)

        fils = [threading.Thread(target=tenter, args=(f"K{i}",)) for i in range(2)]
        for fil in fils:
            fil.start()
        for fil in fils:
            fil.join(timeout=30)

        assert all(not fil.is_alive() for fil in fils)
        assert erreurs == []
        assert sorted(resultats) == ["ABONNEMENT_NON_PAYABLE", "ok"]
        assert _compter(db, Facture) == 1
        assert _compter(db, Paiement) == 1

    def test_deux_paiements_simultanes_de_deux_apprenants_ont_des_numeros_distincts(self, db):
        utilisateurs = [_abonnement(db, email=f"a{i}@exemple.com") for i in range(2)]
        depart = threading.Barrier(2)
        numeros: list[str] = []
        erreurs: list[Exception] = []

        def tenter(utilisateur, abonnement, formule) -> None:
            with SessionLocal() as session:
                depart.wait()
                try:
                    resultat = payer_abonnement_simule(
                        session,
                        id_apprenant=utilisateur.id_user,
                        id_abonnement=abonnement.id_abonnement,
                        id_formule=formule.id_formule,
                        cle_idempotence="K1",
                        libelle_mode_paiement="MVola",
                        scenario=ScenarioPaiementSimule.SUCCES,
                    )
                    numeros.append(resultat.facture.numero_facture)
                except Exception as erreur:  # pragma: no cover
                    erreurs.append(erreur)

        fils = [threading.Thread(target=tenter, args=donnees) for donnees in utilisateurs]
        for fil in fils:
            fil.start()
        for fil in fils:
            fil.join(timeout=30)

        assert all(not fil.is_alive() for fil in fils)
        assert erreurs == []
        annee = date.today().year
        assert sorted(numeros) == [f"FAC/{annee}/00001", f"FAC/{annee}/00002"]
        assert _compter(db, Facture) == 2

    def test_erreur_technique_annule_toute_la_transaction(self, db, monkeypatch):
        utilisateur, abonnement, formule = _abonnement(db)
        commit_original = Session.commit

        def commit_en_panne(self):
            raise RuntimeError("panne technique simulée")

        with monkeypatch.context() as contexte:
            contexte.setattr(Session, "commit", commit_en_panne)
            with pytest.raises(RuntimeError, match="panne"):
                payer_abonnement_simule(
                    db,
                    id_apprenant=utilisateur.id_user,
                    id_abonnement=abonnement.id_abonnement,
                    id_formule=formule.id_formule,
                    cle_idempotence="K-PANNE",
                    libelle_mode_paiement="MVola",
                    scenario=ScenarioPaiementSimule.SUCCES,
                )
            assert Session.commit is commit_en_panne

        assert Session.commit is commit_original
        assert _compter(db, Facture) == 0
        assert _compter(db, LigneFacture) == 0
        assert _compter(db, Paiement) == 0
        assert _compter(db, CompteurFacture) == 0
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

        # Le même appel peut être rejoué après la panne, avec le premier numéro de l'année
        resultat = payer_abonnement_simule(
            db,
            id_apprenant=utilisateur.id_user,
            id_abonnement=abonnement.id_abonnement,
            id_formule=formule.id_formule,
            cle_idempotence="K-PANNE",
            libelle_mode_paiement="MVola",
            scenario=ScenarioPaiementSimule.SUCCES,
        )
        assert resultat.facture.numero_facture == f"FAC/{date.today().year}/00001"
        assert resultat.abonnement.statut == StatutAbonnement.ACTIF

    def test_contrainte_unique_en_base_empeche_deux_factures_pour_une_cle(self, db):
        _utilisateur, abonnement, _formule = _abonnement(db)
        facture = Facture(
            id_apprenant=abonnement.id_apprenant,
            id_abonnement=abonnement.id_abonnement,
            numero_facture=f"FAC/{date.today().year}/00001",
            cle_idempotence="MEME-CLE",
            date_emission=date.today(),
            date_echeance=date.today(),
            montant_total=Decimal("300000.00"),
        )
        db.add(facture)
        db.commit()
        doublon = Facture(
            id_apprenant=abonnement.id_apprenant,
            id_abonnement=abonnement.id_abonnement,
            numero_facture=f"FAC/{date.today().year}/00002",
            cle_idempotence="MEME-CLE",
            date_emission=date.today(),
            date_echeance=date.today(),
            montant_total=Decimal("300000.00"),
        )
        db.add(doublon)
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

    def test_numero_repart_a_00001_a_la_nouvelle_annee(self, db):
        utilisateur, abonnement, formule = _abonnement(db)
        resultat = payer_abonnement_simule(
            db,
            id_apprenant=utilisateur.id_user,
            id_abonnement=abonnement.id_abonnement,
            id_formule=formule.id_formule,
            cle_idempotence="K-ANNEE",
            libelle_mode_paiement="MVola",
            scenario=ScenarioPaiementSimule.SUCCES,
            aujourd_hui=date(2026, 12, 31),
        )
        assert resultat.facture.numero_facture == "FAC/2026/00001"
        assert resultat.paiement.reference == "SIM-2026-00001"

        autre_utilisateur, autre_abonnement, autre_formule = _abonnement(db, email="autre@exemple.com")
        suivant = payer_abonnement_simule(
            db,
            id_apprenant=autre_utilisateur.id_user,
            id_abonnement=autre_abonnement.id_abonnement,
            id_formule=autre_formule.id_formule,
            cle_idempotence="K-ANNEE-2",
            libelle_mode_paiement="MVola",
            scenario=ScenarioPaiementSimule.SUCCES,
            aujourd_hui=date(2027, 1, 1),
        )
        assert suivant.facture.numero_facture == "FAC/2027/00001"

    def test_les_cinq_modes_de_paiement_sont_disponibles(self, db):
        libelles = db.scalars(select(ModePaiement.libelle).order_by(ModePaiement.libelle)).all()
        assert set(libelles) == {"Espèces", "MVola", "Orange Money", "Airtel Money", "Carte bancaire"}
