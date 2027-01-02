"""QA US172 / T9-03 : règles métier, service de facturation et intégrité PostgreSQL du paiement simulé."""

from datetime import UTC, date, datetime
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
    StatutAbonnement,
    StatutFacture,
    StatutPaiement,
)
from app.services import regles_ateliers
from app.services.facturation import (
    CodeErreurFacturation,
    ErreurFacturation,
    ScenarioPaiementSimule,
    SimulateurPaiement,
    _est_conflit_cle_idempotence,
    _montant_facture,
    payer_abonnement_simule,
    reference_paiement_simule,
)
from tests.fabriques_facturation import (
    ajouter_abonnement,
    compter,
    creer_abonnement,
    creer_formule,
    formule_par_libelle,
)


def _payer(
    db: Session,
    utilisateur,
    abonnement: Abonnement,
    formule: Formule,
    *,
    cle: str = "CLE-QA-SERVICE",
    mode: str = "MVola",
    scenario: ScenarioPaiementSimule = ScenarioPaiementSimule.SUCCES,
    aujourd_hui: date | None = None,
    instant: datetime | None = None,
    fournisseur=None,
):
    return payer_abonnement_simule(
        db,
        id_apprenant=utilisateur.id_user,
        id_abonnement=abonnement.id_abonnement,
        id_formule=formule.id_formule,
        cle_idempotence=cle,
        libelle_mode_paiement=mode,
        scenario=scenario,
        aujourd_hui=aujourd_hui,
        instant=instant,
        fournisseur=fournisseur,
    )


def _mode(db: Session, libelle: str = "MVola") -> ModePaiement:
    mode = db.scalar(select(ModePaiement).where(ModePaiement.libelle == libelle))
    assert mode is not None
    return mode


def _facture_existante(
    db: Session,
    utilisateur,
    abonnement: Abonnement,
    *,
    cle: str,
    statut_facture: StatutFacture = StatutFacture.EN_ATTENTE,
    statut_paiement: StatutPaiement = StatutPaiement.EN_ATTENTE,
    montant_total: Decimal = Decimal("300000.00"),
) -> Facture:
    montant_paye = montant_total if statut_facture == StatutFacture.PAYEE else Decimal("0.00")
    mode = _mode(db)
    facture = Facture(
        id_apprenant=utilisateur.id_user,
        id_abonnement=abonnement.id_abonnement,
        numero_facture="FAC/2026/00001",
        cle_idempotence=cle,
        date_emission=date(2026, 1, 1),
        date_echeance=date(2026, 1, 1),
        montant_total=montant_total,
        montant_paye=montant_paye,
        statut=statut_facture,
        lignes=[
            LigneFacture(
                id_formule=abonnement.id_formule,
                designation="Abonnement intermédiaire",
                quantite=3,
                prix_unitaire=Decimal("100000.00"),
                montant=Decimal("300000.00"),
            )
        ],
        paiements=[
            Paiement(
                id_mode_paiement=mode.id_mode_paiement,
                date_paiement=datetime(2026, 1, 1, tzinfo=UTC),
                montant=montant_total,
                reference="SIM-2026-00001",
                statut=statut_paiement,
                est_simule=True,
            )
        ],
    )
    db.add(facture)
    db.commit()
    db.refresh(facture)
    return facture


class TestReglesPuresFacturation:
    def test_reference_paiement_simule_est_derivee_du_numero_de_facture(self):
        assert reference_paiement_simule("FAC/2026/00001") == "SIM-2026-00001"
        assert reference_paiement_simule("FAC/2027/12345") == "SIM-2027-12345"
        assert reference_paiement_simule("FAC/2026/00001") != reference_paiement_simule("FAC/2026/00002")

    @pytest.mark.parametrize(
        ("scenario", "attendu"),
        [(ScenarioPaiementSimule.SUCCES, True), (ScenarioPaiementSimule.ECHEC, False)],
    )
    def test_simulateur_paiement_respecte_le_scenario(self, scenario, attendu):
        mode = ModePaiement(libelle="MVola", est_actif=True)
        assert SimulateurPaiement(scenario).traiter(Decimal("300000.00"), mode) is attendu

    def test_montant_facture_multiplie_prix_et_duree_en_decimal(self):
        formule = Formule(
            libelle="QA",
            prix_mensuel=Decimal("100000.50"),
            duree_mois=3,
            quota_heures=1,
            quota_ateliers=1,
        )
        assert _montant_facture(formule) == Decimal("300001.50")

    def test_reconnaissance_du_conflit_de_cle_idempotence(self):
        conflit = IntegrityError(
            "INSERT INTO facture ...",
            {},
            Exception('duplicate key value violates unique constraint "uq_facture_apprenant_cle_idempotence"'),
        )
        autre = IntegrityError(
            "INSERT INTO facture ...",
            {},
            Exception('duplicate key value violates unique constraint "ix_facture_numero_facture"'),
        )
        assert _est_conflit_cle_idempotence(conflit) is True
        assert _est_conflit_cle_idempotence(autre) is False

    def test_codes_et_scenarios_t9_03_inchanges(self):
        assert {scenario.value for scenario in ScenarioPaiementSimule} == {"SUCCES", "ECHEC"}
        assert {
            "ABONNEMENT_INTROUVABLE",
            "FORMULE_INCOMPATIBLE",
            "ABONNEMENT_NON_PAYABLE",
            "MODE_PAIEMENT_INCONNU",
            "PAIEMENT_SIMULE_INTERDIT",
            "CLE_IDEMPOTENCE_INVALIDE",
            "MONTANT_INVALIDE",
            "NUMEROTATION_EPUISEE",
        }.issubset({code.value for code in CodeErreurFacturation})


class TestActivationEtEchec:
    def test_succes_active_seulement_apres_facture_payee_et_paiement_valide(self, db):
        formule = creer_formule(
            db,
            libelle="QA Succes",
            prix_mensuel=Decimal("100000.50"),
            duree_mois=3,
            quota_heures=9,
            quota_ateliers=2,
        )
        utilisateur, abonnement, _ = creer_abonnement(db, formule=formule)
        instant = datetime(2027, 2, 10, 8, 30, tzinfo=UTC)

        resultat = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-SUCCES",
            aujourd_hui=date(2027, 2, 10),
            instant=instant,
        )

        assert resultat.facture.statut == StatutFacture.PAYEE
        assert resultat.paiement.statut == StatutPaiement.VALIDE
        assert resultat.abonnement.statut == StatutAbonnement.ACTIF
        assert resultat.facture.montant_total == Decimal("300001.50")
        assert resultat.facture.montant_paye == resultat.facture.montant_total
        assert resultat.paiement.montant == resultat.facture.montant_total
        assert resultat.paiement.date_paiement == instant
        assert resultat.paiement.est_simule is True
        assert resultat.paiement.mode_paiement.libelle == "MVola"
        assert resultat.facture.numero_facture == "FAC/2027/00001"
        assert resultat.paiement.reference == "SIM-2027-00001"
        assert resultat.facture.date_emission == date(2027, 2, 10)
        assert resultat.facture.date_echeance == date(2027, 2, 10)
        assert resultat.facture.id_apprenant == utilisateur.id_user
        assert resultat.facture.id_abonnement == abonnement.id_abonnement

        db.expire_all()
        facture = db.get(Facture, resultat.facture.id_facture)
        paiement = db.get(Paiement, resultat.paiement.id_paiement)
        ligne = db.scalar(select(LigneFacture).where(LigneFacture.id_facture == facture.id_facture))
        assert facture.statut == StatutFacture.PAYEE
        assert paiement.statut == StatutPaiement.VALIDE
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF
        assert ligne.designation == "Abonnement QA Succes"
        assert ligne.quantite == 3
        assert ligne.prix_unitaire == Decimal("100000.50")
        assert ligne.montant == Decimal("300001.50")
        assert ligne.id_formule == formule.id_formule
        assert (ligne.quantite * ligne.prix_unitaire).quantize(Decimal("0.01")) == ligne.montant
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        assert compter(db, CompteurFacture) == 1
        assert db.get(CompteurFacture, 2027).derniere_valeur == 1

    def test_echec_conserve_echec_facture_tracable_et_aucun_droit_actif(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        instant = datetime(2027, 2, 11, 9, 0, tzinfo=UTC)

        resultat = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-ECHEC",
            scenario=ScenarioPaiementSimule.ECHEC,
            aujourd_hui=date(2027, 2, 11),
            instant=instant,
        )

        assert resultat.abonnement.statut == StatutAbonnement.EN_ATTENTE
        assert resultat.facture.statut == StatutFacture.EN_ATTENTE
        assert resultat.facture.montant_total == Decimal("300000.00")
        assert resultat.facture.montant_paye == Decimal("0.00")
        assert resultat.facture.cle_idempotence == "CLE-QA-ECHEC"
        assert resultat.facture.numero_facture == "FAC/2027/00001"
        assert resultat.paiement.statut == StatutPaiement.ECHOUE
        assert resultat.paiement.montant == Decimal("300000.00")
        assert resultat.paiement.reference == "SIM-2027-00001"
        assert resultat.paiement.date_paiement == instant
        assert resultat.paiement.est_simule is True

        db.expire_all()
        facture = db.get(Facture, resultat.facture.id_facture)
        paiement = db.get(Paiement, resultat.paiement.id_paiement)
        abonnement_db = db.get(Abonnement, abonnement.id_abonnement)
        montant_valide = db.scalar(
            select(func.coalesce(func.sum(Paiement.montant), 0)).where(
                Paiement.id_facture == facture.id_facture,
                Paiement.statut == StatutPaiement.VALIDE,
            )
        )
        assert montant_valide == Decimal("0")
        assert facture.statut == StatutFacture.EN_ATTENTE
        assert facture.montant_paye == montant_valide
        assert paiement.statut == StatutPaiement.ECHOUE
        assert paiement.id_facture == facture.id_facture
        assert facture.id_abonnement == abonnement.id_abonnement
        assert facture.id_apprenant == utilisateur.id_user
        assert abonnement_db.statut == StatutAbonnement.EN_ATTENTE
        assert regles_ateliers.abonnement_est_actif(abonnement_db, date.today()) is False
        assert regles_ateliers.abonnement_actif([abonnement_db], date.today()) is None
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1

    @pytest.mark.parametrize(
        "statut_paiement",
        [StatutPaiement.EN_ATTENTE, StatutPaiement.ECHOUE, StatutPaiement.REMBOURSE],
    )
    def test_paiement_non_valide_ne_declenche_pas_activation(self, db, statut_paiement):
        utilisateur, abonnement, formule = creer_abonnement(db)
        existante = _facture_existante(
            db,
            utilisateur,
            abonnement,
            cle="CLE-QA-EXISTANTE",
            statut_paiement=statut_paiement,
        )

        resultat = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-EXISTANTE")

        assert resultat.facture.id_facture == existante.id_facture
        assert resultat.paiement.statut == statut_paiement
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
        assert db.get(Facture, existante.id_facture).statut == StatutFacture.EN_ATTENTE
        assert db.get(Facture, existante.id_facture).montant_paye == Decimal("0.00")
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1

    def test_paiement_deja_valide_sans_double_activation(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-DEJA-VALIDE")
        assert premier.abonnement.statut == StatutAbonnement.ACTIF

        rejoue = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-DEJA-VALIDE")
        assert rejoue.facture.id_facture == premier.facture.id_facture
        assert rejoue.paiement.id_paiement == premier.paiement.id_paiement
        assert rejoue.abonnement.id_abonnement == abonnement.id_abonnement

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-AUTRE-CLE")
        assert erreur.value.code is CodeErreurFacturation.ABONNEMENT_NON_PAYABLE

        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF
        assert db.get(Facture, premier.facture.id_facture).statut == StatutFacture.PAYEE
        assert db.get(Paiement, premier.paiement.id_paiement).statut == StatutPaiement.VALIDE
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        assert db.get(CompteurFacture, date.today().year).derniere_valeur == 1

    def test_rejouer_un_paiement_deja_traite_ne_reactive_pas_l_abonnement(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-REJEU-EXPIRE")
        abonnement_db = db.get(Abonnement, abonnement.id_abonnement)
        abonnement_db.statut = StatutAbonnement.EXPIRE
        db.commit()

        rejoue = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-REJEU-EXPIRE")

        assert rejoue.facture.id_facture == premier.facture.id_facture
        assert rejoue.paiement.id_paiement == premier.paiement.id_paiement
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EXPIRE
        assert db.get(Facture, premier.facture.id_facture).statut == StatutFacture.PAYEE
        assert compter(db, Facture) == 1
        assert compter(db, Paiement) == 1


class TestFactureFigee:
    def test_modifier_prix_et_quotas_de_la_formule_ne_reecrit_pas_la_facture(self, db):
        formule = creer_formule(
            db,
            libelle="QA Initiale",
            prix_mensuel=Decimal("125000.00"),
            duree_mois=3,
            quota_heures=10,
            quota_ateliers=2,
        )
        utilisateur, abonnement, _ = creer_abonnement(db, formule=formule)
        resultat = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-FIGEE",
            aujourd_hui=date(2026, 11, 15),
        )
        facture_id = resultat.facture.id_facture
        ligne_id = resultat.facture.lignes[0].id_ligne
        assert resultat.facture.montant_total == Decimal("375000.00")
        assert resultat.facture.montant_paye == Decimal("375000.00")

        formule_db = db.get(Formule, formule.id_formule)
        formule_db.libelle = "QA Modifiee"
        formule_db.prix_mensuel = Decimal("250000.00")
        formule_db.duree_mois = 6
        formule_db.quota_heures = 99
        formule_db.quota_ateliers = 50
        db.commit()
        db.expire_all()

        facture = db.get(Facture, facture_id)
        ligne = db.get(LigneFacture, ligne_id)
        abonnement_db = db.get(Abonnement, abonnement.id_abonnement)
        formule_db = db.get(Formule, formule.id_formule)

        assert (formule_db.libelle, formule_db.prix_mensuel) == ("QA Modifiee", Decimal("250000.00"))
        assert (formule_db.duree_mois, formule_db.quota_heures, formule_db.quota_ateliers) == (6, 99, 50)
        assert facture.montant_total == Decimal("375000.00")
        assert facture.montant_paye == Decimal("375000.00")
        assert facture.statut == StatutFacture.PAYEE
        assert ligne.designation == "Abonnement QA Initiale"
        assert ligne.prix_unitaire == Decimal("125000.00")
        assert ligne.quantite == 3
        assert ligne.montant == Decimal("375000.00")
        assert ligne.id_formule == formule.id_formule
        assert ligne.montant == (ligne.quantite * ligne.prix_unitaire).quantize(Decimal("0.01"))
        assert ligne.montant == facture.montant_total
        assert (abonnement_db.quota_heures, abonnement_db.quota_ateliers) == (10, 2)

        rejoue = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-FIGEE",
            aujourd_hui=date(2026, 11, 16),
        )
        assert rejoue.facture.id_facture == facture_id
        assert rejoue.facture.montant_total == Decimal("375000.00")
        assert rejoue.facture.lignes[0].designation == "Abonnement QA Initiale"
        assert rejoue.facture.lignes[0].prix_unitaire == Decimal("125000.00")


class TestServicePaiementSimule:
    def test_meme_cle_et_meme_formule_renvoient_le_meme_resultat(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-REJEU",
            scenario=ScenarioPaiementSimule.SUCCES,
            aujourd_hui=date(2027, 1, 1),
        )

        second = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-REJEU",
            mode="Espèces",
            scenario=ScenarioPaiementSimule.ECHEC,
            aujourd_hui=date(2027, 1, 2),
        )

        assert second.facture.id_facture == premier.facture.id_facture
        assert second.paiement.id_paiement == premier.paiement.id_paiement
        assert second.abonnement.id_abonnement == premier.abonnement.id_abonnement
        assert second.paiement.mode_paiement.libelle == "MVola"
        assert second.paiement.statut == StatutPaiement.VALIDE
        assert second.facture.numero_facture == "FAC/2027/00001"
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        assert db.get(CompteurFacture, 2027).derniere_valeur == 1

    def test_meme_cle_apres_echec_renvoie_le_meme_echec_sans_activer(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-ECHEC-REJEU",
            scenario=ScenarioPaiementSimule.ECHEC,
            aujourd_hui=date(2027, 1, 1),
        )

        second = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-ECHEC-REJEU",
            scenario=ScenarioPaiementSimule.SUCCES,
            aujourd_hui=date(2027, 1, 2),
        )

        assert second.facture.id_facture == premier.facture.id_facture
        assert second.paiement.id_paiement == premier.paiement.id_paiement
        assert second.facture.statut == StatutFacture.EN_ATTENTE
        assert second.paiement.statut == StatutPaiement.ECHOUE
        assert second.abonnement.statut == StatutAbonnement.EN_ATTENTE
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
        assert db.get(Facture, premier.facture.id_facture).montant_paye == Decimal("0.00")
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        assert db.get(CompteurFacture, 2027).derniere_valeur == 1

    def test_cle_reutilisee_avec_une_autre_formule_provoque_un_conflit(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-CONFLIT")
        simple = formule_par_libelle(db, "Simple")

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, simple, cle="CLE-QA-CONFLIT")

        assert erreur.value.code is CodeErreurFacturation.FORMULE_INCOMPATIBLE
        assert compter(db, Facture) == 1
        assert compter(db, Paiement) == 1
        db.expire_all()
        facture = db.get(Facture, premier.facture.id_facture)
        assert facture.montant_total == Decimal("300000.00")
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    def test_cle_est_normalisee_avant_stockage_et_rejeu(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        premier = _payer(db, utilisateur, abonnement, formule, cle="  CLE-QA-ESPACES  ")

        assert premier.facture.cle_idempotence == "CLE-QA-ESPACES"
        rejoue = _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-ESPACES")
        assert rejoue.facture.id_facture == premier.facture.id_facture
        assert compter(db, Facture) == 1

    @pytest.mark.parametrize("cle", ["", "   ", "\t\n"])
    def test_cle_vide_refusee_par_le_service(self, db, cle):
        utilisateur, abonnement, formule = creer_abonnement(db)

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, formule, cle=cle)

        assert erreur.value.code is CodeErreurFacturation.CLE_IDEMPOTENCE_INVALIDE
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_meme_cle_est_independante_entre_deux_apprenants(self, db):
        premier_utilisateur, premier_abonnement, formule = creer_abonnement(db, email="qa-a@exemple.com")
        second_utilisateur, second_abonnement, _ = creer_abonnement(db, email="qa-b@exemple.com", formule=formule)

        premier = _payer(db, premier_utilisateur, premier_abonnement, formule, cle="CLE-QA-PARTAGEE")
        second = _payer(db, second_utilisateur, second_abonnement, formule, cle="CLE-QA-PARTAGEE")

        assert premier.facture.id_facture != second.facture.id_facture
        assert premier.paiement.id_paiement != second.paiement.id_paiement
        assert premier.facture.id_apprenant == premier_utilisateur.id_user
        assert second.facture.id_apprenant == second_utilisateur.id_user
        assert premier.facture.numero_facture != second.facture.numero_facture
        assert compter(db, Facture) == 2
        assert compter(db, LigneFacture) == 2
        assert compter(db, Paiement) == 2
        assert db.get(Abonnement, premier_abonnement.id_abonnement).statut == StatutAbonnement.ACTIF
        assert db.get(Abonnement, second_abonnement.id_abonnement).statut == StatutAbonnement.ACTIF

    @pytest.mark.parametrize(
        "statut",
        [StatutAbonnement.EXPIRE, StatutAbonnement.SUSPENDU, StatutAbonnement.ACTIF],
    )
    def test_abonnement_non_payable_selon_son_statut(self, db, statut):
        utilisateur, abonnement, formule = creer_abonnement(db, statut=statut)

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, formule, cle=f"CLE-QA-STATUT-{statut.value}")

        assert erreur.value.code is CodeErreurFacturation.ABONNEMENT_NON_PAYABLE
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        db.expire_all()
        assert db.get(Abonnement, abonnement.id_abonnement).statut == statut

    def test_abonnement_d_un_autre_apprenant_est_introuvable(self, db):
        _proprietaire, abonnement, formule = creer_abonnement(db, email="qa-proprietaire@exemple.com")
        intrus, _, _ = creer_abonnement(db, email="qa-intrus@exemple.com", formule=formule)

        with pytest.raises(ErreurFacturation) as erreur:
            payer_abonnement_simule(
                db,
                id_apprenant=intrus.id_user,
                id_abonnement=abonnement.id_abonnement,
                id_formule=formule.id_formule,
                cle_idempotence="CLE-QA-INTRUS",
                libelle_mode_paiement="MVola",
                scenario=ScenarioPaiementSimule.SUCCES,
            )

        assert erreur.value.code is CodeErreurFacturation.ABONNEMENT_INTROUVABLE
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_formule_differente_de_l_abonnement_refusee(self, db):
        utilisateur, abonnement, _ = creer_abonnement(db)
        simple = formule_par_libelle(db, "Simple")

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, simple, cle="CLE-QA-AUTRE-FORMULE")

        assert erreur.value.code is CodeErreurFacturation.FORMULE_INCOMPATIBLE
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_mode_inconnu_ou_inactif_refuse(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        mode = _mode(db, "Espèces")
        mode.est_actif = False
        db.commit()

        for libelle in ("Espèces", "Bitcoin"):
            with pytest.raises(ErreurFacturation) as erreur:
                _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-MODE", mode=libelle)
            assert erreur.value.code is CodeErreurFacturation.MODE_PAIEMENT_INCONNU

        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert compter(db, LigneFacture) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_montant_nul_refuse_sans_facture(self, db):
        formule = creer_formule(
            db,
            libelle="QA Gratuite",
            prix_mensuel=Decimal("0.00"),
            duree_mois=1,
            quota_heures=0,
            quota_ateliers=0,
        )
        utilisateur, abonnement, _ = creer_abonnement(db, formule=formule)

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-MONTANT")

        assert erreur.value.code is CodeErreurFacturation.MONTANT_INVALIDE
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert compter(db, LigneFacture) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_paiement_simule_refuse_en_production(self, db, monkeypatch):
        utilisateur, abonnement, formule = creer_abonnement(db)
        monkeypatch.setattr(get_settings(), "environment", "production")

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-PROD")

        assert erreur.value.code is CodeErreurFacturation.PAIEMENT_SIMULE_INTERDIT
        assert compter(db, Facture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_numerotation_epuisee_annule_tout(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        db.add(CompteurFacture(annee=2027, derniere_valeur=99999))
        db.commit()

        with pytest.raises(ErreurFacturation) as erreur:
            _payer(
                db,
                utilisateur,
                abonnement,
                formule,
                cle="CLE-QA-EPUISEE",
                aujourd_hui=date(2027, 12, 31),
            )

        assert erreur.value.code is CodeErreurFacturation.NUMEROTATION_EPUISEE
        db.expire_all()
        assert db.get(CompteurFacture, 2027).derniere_valeur == 99999
        assert compter(db, Facture) == 0
        assert compter(db, LigneFacture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_facture_idempotente_sans_paiement_provoque_un_rollback(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        facture = Facture(
            id_apprenant=utilisateur.id_user,
            id_abonnement=abonnement.id_abonnement,
            numero_facture="FAC/2027/00001",
            cle_idempotence="CLE-QA-SANS-PAIEMENT",
            date_emission=date(2027, 1, 1),
            date_echeance=date(2027, 1, 1),
            montant_total=Decimal("300000.00"),
            montant_paye=Decimal("0.00"),
            statut=StatutFacture.EN_ATTENTE,
        )
        db.add(facture)
        db.commit()

        with pytest.raises(RuntimeError, match="sans paiement"):
            _payer(db, utilisateur, abonnement, formule, cle="CLE-QA-SANS-PAIEMENT")

        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 0
        assert compter(db, Paiement) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_erreur_technique_au_commit_annule_tout_et_autorise_le_rejeu(self, db, monkeypatch):
        utilisateur, abonnement, formule = creer_abonnement(db)

        def commit_en_panne(self):
            raise RuntimeError("panne transactionnelle QA")

        with monkeypatch.context() as contexte:
            contexte.setattr(Session, "commit", commit_en_panne)
            with pytest.raises(RuntimeError, match="panne transactionnelle QA"):
                _payer(
                    db,
                    utilisateur,
                    abonnement,
                    formule,
                    cle="CLE-QA-PANNE",
                    aujourd_hui=date(2027, 1, 1),
                )

        db.expire_all()
        assert compter(db, Facture) == 0
        assert compter(db, LigneFacture) == 0
        assert compter(db, Paiement) == 0
        assert compter(db, CompteurFacture) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

        rejoue = _payer(
            db,
            utilisateur,
            abonnement,
            formule,
            cle="CLE-QA-PANNE",
            aujourd_hui=date(2027, 1, 1),
        )
        assert rejoue.facture.numero_facture == "FAC/2027/00001"
        assert rejoue.abonnement.statut == StatutAbonnement.ACTIF

    def test_erreur_technique_sur_un_autre_conflit_annule_tout(self, db):
        utilisateur, abonnement, formule = creer_abonnement(db)
        db.add(
            Facture(
                id_apprenant=utilisateur.id_user,
                id_abonnement=abonnement.id_abonnement,
                numero_facture="FAC/2027/00001",
                cle_idempotence="CLE-QA-AUTRE",
                date_emission=date(2027, 1, 1),
                date_echeance=date(2027, 1, 1),
                montant_total=Decimal("300000.00"),
                montant_paye=Decimal("0.00"),
                statut=StatutFacture.EN_ATTENTE,
            )
        )
        db.commit()

        with pytest.raises(IntegrityError):
            _payer(
                db,
                utilisateur,
                abonnement,
                formule,
                cle="CLE-QA-COLLISION-NUMERO",
                aujourd_hui=date(2027, 2, 1),
            )

        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 0
        assert compter(db, Paiement) == 0
        assert compter(db, CompteurFacture) == 0
        assert db.get(Abonnement, abonnement.id_abonnement).statut == StatutAbonnement.EN_ATTENTE

    def test_course_entre_deux_abonnements_meme_cle_est_rattrapee_par_la_contrainte_unique(self, db):
        formule = formule_par_libelle(db, "Luxe")
        utilisateur, abonnement_externe, _ = creer_abonnement(db, formule=formule)
        abonnement_interne = ajouter_abonnement(db, utilisateur, formule)
        factures_internes: list[int] = []

        class FournisseurConflictuel:
            def traiter(self, montant: Decimal, mode: ModePaiement) -> bool:
                with SessionLocal() as session:
                    interne = _payer(
                        session,
                        utilisateur,
                        abonnement_interne,
                        formule,
                        cle="CLE-QA-COURSE",
                        aujourd_hui=date(2027, 3, 1),
                    )
                    factures_internes.append(interne.facture.id_facture)
                return True

        resultat = _payer(
            db,
            utilisateur,
            abonnement_externe,
            formule,
            cle="CLE-QA-COURSE",
            aujourd_hui=date(2027, 3, 2),
            fournisseur=FournisseurConflictuel(),
        )

        assert factures_internes == [resultat.facture.id_facture]
        assert resultat.abonnement.id_abonnement == abonnement_interne.id_abonnement
        assert resultat.facture.date_emission == date(2027, 3, 1)
        db.expire_all()
        assert db.get(Abonnement, abonnement_externe.id_abonnement).statut == StatutAbonnement.EN_ATTENTE
        assert db.get(Abonnement, abonnement_interne.id_abonnement).statut == StatutAbonnement.ACTIF
        assert compter(db, Facture) == 1
        assert compter(db, LigneFacture) == 1
        assert compter(db, Paiement) == 1
        assert db.get(CompteurFacture, 2027).derniere_valeur == 1
        facture = db.get(Facture, resultat.facture.id_facture)
        assert facture.id_abonnement == abonnement_interne.id_abonnement
        assert facture.cle_idempotence == "CLE-QA-COURSE"
