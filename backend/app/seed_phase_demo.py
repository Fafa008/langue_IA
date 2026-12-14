"""Comptes de démonstration des phases passive et active (US155), seulement si SEED_DEMO=true.

Deux apprenants de démonstration ouvrent chacun un parcours déjà avancé, directement au seed, pour que les
deux comportements soient observables sans devoir dérouler tout le parcours :

- ``apprenant@digitheque.mg`` (compte de ``app/seed.py``) : leçon 12 atteinte, phase **passive** ;
- ``apprenant.actif@digitheque.mg`` (créé ici, même mot de passe) : leçon 50 atteinte, phase **active**.

Chaque parcours reprend le diagnostic terminé de démonstration en anglais (niveau B2, celui de
``app/seed_ateliers.py`` pour le premier compte ; créé à l'identique pour le second) et reçoit les trois
exercices de démonstration de sa leçon (`app/seed_parcours.py`, leçons 12 et 50). La phase se déduit de la
leçon atteinte (`app/services/phase_parcours.py`) : la rédaction y reçoit le feedback de la phase
(passive : erreurs essentielles sans version corrigée ; active : version corrigée comprise).

Idempotent : un diagnostic ou un parcours de démonstration déjà présent n'est jamais recréé ni modifié ;
un vrai diagnostic passé ensuite crée son propre parcours, qui devient le parcours en cours le plus récent.
"""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hacher_mot_de_passe
from app.models import (
    Abonnement,
    Apprenant,
    Formule,
    Langue,
    Niveau,
    Parcours,
    Role,
    StatutAbonnement,
    StatutDiagnostic,
    StatutUtilisateur,
    TestDiagnostic,
    Utilisateur,
)
from app.seed_ateliers import EMAIL_APPRENANT_DEMO
from app.services.parcours import associer_exercices, exercices_de_lecon

EMAIL_APPRENANT_ACTIF_DEMO = "apprenant.actif@digitheque.mg"
LECON_PASSIVE_DEMO = 12
LECON_ACTIVE_DEMO = 50

_CODE_LANGUE_DEMO = "en"
_CODE_NIVEAU_DEMO = "B2"
_ORDRE_CECRL = ("A1", "A2", "B1", "B2", "C1", "C2")


def _compte_actif(db: Session, mot_de_passe: str) -> Utilisateur | None:
    """L'apprenant de démonstration de la phase active, créé s'il n'existe pas encore."""
    utilisateur = db.scalar(select(Utilisateur).where(Utilisateur.email == EMAIL_APPRENANT_ACTIF_DEMO))
    if utilisateur is not None:
        return utilisateur
    langue = db.scalars(select(Langue).where(Langue.code == _CODE_LANGUE_DEMO)).first()
    if langue is None:
        return None
    utilisateur = Utilisateur(
        prenom="Miora",
        nom="RASABO",
        email=EMAIL_APPRENANT_ACTIF_DEMO,
        mot_de_passe=hacher_mot_de_passe(mot_de_passe),
        role=Role.APPRENANT,
        statut=StatutUtilisateur.ACTIF,
    )
    utilisateur.apprenant = Apprenant(date_naissance=date(2000, 5, 1), langues=[langue])
    formule = db.scalar(select(Formule).where(Formule.libelle == "Luxe"))
    if formule is not None:
        utilisateur.apprenant.abonnements.append(
            Abonnement(
                formule=formule,
                date_debut=date.today(),
                date_fin=date.today() + timedelta(days=365),
                statut=StatutAbonnement.ACTIF,
                quota_heures=formule.quota_heures,
                quota_ateliers=formule.quota_ateliers,
            )
        )
    db.add(utilisateur)
    db.flush()
    return utilisateur


def _diagnostic_termine_demo(db: Session, utilisateur: Utilisateur, langue: Langue, niveau: Niveau) -> TestDiagnostic:
    """Le diagnostic terminé (anglais, B2) de démonstration de l'apprenant, créé seulement s'il n'en a aucun."""
    diagnostic = db.scalar(
        select(TestDiagnostic)
        .where(
            TestDiagnostic.id_apprenant == utilisateur.id_user,
            TestDiagnostic.id_langue == langue.id_langue,
            TestDiagnostic.statut == StatutDiagnostic.TERMINE,
        )
        .order_by(TestDiagnostic.id_test.desc())
        .limit(1)
    )
    if diagnostic is None:
        diagnostic = TestDiagnostic(
            id_apprenant=utilisateur.id_user,
            id_langue=langue.id_langue,
            id_niveau=niveau.id_niveau,
            id_niveau_final=niveau.id_niveau,
            statut=StatutDiagnostic.TERMINE,
            date_fin=datetime.now(UTC),
        )
        db.add(diagnostic)
        db.flush()
    return diagnostic


def _parcours_demo(db: Session, utilisateur: Utilisateur, langue: Langue, niveau: Niveau, lecon_atteinte: int) -> bool:
    """Crée le parcours de démonstration de l'apprenant à sa leçon, s'il n'existe pas encore pour son diagnostic."""
    diagnostic = _diagnostic_termine_demo(db, utilisateur, langue, niveau)
    parcours = db.scalar(select(Parcours).where(Parcours.id_test == diagnostic.id_test))
    cree = False
    if parcours is None:
        rang_vise = min(_ORDRE_CECRL.index(_CODE_NIVEAU_DEMO) + 1, len(_ORDRE_CECRL) - 1)
        niveau_vise = db.scalar(select(Niveau).where(Niveau.code == _ORDRE_CECRL[rang_vise]))
        assert niveau_vise is not None  # référentiel CECRL chargé par le seed avant les comptes
        parcours = Parcours(
            test_diagnostic=diagnostic,
            langue=langue,
            niveau_vise=niveau_vise,
            lecon_atteinte=lecon_atteinte,
        )
        db.add(parcours)
        db.flush()
        cree = True
    associer_exercices(db, parcours, exercices_de_lecon(db, langue.id_langue, lecon_atteinte), lecon_atteinte)
    return cree


def charger_comptes_phase_demo(db: Session, mot_de_passe: str) -> int:
    """Crée les parcours de démonstration des phases passive (leçon 12) et active (leçon 50).

    Retourne le nombre de parcours créés (0 si le seed est relancé). Ne fait rien pour un compte absent :
    l'apprenant passif est celui de `app/seed.py`, chargé avant cet appel dans `app/seed.py:main`.
    """
    langue = db.scalar(select(Langue).where(Langue.code == _CODE_LANGUE_DEMO))
    niveau = db.scalar(select(Niveau).where(Niveau.code == _CODE_NIVEAU_DEMO))
    if langue is None or niveau is None:
        return 0

    comptes: list[tuple[Utilisateur, int]] = []
    passif = db.scalar(select(Utilisateur).where(Utilisateur.email == EMAIL_APPRENANT_DEMO))
    if passif is not None and passif.apprenant is not None:
        comptes.append((passif, LECON_PASSIVE_DEMO))
    actif = _compte_actif(db, mot_de_passe)
    if actif is not None:
        comptes.append((actif, LECON_ACTIVE_DEMO))

    crees = sum(_parcours_demo(db, utilisateur, langue, niveau, lecon) for utilisateur, lecon in comptes)
    db.commit()
    return crees
