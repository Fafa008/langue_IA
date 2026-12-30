"""Tests de la routine d'expiration des abonnements (US174-BE)."""

from datetime import date, timedelta

from app.expiration_abonnements import expirer_abonnements
from app.models import Abonnement, Formule, StatutAbonnement


def _formule(db):
    formule = Formule(libelle="Simple", prix_mensuel=60000, duree_mois=1, quota_heures=6, quota_ateliers=1)
    db.add(formule)
    db.commit()
    return formule


def _abonnement(db, apprenant, formule, statut, date_fin, date_debut=None):
    if date_debut is None:
        date_debut = date_fin - timedelta(days=30)
    ab = Abonnement(
        id_apprenant=apprenant.id_user,
        formule=formule,
        date_debut=date_debut,
        date_fin=date_fin,
        statut=statut,
        quota_heures=formule.quota_heures,
        quota_ateliers=formule.quota_ateliers,
    )
    db.add(ab)
    db.commit()
    return ab


def test_expiration_actif_passe(db, creer_utilisateur):
    user = creer_utilisateur(db, role=__import__("app.models", fromlist=["Role"]).Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    ab = _abonnement(db, user.apprenant, formule, StatutAbonnement.ACTIF, date(2026, 1, 5))
    nb = expirer_abonnements(db, aujourd_hui=ref)
    db.refresh(ab)
    assert nb == 1
    assert ab.statut == StatutAbonnement.EXPIRE


def test_expiration_date_fin_aujourdhui_reste_actif(db, creer_utilisateur):
    from app.models import Role

    user = creer_utilisateur(db, role=Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    ab = _abonnement(db, user.apprenant, formule, StatutAbonnement.ACTIF, ref)
    nb = expirer_abonnements(db, aujourd_hui=ref)
    db.refresh(ab)
    assert nb == 0
    assert ab.statut == StatutAbonnement.ACTIF


def test_expiration_futur_reste_actif(db, creer_utilisateur):
    from app.models import Role

    user = creer_utilisateur(db, role=Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    ab = _abonnement(db, user.apprenant, formule, StatutAbonnement.ACTIF, date(2026, 2, 1))
    nb = expirer_abonnements(db, aujourd_hui=ref)
    db.refresh(ab)
    assert nb == 0
    assert ab.statut == StatutAbonnement.ACTIF


def test_expiration_statuts_non_actifs_inchanges(db, creer_utilisateur):
    from app.models import Role

    user = creer_utilisateur(db, role=Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    for st in (StatutAbonnement.EN_ATTENTE, StatutAbonnement.SUSPENDU, StatutAbonnement.EXPIRE):
        ab = _abonnement(db, user.apprenant, formule, st, date(2026, 1, 5))
        expirer_abonnements(db, aujourd_hui=ref)
        db.refresh(ab)
        assert ab.statut == st


def test_expiration_idempotence(db, creer_utilisateur):
    from app.models import Role

    user = creer_utilisateur(db, role=Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    _abonnement(db, user.apprenant, formule, StatutAbonnement.ACTIF, date(2026, 1, 5))
    assert expirer_abonnements(db, aujourd_hui=ref) == 1
    assert expirer_abonnements(db, aujourd_hui=ref) == 0


def test_expiration_dates_quotas_inchanges(db, creer_utilisateur):
    from app.models import Role

    user = creer_utilisateur(db, role=Role.APPRENANT)
    formule = _formule(db)
    ref = date(2026, 1, 10)
    ab = _abonnement(db, user.apprenant, formule, StatutAbonnement.ACTIF, date(2026, 1, 5))
    d0, f0, qh, qa = ab.date_debut, ab.date_fin, ab.quota_heures, ab.quota_ateliers
    expirer_abonnements(db, aujourd_hui=ref)
    db.refresh(ab)
    assert ab.date_debut == d0
    assert ab.date_fin == f0
    assert ab.quota_heures == qh
    assert ab.quota_ateliers == qa
