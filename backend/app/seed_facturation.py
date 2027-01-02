"""Facturation de démonstration (SEED_DEMO=true) : facture payée et paiement simulé de l'apprenant démo.

L'abonnement de démonstration reste ACTIF (il ne passe pas par le paiement en attente de l'inscription) ;
une facture PAYEE, sa ligne et un paiement simulé VALIDE sont ajoutés une seule fois. Le seed est relancé à
chaque démarrage : la clé d'idempotence ``CLE_FACTURE_DEMO`` évite toute duplication.
"""

from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Abonnement,
    Facture,
    Formule,
    LigneFacture,
    ModePaiement,
    Paiement,
    StatutFacture,
    StatutPaiement,
    Utilisateur,
)
from app.services.facturation import prochaine_numero_facture, reference_paiement_simule
from app.services.formules import (
    duree_mois_formule_effective,
    libelle_formule_effectif,
    prix_mensuel_formule_effectif,
)

EMAIL_APPRENANT_DEMO = "apprenant@digitheque.mg"
CLE_FACTURE_DEMO = "SEED-DEMO-ABONNEMENT"
MODE_PAIEMENT_DEMO = "MVola"


def charger_facturation_demo(db: Session) -> int:
    """Ajoute la facture payée et le paiement simulé de démonstration s'ils n'existent pas encore.

    Renvoie 1 si une facture a été créée, 0 sinon (déjà présente ou compte démo absent).
    """
    apprenant = db.scalar(select(Utilisateur).where(Utilisateur.email == EMAIL_APPRENANT_DEMO))
    if apprenant is None or apprenant.apprenant is None:
        return 0
    abonnement = db.scalar(
        select(Abonnement)
        .where(Abonnement.id_apprenant == apprenant.id_user)
        .order_by(Abonnement.date_debut.desc(), Abonnement.id_abonnement.desc())
        .limit(1)
    )
    if abonnement is None:
        return 0
    deja_facture = db.scalar(
        select(Facture.id_facture).where(
            Facture.id_apprenant == apprenant.id_user,
            Facture.cle_idempotence == CLE_FACTURE_DEMO,
        )
    )
    if deja_facture is not None:
        return 0
    formule = abonnement.formule or db.get(Formule, abonnement.id_formule)
    mode = db.scalar(select(ModePaiement).where(ModePaiement.libelle == MODE_PAIEMENT_DEMO))
    if formule is None or mode is None:
        return 0
    prix_unitaire = prix_mensuel_formule_effectif(abonnement)
    quantite = duree_mois_formule_effective(abonnement)
    libelle = libelle_formule_effectif(abonnement)
    montant = (Decimal(prix_unitaire) * quantite).quantize(Decimal("0.01"))
    if montant <= 0:
        return 0

    emission = date.today()
    echeance = max(emission, abonnement.date_fin)
    numero = prochaine_numero_facture(db, emission.year)
    facture = Facture(
        id_apprenant=apprenant.id_user,
        id_abonnement=abonnement.id_abonnement,
        numero_facture=numero,
        cle_idempotence=CLE_FACTURE_DEMO,
        date_emission=emission,
        date_echeance=echeance,
        montant_remise=Decimal("0.00"),
        montant_total=montant,
        montant_paye=montant,
        statut=StatutFacture.PAYEE,
        type_facture="ABONNEMENT",
        devise="MGA",
        lignes=[
            LigneFacture(
                id_formule=formule.id_formule,
                designation=f"Abonnement {libelle}",
                quantite=quantite,
                prix_unitaire=prix_unitaire,
                montant=montant,
            )
        ],
    )
    facture.paiements.append(
        Paiement(
            id_mode_paiement=mode.id_mode_paiement,
            date_paiement=datetime.now(UTC),
            montant=montant,
            reference=reference_paiement_simule(numero),
            statut=StatutPaiement.VALIDE,
            est_simule=True,
        )
    )
    db.add(facture)
    db.commit()
    return 1
