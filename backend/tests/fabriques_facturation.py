"""Fabriques et utilitaires des tests QA de facturation (paiement simulé US172)."""

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Abonnement, Formule, StatutAbonnement, Utilisateur
from app.services.formules import copier_instantane_formule
from tests.conftest import creer_utilisateur


def url_paiement(id_abonnement: int) -> str:
    return f"/api/v1/abonnements/{id_abonnement}/paiements/simules"


def formule_par_libelle(db: Session, libelle: str = "Luxe") -> Formule:
    formule = db.scalar(select(Formule).where(Formule.libelle == libelle))
    assert formule is not None
    return formule


def creer_formule(
    db: Session,
    *,
    libelle: str = "QA Formule",
    prix_mensuel: Decimal = Decimal("100000.00"),
    duree_mois: int = 3,
    quota_heures: int = 12,
    quota_ateliers: int = 3,
) -> Formule:
    formule = Formule(
        libelle=libelle,
        prix_mensuel=prix_mensuel,
        duree_mois=duree_mois,
        quota_heures=quota_heures,
        quota_ateliers=quota_ateliers,
    )
    db.add(formule)
    db.commit()
    db.refresh(formule)
    return formule


def ajouter_abonnement(
    db: Session,
    utilisateur: Utilisateur,
    formule: Formule,
    *,
    statut: StatutAbonnement = StatutAbonnement.EN_ATTENTE,
    debut: date | None = None,
) -> Abonnement:
    debut = debut or date.today()
    abonnement = Abonnement(
        id_apprenant=utilisateur.id_user,
        id_formule=formule.id_formule,
        date_debut=debut,
        date_fin=debut + timedelta(days=30 * formule.duree_mois),
        statut=statut,
        quota_heures=formule.quota_heures,
        quota_ateliers=formule.quota_ateliers,
    )
    copier_instantane_formule(abonnement, formule)
    db.add(abonnement)
    db.commit()
    db.refresh(abonnement)
    return abonnement


def creer_abonnement(
    db: Session,
    *,
    email: str = "rova@exemple.com",
    formule: Formule | None = None,
    libelle_formule: str = "Luxe",
    statut: StatutAbonnement = StatutAbonnement.EN_ATTENTE,
) -> tuple[Utilisateur, Abonnement, Formule]:
    utilisateur = creer_utilisateur(db, email=email)
    formule = formule or formule_par_libelle(db, libelle_formule)
    abonnement = ajouter_abonnement(db, utilisateur, formule, statut=statut)
    return utilisateur, abonnement, formule


def corps_paiement(
    formule: Formule,
    *,
    cle: str = "CLE-QA-1",
    mode: str = "MVola",
    scenario: str = "SUCCES",
) -> dict:
    return {
        "id_formule": formule.id_formule,
        "cle_idempotence": cle,
        "mode_paiement": mode,
        "scenario": scenario,
    }


def compter(db: Session, modele) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(modele))
