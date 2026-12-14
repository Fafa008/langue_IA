"""Comptes de démonstration des phases US155 : leçon 12 passive, leçon 50 active, feedback distinct.

Le seed (`SEED_DEMO=true`) donne à l'apprenant de démonstration un parcours à la leçon 12 et crée un second
apprenant (`apprenant.actif@digitheque.mg`) à la leçon 50. La phase se déduit de la dernière leçon atteinte :
la correction d'une rédaction reçoit le feedback de sa phase (US157-BE, service IA remplacé par un faux).
"""

import json

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import seed
from app.models import Parcours, ParcoursExercice, Utilisateur
from app.seed_phase_demo import EMAIL_APPRENANT_ACTIF_DEMO, charger_comptes_phase_demo
from app.services import correction_exercice
from tests.conftest import entete
from tests.fabriques_parcours import url_reponse
from tests.test_parcours_correction import ERREUR_BUY, ERREUR_GO, REPONSE, FauxServiceIA


@pytest.fixture
def faux_ia(monkeypatch: pytest.MonkeyPatch) -> FauxServiceIA:
    faux = FauxServiceIA()
    monkeypatch.setattr(correction_exercice, "corriger_reponse_libre", faux)
    return faux


def _seed_demo(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEED_DEMO", "true")
    seed.main()


def _utilisateur(db: Session, email: str) -> Utilisateur:
    utilisateur = db.scalar(select(Utilisateur).where(Utilisateur.email == email))
    assert utilisateur is not None
    return utilisateur


def _ligne_redaction(db: Session, email: str, lecon: int) -> tuple[Utilisateur, int, int]:
    """(apprenant, id_parcours, id_parcours_exercice) de la rédaction de démo de sa leçon atteinte."""
    utilisateur = _utilisateur(db, email)
    lignes = db.scalars(select(ParcoursExercice).where(ParcoursExercice.numero_lecon == lecon)).all()
    for ligne in lignes:
        parcours = db.get(Parcours, ligne.id_parcours)
        assert parcours is not None and parcours.test_diagnostic.id_apprenant == utilisateur.id_user
        if json.loads(ligne.exercice.contenu).get("format") == "redaction":
            return utilisateur, ligne.id_parcours, ligne.id_parcours_exercice
    raise AssertionError(f"aucune rédaction de démonstration en leçon {lecon} pour {email}")


def test_comptes_phase_idempotents(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    _seed_demo(monkeypatch)
    comptes = (
        db.scalar(select(func.count()).select_from(Utilisateur)),
        db.scalar(select(func.count()).select_from(Parcours)),
        db.scalar(select(func.count()).select_from(ParcoursExercice)),
    )

    _seed_demo(monkeypatch)

    assert comptes == (
        db.scalar(select(func.count()).select_from(Utilisateur)),
        db.scalar(select(func.count()).select_from(Parcours)),
        db.scalar(select(func.count()).select_from(ParcoursExercice)),
    )
    assert comptes[1:] == (2, 6)  # deux parcours de trois exercices
    assert charger_comptes_phase_demo(db, seed.MOT_DE_PASSE_DEMO) == 0


@pytest.mark.parametrize(
    ("email", "lecon", "phase"),
    [("apprenant@digitheque.mg", 12, "PASSIVE"), (EMAIL_APPRENANT_ACTIF_DEMO, 50, "ACTIVE")],
)
def test_les_deux_comptes_connexions_donnent_des_phases_distinctes(
    client, db: Session, monkeypatch, email, lecon, phase
) -> None:
    _seed_demo(monkeypatch)

    connexion = client.post("/api/v1/auth/login", json={"email": email, "mot_de_passe": seed.MOT_DE_PASSE_DEMO})
    assert connexion.status_code == 200, connexion.text
    entetes = {"Authorization": f"Bearer {connexion.json()['access_token']}"}

    en_cours = client.get("/api/v1/parcours/en-cours", headers=entetes)
    assert en_cours.status_code == 200, en_cours.text
    corps = en_cours.json()
    assert (corps["lecon_atteinte"], corps["phase"], corps["est_lecon_de_revision"]) == (lecon, phase, False)

    vue_lecon = client.get(f"/api/v1/parcours/{corps['id_parcours']}/lecons/{lecon}", headers=entetes)
    assert vue_lecon.status_code == 200, vue_lecon.text
    assert len(vue_lecon.json()["exercices"]) == 3


def test_feedback_passif_lecon_12_sans_version_corrigee(client, db: Session, monkeypatch, faux_ia) -> None:
    _seed_demo(monkeypatch)
    utilisateur, id_parcours, id_ligne = _ligne_redaction(db, "apprenant@digitheque.mg", 12)

    reponse = client.post(
        url_reponse(id_parcours, id_ligne),
        json={"format": "redaction", "reponse": REPONSE},
        headers=entete(utilisateur),
    )

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert (corps["phase"], corps["lecon_atteinte"], corps["reformulation"]) == ("PASSIVE", 12, None)
    assert corps["erreurs"] == [ERREUR_GO]
    assert faux_ia.requetes[0].contexte.lecon_atteinte == 12


def test_feedback_actif_lecon_50_avec_version_corrigee(client, db: Session, monkeypatch, faux_ia) -> None:
    _seed_demo(monkeypatch)
    utilisateur, id_parcours, id_ligne = _ligne_redaction(db, EMAIL_APPRENANT_ACTIF_DEMO, 50)
    corrige = "Yesterday I went to the market with my sister and we bought apples."
    faux_ia.champs = {"erreurs": [ERREUR_GO, ERREUR_BUY], "reformulation": corrige}

    reponse = client.post(
        url_reponse(id_parcours, id_ligne),
        json={"format": "redaction", "reponse": REPONSE},
        headers=entete(utilisateur),
    )

    assert reponse.status_code == 200, reponse.text
    corps = reponse.json()
    assert (corps["phase"], corps["lecon_atteinte"], corps["reformulation"]) == ("ACTIVE", 50, corrige)
    assert corps["erreurs"] == [ERREUR_GO, ERREUR_BUY]
    assert faux_ia.requetes[0].contexte.lecon_atteinte == 50
