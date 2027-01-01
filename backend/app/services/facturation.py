"""Facturation : paiement simulé d'un abonnement, numérotation atomique et lectures US173.

La simulation (D-FAC-2) est isolée derrière l'interface ``FournisseurPaiement`` : ``SimulateurPaiement`` est
la seule implémentation en v1 et elle est refusée en production. Un futur prestataire réel pourra implémenter
la même interface et écrire ses paiements avec ``est_simule=False``.

Le paiement simulé est idempotent par clé fournie par le client : la clé est stockée sur la facture avec un
index unique ``(id_apprenant, cle_idempotence)``. Le verrou de la ligne d'abonnement sérialise les demandes
d'un même abonnement et l'index unique rattrape les courses entre abonnements d'un même apprenant.

Les fonctions de lecture suivantes sont exposées pour US173 :

- ``abonnement_connecte`` : retourne l'abonnement actif ou EN_ATTENTE de l'apprenant connecté.
- ``lister_factures_apprenant`` : liste les factures de l'apprenant connecté, triées du plus récent
  au plus ancien, avec filtre facultatif par statut.
- ``detail_facture_apprenant`` : retourne le détail d'une facture de l'apprenant connecté, avec
  lignes, paiements optionnels, échéances optionnelles.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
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
from app.services.formules import (
    duree_mois_formule_effective,
    libelle_formule_effectif,
    prix_mensuel_formule_effectif,
)


class ScenarioPaiementSimule(str, Enum):
    """Issue choisie par le client pour le paiement simulé (jamais persistée telle quelle)."""

    SUCCES = "SUCCES"
    ECHEC = "ECHEC"


class CodeErreurFacturation(str, Enum):
    ABONNEMENT_INTROUVABLE = "ABONNEMENT_INTROUVABLE"
    FORMULE_INCOMPATIBLE = "FORMULE_INCOMPATIBLE"
    ABONNEMENT_NON_PAYABLE = "ABONNEMENT_NON_PAYABLE"
    MODE_PAIEMENT_INCONNU = "MODE_PAIEMENT_INCONNU"
    PAIEMENT_SIMULE_INTERDIT = "PAIEMENT_SIMULE_INTERDIT"
    CLE_IDEMPOTENCE_INVALIDE = "CLE_IDEMPOTENCE_INVALIDE"
    MONTANT_INVALIDE = "MONTANT_INVALIDE"
    NUMEROTATION_EPUISEE = "NUMEROTATION_EPUISEE"


class ErreurFacturation(Exception):
    """Erreur métier de facturation, traduite en HTTP par la route."""

    def __init__(self, code: CodeErreurFacturation) -> None:
        self.code = code
        super().__init__(code.value)


class FournisseurPaiement(Protocol):
    """Frontière entre le paiement simulé et un futur prestataire réel."""

    def traiter(self, montant: Decimal, mode: ModePaiement) -> bool:
        """Retourne vrai si le paiement est accepté, faux s'il est refusé."""


class SimulateurPaiement:
    """Paiement simulé : aucune requête externe, résultat décidé par le scénario de test."""

    def __init__(self, scenario: ScenarioPaiementSimule) -> None:
        self.scenario = scenario

    def traiter(self, montant: Decimal, mode: ModePaiement) -> bool:  # noqa: ARG002
        return self.scenario is ScenarioPaiementSimule.SUCCES


@dataclass
class ResultatPaiementSimule:
    facture: Facture
    paiement: Paiement
    abonnement: Abonnement


def maintenant() -> datetime:
    return datetime.now(UTC)


def prochaine_numero_facture(db: Session, annee: int) -> str:
    """Numéro ``FAC/AAAA/NNNNN`` unique, remis à 00001 chaque année (D-FAC-1), atomique en base.

    L'upsert sur ``compteur_facture`` verrouille la ligne de l'année jusqu'au commit : deux créations
    simultanées obtiennent des numéros distincts et un rollback ne laisse pas de trou.
    """
    requete = (
        pg_insert(CompteurFacture)
        .values(annee=annee, derniere_valeur=1)
        .on_conflict_do_update(
            index_elements=[CompteurFacture.annee],
            set_={"derniere_valeur": CompteurFacture.derniere_valeur + 1},
        )
        .returning(CompteurFacture.derniere_valeur)
    )
    valeur = db.execute(requete).scalar_one()
    if valeur > 99999:
        raise ErreurFacturation(CodeErreurFacturation.NUMEROTATION_EPUISEE)
    return f"FAC/{annee}/{valeur:05d}"


def reference_paiement_simule(numero_facture: str) -> str:
    """Référence de paiement dérivée du numéro de facture : unique et stable pour une facture donnée."""
    return "SIM-" + numero_facture.removeprefix("FAC/").replace("/", "-")


def _facture_par_cle(db: Session, id_apprenant: int, cle_idempotence: str) -> Facture | None:
    return db.scalar(
        select(Facture).where(
            Facture.id_apprenant == id_apprenant,
            Facture.cle_idempotence == cle_idempotence,
        )
    )


def _reutiliser_facture(facture: Facture, id_formule: int) -> ResultatPaiementSimule:
    """Rejoue le résultat d'une clé déjà utilisée, sans rien créer ni modifier."""
    if facture.abonnement.id_formule != id_formule:
        raise ErreurFacturation(CodeErreurFacturation.FORMULE_INCOMPATIBLE)
    if not facture.paiements:
        raise RuntimeError("Facture idempotente sans paiement.")
    paiement = max(facture.paiements, key=lambda p: p.id_paiement)
    return ResultatPaiementSimule(facture=facture, paiement=paiement, abonnement=facture.abonnement)


def _est_conflit_cle_idempotence(erreur: IntegrityError) -> bool:
    return "uq_facture_apprenant_cle_idempotence" in str(getattr(erreur, "orig", erreur))


def _montant_facture(formule: Formule) -> Decimal:
    montant = Decimal(formule.prix_mensuel) * formule.duree_mois
    return montant.quantize(Decimal("0.01"))


def payer_abonnement_simule(
    db: Session,
    *,
    id_apprenant: int,
    id_abonnement: int,
    id_formule: int,
    cle_idempotence: str,
    libelle_mode_paiement: str,
    scenario: ScenarioPaiementSimule = ScenarioPaiementSimule.SUCCES,
    aujourd_hui: date | None = None,
    fournisseur: FournisseurPaiement | None = None,
    instant: datetime | None = None,
) -> ResultatPaiementSimule:
    """Paie (simulation) l'abonnement en attente de l'apprenant et active l'abonnement si succès.

    - La facture, ses lignes, le paiement et l'activation sont écrits dans une seule transaction.
    - Un échec de paiement simulé est un résultat métier : facture et paiement ECHOUE sont conservés.
    - Une erreur technique annule tout (rollback complet).
    - La même clé et la même formule renvoient le résultat initial ; une formule différente vaut 409.
    """
    if get_settings().environment.strip().lower() == "production":
        raise ErreurFacturation(CodeErreurFacturation.PAIEMENT_SIMULE_INTERDIT)
    cle = cle_idempotence.strip()
    if not cle:
        raise ErreurFacturation(CodeErreurFacturation.CLE_IDEMPOTENCE_INVALIDE)

    emission = aujourd_hui or date.today()
    moment = instant or maintenant()
    try:
        abonnement = db.scalar(
            select(Abonnement)
            .where(Abonnement.id_abonnement == id_abonnement, Abonnement.id_apprenant == id_apprenant)
            .with_for_update(of=Abonnement)
        )
        if abonnement is None:
            # Même réponse qu'un abonnement inexistant : celui d'un tiers n'est pas révélé
            raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_INTROUVABLE)

        existante = _facture_par_cle(db, id_apprenant, cle)
        if existante is not None:
            resultat = _reutiliser_facture(existante, id_formule)
            db.commit()  # libère le verrou posé pendant la lecture
            return resultat

        if abonnement.id_formule != id_formule:
            raise ErreurFacturation(CodeErreurFacturation.FORMULE_INCOMPATIBLE)
        if abonnement.statut != StatutAbonnement.EN_ATTENTE:
            raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_NON_PAYABLE)

        mode = db.scalar(
            select(ModePaiement).where(
                ModePaiement.libelle == libelle_mode_paiement,
                ModePaiement.est_actif.is_(True),
            )
        )
        if mode is None:
            raise ErreurFacturation(CodeErreurFacturation.MODE_PAIEMENT_INCONNU)

        formule = abonnement.formule
        prix_unitaire = prix_mensuel_formule_effectif(abonnement)
        quantite = duree_mois_formule_effective(abonnement)
        libelle = libelle_formule_effectif(abonnement)
        montant = (Decimal(prix_unitaire) * quantite).quantize(Decimal("0.01"))
        if montant <= 0:
            raise ErreurFacturation(CodeErreurFacturation.MONTANT_INVALIDE)

        prestataire = fournisseur or SimulateurPaiement(scenario)
        reussi = prestataire.traiter(montant, mode)

        numero = prochaine_numero_facture(db, emission.year)
        reference = reference_paiement_simule(numero)
        facture = Facture(
            id_apprenant=id_apprenant,
            id_abonnement=abonnement.id_abonnement,
            numero_facture=numero,
            cle_idempotence=cle,
            date_emission=emission,
            date_echeance=emission,
            montant_remise=Decimal("0.00"),
            montant_total=montant,
            montant_paye=montant if reussi else Decimal("0.00"),
            statut=StatutFacture.PAYEE if reussi else StatutFacture.EN_ATTENTE,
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
        paiement = Paiement(
            id_mode_paiement=mode.id_mode_paiement,
            date_paiement=moment,
            montant=montant,
            reference=reference,
            statut=StatutPaiement.VALIDE if reussi else StatutPaiement.ECHOUE,
            est_simule=True,
        )
        facture.paiements.append(paiement)
        if reussi:
            abonnement.statut = StatutAbonnement.ACTIF
        db.add(facture)
        db.flush()
        db.commit()
        return ResultatPaiementSimule(facture=facture, paiement=paiement, abonnement=abonnement)
    except ErreurFacturation:
        db.rollback()
        raise
    except IntegrityError as erreur:
        db.rollback()
        if _est_conflit_cle_idempotence(erreur):
            existante = _facture_par_cle(db, id_apprenant, cle)
            if existante is not None:
                resultat = _reutiliser_facture(existante, id_formule)
                db.commit()
                return resultat
        raise
    except Exception:
        db.rollback()
        raise
