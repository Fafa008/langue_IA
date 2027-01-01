"""US180 : concurrence PostgreSQL entre une nouvelle souscription et la modification/suppression d'une formule."""

import threading
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select

from app.api.routes.auth import register
from app.api.routes.formules import desactiver_formule, modifier_formule, supprimer_formule
from app.core.database import SessionLocal
from app.models import Abonnement, Formule, Langue, Role, Utilisateur
from app.schemas.facturation import FormuleUpdate
from app.schemas.utilisateurs import RegisterIn
from app.services.formules import CodeErreurFormule, ErreurFormule
from tests.conftest import creer_utilisateur

ANCIEN = (
    "Formule Concurrente",
    Decimal("100000.00"),
    2,
    10,
    2,
    ("en", "fr"),
)
NOUVEAU = (
    "Formule Concurrente Modifiée",
    Decimal("180000.00"),
    5,
    30,
    7,
    ("en",),
)


def _en_parallele(appels):
    """Exécute des appels dans des sessions PostgreSQL distinctes ; renvoie (statut, valeur) par appel."""
    depart = threading.Barrier(len(appels))
    resultats: list[tuple[str, object]] = [("erreur", None)] * len(appels)

    def travail(index: int, fonction, kwargs) -> None:
        try:
            with SessionLocal() as session:
                depart.wait(timeout=15)
                resultats[index] = ("ok", fonction(session, **kwargs))
        except BaseException as erreur:
            resultats[index] = ("erreur", erreur)

    fils = [
        threading.Thread(target=travail, args=(index, fonction, kwargs))
        for index, (fonction, kwargs) in enumerate(appels)
    ]
    for fil in fils:
        fil.start()
    for fil in fils:
        fil.join(timeout=60)
    assert all(not fil.is_alive() for fil in fils)
    return resultats


def _creer_formule(libelle: str, langues: list[str]) -> int:
    with SessionLocal() as session:
        objets = session.scalars(select(Langue).where(Langue.code.in_(langues))).all()
        formule = Formule(
            libelle=libelle,
            prix_mensuel=ANCIEN[1],
            duree_mois=ANCIEN[2],
            quota_heures=ANCIEN[3],
            quota_ateliers=ANCIEN[4],
            est_actif=True,
            langues=objets,
        )
        session.add(formule)
        session.commit()
        return formule.id_formule


def _inscrire(session, *, email: str, id_formule: int) -> dict:
    resultat = register(
        RegisterIn(
            prenom="Rova",
            nom="RAKOTO",
            email=email,
            mot_de_passe="Langue2026",
            date_naissance=date(2000, 5, 1),
            langues=["en"],
            id_formule=id_formule,
        ),
        session,
    )
    return {"id_user": resultat.id_user, "email": resultat.email}


def _modifier(session, *, id_formule: int, id_admin: int) -> dict:
    donnees = FormuleUpdate(
        libelle=NOUVEAU[0],
        prix_mensuel=NOUVEAU[1],
        duree_mois=NOUVEAU[2],
        quota_heures=NOUVEAU[3],
        quota_ateliers=NOUVEAU[4],
        langues=list(NOUVEAU[5]),
    )
    resultat = modifier_formule(id_formule, donnees, session, session.get(Utilisateur, id_admin))
    return {"libelle": resultat.libelle, "prix_mensuel": resultat.prix_mensuel}


def _supprimer(session, *, id_formule: int, id_admin: int) -> dict:
    reponse = supprimer_formule(id_formule, session, session.get(Utilisateur, id_admin))
    return {"status_code": reponse.status_code}


def _desactiver(session, *, id_formule: int, id_admin: int) -> dict:
    resultat = desactiver_formule(id_formule, session, session.get(Utilisateur, id_admin))
    return {"est_actif": resultat.est_actif}


def _etat_formule_abonnement(email: str) -> tuple | None:
    with SessionLocal() as session:
        utilisateur = session.scalar(select(Utilisateur).where(Utilisateur.email == email))
        if utilisateur is None:
            return None
        abonnement = session.scalar(select(Abonnement).where(Abonnement.id_apprenant == utilisateur.id_user))
        assert abonnement is not None
        return (
            abonnement.libelle_formule,
            abonnement.prix_mensuel_formule,
            abonnement.duree_mois_formule,
            abonnement.quota_heures,
            abonnement.quota_ateliers,
            tuple(sorted(langue.code for langue in abonnement.langues_formule)),
        )


def test_souscription_simultanee_a_une_modification_garde_un_instantane_coherent():
    for index in range(5):
        with SessionLocal() as session:
            admin = creer_utilisateur(session, Role.ADMINISTRATEUR, email=f"admin{index}@exemple.com", nom="RAKOTO")
            id_admin = admin.id_user

        id_formule = _creer_formule(ANCIEN[0], list(ANCIEN[5]))
        email = f"concurrent-modif-{index}@exemple.com"

        resultats = _en_parallele(
            [
                (_inscrire, {"email": email, "id_formule": id_formule}),
                (_modifier, {"id_formule": id_formule, "id_admin": id_admin}),
            ]
        )

        assert all(statut == "ok" for statut, _ in resultats), resultats
        etat_abonnement = _etat_formule_abonnement(email)
        assert etat_abonnement in (ANCIEN, NOUVEAU), etat_abonnement
        with SessionLocal() as session:
            formule = session.get(Formule, id_formule)
            assert formule is not None
            assert formule.libelle == NOUVEAU[0]
            assert formule.prix_mensuel == NOUVEAU[1]
            assert formule.duree_mois == NOUVEAU[2]
            assert (formule.quota_heures, formule.quota_ateliers) == (NOUVEAU[3], NOUVEAU[4])
            assert tuple(sorted(langue.code for langue in formule.langues)) == NOUVEAU[5]


def test_souscription_simultanee_a_une_desactivation_reste_coherente():
    for index in range(5):
        with SessionLocal() as session:
            admin = creer_utilisateur(
                session, Role.ADMINISTRATEUR, email=f"admin-desact{index}@exemple.com", nom="RAKOTO"
            )
            id_admin = admin.id_user

        id_formule = _creer_formule(f"Formule Désactivation {index}", ["en"])
        email = f"concurrent-desact-{index}@exemple.com"

        resultats = _en_parallele(
            [
                (_inscrire, {"email": email, "id_formule": id_formule}),
                (_desactiver, {"id_formule": id_formule, "id_admin": id_admin}),
            ]
        )
        (statut_inscription, valeur_inscription), (statut_desactivation, valeur_desactivation) = resultats

        assert statut_desactivation == "ok", resultats
        assert valeur_desactivation == {"est_actif": False}
        with SessionLocal() as session:
            formule = session.get(Formule, id_formule)
            utilisateur = session.scalar(select(Utilisateur).where(Utilisateur.email == email))
            abonnements = session.scalars(select(Abonnement).where(Abonnement.id_formule == id_formule)).all()
        assert formule is not None
        assert formule.est_actif is False
        if statut_inscription == "ok":
            assert valeur_inscription["email"] == email
            assert utilisateur is not None
            assert len(abonnements) == 1
        else:
            assert isinstance(valeur_inscription, ErreurFormule)
            assert valeur_inscription.code == CodeErreurFormule.FORMULE_INACTIVE
            assert utilisateur is None
            assert abonnements == []


def test_souscription_simultanee_a_une_suppression_reste_coherente():
    for index in range(5):
        with SessionLocal() as session:
            admin = creer_utilisateur(
                session, Role.ADMINISTRATEUR, email=f"admin-suppr{index}@exemple.com", nom="RAKOTO"
            )
            id_admin = admin.id_user

        id_formule = _creer_formule(f"Formule Concurrente {index}", ["en"])
        email = f"concurrent-suppr-{index}@exemple.com"

        resultats = _en_parallele(
            [
                (_inscrire, {"email": email, "id_formule": id_formule}),
                (_supprimer, {"id_formule": id_formule, "id_admin": id_admin}),
            ]
        )
        (statut_inscription, valeur_inscription), (statut_suppression, valeur_suppression) = resultats

        with SessionLocal() as session:
            formule = session.get(Formule, id_formule)
            utilisateur = session.scalar(select(Utilisateur).where(Utilisateur.email == email))
            abonnements = session.scalars(select(Abonnement).where(Abonnement.id_formule == id_formule)).all()

        if statut_inscription == "ok":
            assert valeur_inscription["email"] == email
            assert statut_suppression == "erreur"
            assert isinstance(valeur_suppression, ErreurFormule)
            assert valeur_suppression.code == CodeErreurFormule.FORMULE_UTILISEE
            assert formule is not None
            assert utilisateur is not None
            assert len(abonnements) == 1
        else:
            assert statut_suppression == "ok", resultats
            assert valeur_suppression == {"status_code": 204}
            assert isinstance(valeur_inscription, HTTPException)
            assert valeur_inscription.status_code == 422
            assert formule is None
            assert utilisateur is None
            assert abonnements == []
