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

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from enum import Enum
from typing import Protocol

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    Abonnement,
    Apprenant,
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
from app.services.regles_ateliers import date_utc

logger = logging.getLogger(__name__)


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
    TRANSITION_ABONNEMENT_INVALIDE = "TRANSITION_ABONNEMENT_INVALIDE"
    PERIODE_ABONNEMENT_TERMINEE = "PERIODE_ABONNEMENT_TERMINEE"
    ABONNEMENT_ACTIF_EXISTANT = "ABONNEMENT_ACTIF_EXISTANT"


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
    - L'ordre de verrouillage est toujours Apprenant puis Abonnement, identique à la suspension
      (US179) et aux appels IA (US176), afin d'éviter tout interblocage. Le fournisseur de paiement
      est appelé hors de tout verrou de ligne pour qu'aucune session de rappel ne puisse attendre un
      verrou détenu par cette transaction.
    """
    if get_settings().environment.strip().lower() == "production":
        raise ErreurFacturation(CodeErreurFacturation.PAIEMENT_SIMULE_INTERDIT)
    cle = cle_idempotence.strip()
    if not cle:
        raise ErreurFacturation(CodeErreurFacturation.CLE_IDEMPOTENCE_INVALIDE)

    emission = aujourd_hui or date.today()
    moment = instant or maintenant()

    # Phase 1 : lecture de validation sans verrou de ligne. Le fournisseur est appelé ensuite,
    # hors de tout verrou, pour ne pas exposer ce rappel à un interblocage.
    abonnement = db.scalar(
        select(Abonnement).where(Abonnement.id_abonnement == id_abonnement, Abonnement.id_apprenant == id_apprenant)
    )
    if abonnement is None:
        # Même réponse qu'un abonnement inexistant : celui d'un tiers n'est pas révélé
        raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_INTROUVABLE)
    if abonnement.id_formule != id_formule:
        raise ErreurFacturation(CodeErreurFacturation.FORMULE_INCOMPATIBLE)
    # Idempotence : une clé déjà utilisée renvoie le résultat initial, même si l'abonnement
    # est déjà actif. La vérification précède le contrôle de statut pour ne pas rejeter un rejeu.
    existante = _facture_par_cle(db, id_apprenant, cle)
    if existante is not None:
        return _reutiliser_facture(existante, id_formule)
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

    # Valeurs effectives de la formule (instantané de souscription US180, sinon formule courante),
    # figées avant l'appel au fournisseur : l'expiration de session en phase 2 ne doit pas recharger
    # une formule modifiée entre-temps et fausser les lignes de la facture.
    id_formule_facture = abonnement.id_formule
    libelle_formule = libelle_formule_effectif(abonnement)
    duree_formule = duree_mois_formule_effective(abonnement)
    prix_formule = prix_mensuel_formule_effectif(abonnement)
    montant = (Decimal(prix_formule) * duree_formule).quantize(Decimal("0.01"))
    if montant <= 0:
        raise ErreurFacturation(CodeErreurFacturation.MONTANT_INVALIDE)
    id_mode_paiement = mode.id_mode_paiement

    prestataire = fournisseur or SimulateurPaiement(scenario)
    try:
        reussi = prestataire.traiter(montant, mode)
    except Exception:
        db.rollback()
        raise

    # Phase 2 : écriture finale dans une seule transaction, verrou Apprenant puis Abonnement.
    try:
        # Verrou cohérent : l'apprenant est verrouillé avant l'abonnement, identique à la suspension
        # (US179) et aux appels IA (US176), afin d'éviter tout interblocage. ``SELECT ... FOR UPDATE``
        # est utilisé en SQL brut pour garantir des verrous de ligne exclusifs et bloquants sur les deux
        # tables, dans le même ordre partout dans l'application.
        db.execute(
            text("SELECT 1 FROM apprenant WHERE id_user = :id_user FOR UPDATE"),
            {"id_user": id_apprenant},
        )
        db.execute(
            text(
                "SELECT 1 FROM abonnement WHERE id_abonnement = :id_abonnement "
                "AND id_apprenant = :id_apprenant FOR UPDATE"
            ),
            {"id_abonnement": id_abonnement, "id_apprenant": id_apprenant},
        )
        # Re-lire l'abonnement APRÈS acquisition des verrous : sans expiration, db.get renverrait
        # l'objet chargé en phase 1 (statut EN_ATTENTE), masquant l'activation concurrente.
        db.expire_all()
        abonnement = db.get(Abonnement, id_abonnement)
        if abonnement is None or abonnement.id_apprenant != id_apprenant:
            # Même réponse qu'un abonnement inexistant : celui d'un tiers n'est pas révélé
            raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_INTROUVABLE)
        # Re-vérification sous verrou : état et idempotence peuvent avoir changé entre les phases.
        if abonnement.id_formule != id_formule:
            raise ErreurFacturation(CodeErreurFacturation.FORMULE_INCOMPATIBLE)
        # Idempotence revérifiée sous verrou : un concurrent ayant créé la facture avec la
        # même clé doit réutiliser le résultat au lieu d'être rejeté par le statut.
        existante = _facture_par_cle(db, id_apprenant, cle)
        if existante is not None:
            resultat = _reutiliser_facture(existante, id_formule)
            db.commit()  # libère les verrous posés pendant la lecture
            return resultat
        if abonnement.statut != StatutAbonnement.EN_ATTENTE:
            raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_NON_PAYABLE)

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
                    id_formule=id_formule_facture,
                    designation=f"Abonnement {libelle_formule}",
                    quantite=duree_formule,
                    prix_unitaire=prix_formule,
                    montant=montant,
                )
            ],
        )
        paiement = Paiement(
            id_mode_paiement=id_mode_paiement,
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


# ----- Administration des abonnements et factures (US179) -----


def statut_abonnement_effectif(abonnement: Abonnement, jour: date) -> StatutAbonnement:
    """Statut effectif : un ACTIF dont la date_fin est dépassée est EXPIRE (date_fin inclusive)."""
    if abonnement.statut == StatutAbonnement.ACTIF and abonnement.date_fin < jour:
        return StatutAbonnement.EXPIRE
    return abonnement.statut


def _verrouiller_abonnement(db: Session, id_abonnement: int) -> Abonnement:
    """Verrouille l'apprenant puis l'abonnement, dans le même ordre que les réservations et les appels IA.

    L'identifiant de l'apprenant est lu sans verrou (clé étrangère immuable), puis la ligne Apprenant est
    verrouillée avant la ligne Abonnement pour ne pas inverser l'ordre des verrous.
    """
    id_apprenant = db.scalar(select(Abonnement.id_apprenant).where(Abonnement.id_abonnement == id_abonnement))
    if id_apprenant is None:
        raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_INTROUVABLE)
    db.scalar(select(Apprenant).where(Apprenant.id_user == id_apprenant).with_for_update(of=Apprenant))
    abonnement = db.scalar(
        select(Abonnement).where(Abonnement.id_abonnement == id_abonnement).with_for_update(of=Abonnement)
    )
    if abonnement is None:
        raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_INTROUVABLE)
    return abonnement


def _journaliser_action_admin(action: str, id_admin: int, id_abonnement: int) -> None:
    logger.info(
        "Action admin facturation action=%s id_admin=%s id_abonnement=%s",
        action,
        id_admin,
        id_abonnement,
    )


def suspendre_abonnement(
    db: Session,
    *,
    id_abonnement: int,
    id_admin: int,
    instant: datetime | None = None,
) -> Abonnement:
    """Suspend un abonnement ACTIF effectif ; la date_fin et les réservations existantes restent inchangées."""
    moment = instant or datetime.now(UTC)
    jour = date_utc(moment)
    try:
        abonnement = _verrouiller_abonnement(db, id_abonnement)
        if abonnement.statut == StatutAbonnement.ACTIF and abonnement.date_fin < jour:
            raise ErreurFacturation(CodeErreurFacturation.PERIODE_ABONNEMENT_TERMINEE)
        if abonnement.statut != StatutAbonnement.ACTIF:
            raise ErreurFacturation(CodeErreurFacturation.TRANSITION_ABONNEMENT_INVALIDE)
        abonnement.statut = StatutAbonnement.SUSPENDU
        db.commit()
    except ErreurFacturation:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(abonnement)
    _journaliser_action_admin("SUSPENSION", id_admin, id_abonnement)
    return abonnement


def reactiver_abonnement(
    db: Session,
    *,
    id_abonnement: int,
    id_admin: int,
    instant: datetime | None = None,
) -> Abonnement:
    """Réactive un abonnement SUSPENDU non expiré, sans autre abonnement actif (R37) ; date_fin inchangée."""
    moment = instant or datetime.now(UTC)
    jour = date_utc(moment)
    try:
        abonnement = _verrouiller_abonnement(db, id_abonnement)
        if abonnement.statut != StatutAbonnement.SUSPENDU:
            raise ErreurFacturation(CodeErreurFacturation.TRANSITION_ABONNEMENT_INVALIDE)
        if abonnement.date_fin < jour:
            raise ErreurFacturation(CodeErreurFacturation.PERIODE_ABONNEMENT_TERMINEE)

        autres_actifs = db.scalars(
            select(Abonnement).where(
                Abonnement.id_apprenant == abonnement.id_apprenant,
                Abonnement.id_abonnement != abonnement.id_abonnement,
                Abonnement.statut == StatutAbonnement.ACTIF,
                Abonnement.date_debut <= jour,
                Abonnement.date_fin >= jour,
            )
        ).all()
        if autres_actifs:
            if len(autres_actifs) > 1:
                logger.error(
                    "Anomalie R37 : plusieurs abonnements actifs (%s)",
                    ", ".join(str(autre.id_abonnement) for autre in autres_actifs),
                )
            raise ErreurFacturation(CodeErreurFacturation.ABONNEMENT_ACTIF_EXISTANT)

        abonnement.statut = StatutAbonnement.ACTIF
        db.commit()
    except ErreurFacturation:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(abonnement)
    _journaliser_action_admin("REACTIVATION", id_admin, id_abonnement)
    return abonnement
