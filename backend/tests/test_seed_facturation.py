"""Seed de facturation de démonstration (US172) : abonnement ACTIF, facture payée, paiement simulé idempotents."""

from decimal import Decimal

from sqlalchemy import func, select

from app import seed
from app.models import (
    Abonnement,
    Facture,
    LigneFacture,
    ModePaiement,
    Paiement,
    StatutAbonnement,
    StatutFacture,
    StatutPaiement,
    Utilisateur,
)
from app.seed_facturation import CLE_FACTURE_DEMO, EMAIL_APPRENANT_DEMO


def _compter(db, modele) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(modele))


class TestSeedFacturation:
    def test_seed_demo_cree_la_facturation_payee_sans_doublon(self, db, monkeypatch):
        monkeypatch.setenv("SEED_DEMO", "true")

        seed.main()

        assert _compter(db, ModePaiement) == 5
        apprenant = db.scalar(select(Utilisateur).where(Utilisateur.email == EMAIL_APPRENANT_DEMO))
        abonnement = db.scalar(select(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user))
        assert abonnement.statut == StatutAbonnement.ACTIF
        assert _compter(db, Facture) == 1
        assert _compter(db, LigneFacture) == 1
        assert _compter(db, Paiement) == 1

        facture = db.scalar(select(Facture))
        assert facture.statut == StatutFacture.PAYEE
        assert facture.cle_idempotence == CLE_FACTURE_DEMO
        assert facture.devise == "MGA"
        assert facture.montant_total == Decimal("300000.00")
        assert facture.montant_paye == facture.montant_total
        ligne = db.scalar(select(LigneFacture))
        assert ligne.montant == facture.montant_total
        paiement = db.scalar(select(Paiement))
        assert paiement.statut == StatutPaiement.VALIDE
        assert paiement.est_simule is True
        assert paiement.montant == facture.montant_total
        assert paiement.reference.startswith("SIM-")
        assert paiement.mode_paiement.libelle == "MVola"

        # Second démarrage du conteneur : aucune nouvelle facture, ligne ou paiement
        seed.main()
        assert _compter(db, ModePaiement) == 5
        assert _compter(db, Facture) == 1
        assert _compter(db, LigneFacture) == 1
        assert _compter(db, Paiement) == 1
        # L'abonnement de l'apprenant US172 ne doit pas doubler (le seed US155 ajoute un 2e compte apprenant).
        abonnements_apprenant = db.scalar(
            select(func.count()).select_from(Abonnement).where(Abonnement.id_apprenant == apprenant.id_user)
        )
        assert abonnements_apprenant == 1

    def test_modes_paiement_charges_meme_sans_seed_demo(self, db, monkeypatch):
        monkeypatch.setenv("SEED_DEMO", "false")

        seed.main()

        libelles = set(db.scalars(select(ModePaiement.libelle)))
        assert libelles == {"Espèces", "MVola", "Orange Money", "Airtel Money", "Carte bancaire"}
        assert _compter(db, Facture) == 0
        assert _compter(db, Utilisateur) == 0
