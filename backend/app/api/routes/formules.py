"""Catalogue public des formules et administration des formules (US180)."""

from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import DbSession, Pagination, UtilisateurConnecte
from app.models import Abonnement, Formule, LigneFacture, Role, Utilisateur
from app.schemas.facturation import (
    FormuleAdminOut,
    FormuleCreate,
    FormuleOut,
    FormuleUpdate,
    PageFormulesAdmin,
)
from app.services.formules import CodeErreurFormule as Code
from app.services.formules import ErreurFormule, resoudre_langues
from app.services.recherche import contient

router = APIRouter(prefix="/formules", tags=["formules"])
router_admin = APIRouter(prefix="/admin/formules", tags=["administration des formules"])

_ERREURS_HTTP: dict[Code, tuple[int, str]] = {
    Code.FORMULE_INTROUVABLE: (status.HTTP_404_NOT_FOUND, "Formule introuvable."),
    Code.FORMULE_UTILISEE: (
        status.HTTP_409_CONFLICT,
        "Cette formule est utilisée par un abonnement ou une facture : suppression refusée.",
    ),
    Code.FORMULE_INACTIVE: (status.HTTP_422_UNPROCESSABLE_ENTITY, "Cette formule est désactivée."),
    Code.LANGUE_INCONNUE: (status.HTTP_422_UNPROCESSABLE_ENTITY, "Langue inconnue."),
}


def gerer_erreur_formule(_request: Request, erreur: ErreurFormule) -> JSONResponse:
    """Gestionnaire d'exception enregistré sur l'application (app/main.py)."""
    code_http, message = _ERREURS_HTTP[erreur.code]
    return JSONResponse(
        status_code=code_http,
        content={"detail": erreur.message or message, "code": erreur.code.value},
    )


def _administrateur(utilisateur: UtilisateurConnecte) -> Utilisateur:
    if utilisateur.role != Role.ADMINISTRATEUR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants.")
    return utilisateur


Administrateur = Annotated[Utilisateur, Depends(_administrateur)]


def _formule_ou_404(db: Session, id_formule: int, *, verrouiller: bool = False) -> Formule:
    requete = select(Formule).where(Formule.id_formule == id_formule)
    if verrouiller:
        requete = requete.with_for_update()
    formule = db.scalar(requete)
    if formule is None:
        raise ErreurFormule(Code.FORMULE_INTROUVABLE)
    return formule


def _references_langues(donnees: FormuleCreate | FormuleUpdate) -> list[int | str] | None:
    if donnees.langues is not None:
        return list(donnees.langues)
    if donnees.id_langues is not None:
        return list(donnees.id_langues)
    return None


@router.get("", response_model=list[FormuleOut])
def lister_formules(db: DbSession) -> Sequence[Formule]:
    """Catalogue public : seules les formules actives sont proposées, triées par prix mensuel."""
    return db.scalars(
        select(Formule).where(Formule.est_actif.is_(True)).order_by(Formule.prix_mensuel, Formule.id_formule)
    ).all()


@router_admin.get("", response_model=PageFormulesAdmin)
def lister_formules_admin(
    db: DbSession,
    _admin: Administrateur,
    pagination: Annotated[Pagination, Depends()],
    search: Annotated[str | None, Query(description="Libellé de la formule")] = None,
    est_actif: bool | None = None,
) -> PageFormulesAdmin:
    """Liste paginée des formules (actives et désactivées) pour l'administration."""
    filtres = []
    if search and search.strip():
        filtres.append(contient(search, Formule.libelle))
    if est_actif is not None:
        filtres.append(Formule.est_actif.is_(est_actif))
    total = db.scalar(select(func.count()).select_from(Formule).where(*filtres)) or 0
    formules = db.scalars(
        select(Formule)
        .where(*filtres)
        .order_by(Formule.prix_mensuel, Formule.id_formule)
        .offset(pagination.offset)
        .limit(pagination.page_size)
    ).all()
    return PageFormulesAdmin(
        items=[FormuleAdminOut.model_validate(formule) for formule in formules],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router_admin.get("/{id_formule}", response_model=FormuleAdminOut)
def consulter_formule_admin(id_formule: int, db: DbSession, _admin: Administrateur) -> FormuleAdminOut:
    return FormuleAdminOut.model_validate(_formule_ou_404(db, id_formule))


@router_admin.post("", response_model=FormuleAdminOut, status_code=status.HTTP_201_CREATED)
def creer_formule(
    donnees: FormuleCreate,
    db: DbSession,
    _admin: Administrateur,
) -> FormuleAdminOut:
    """Crée une formule active avec au moins une langue existante."""
    references = _references_langues(donnees)
    langues = resoudre_langues(db, references or [])
    formule = Formule(
        libelle=donnees.libelle,
        prix_mensuel=donnees.prix_mensuel,
        duree_mois=donnees.duree_mois,
        quota_heures=donnees.quota_heures,
        quota_ateliers=donnees.quota_ateliers,
        est_actif=True,
        langues=langues,
    )
    db.add(formule)
    db.commit()
    db.refresh(formule)
    return FormuleAdminOut.model_validate(formule)


@router_admin.patch("/{id_formule}", response_model=FormuleAdminOut)
def modifier_formule(
    id_formule: int,
    donnees: FormuleUpdate,
    db: DbSession,
    _admin: Administrateur,
) -> FormuleAdminOut:
    """Modification partielle ; les abonnements et factures existants gardent leurs instantanés."""
    formule = _formule_ou_404(db, id_formule, verrouiller=True)
    references = _references_langues(donnees)
    langues = resoudre_langues(db, references) if references is not None else None
    if donnees.libelle is not None:
        formule.libelle = donnees.libelle
    if donnees.prix_mensuel is not None:
        formule.prix_mensuel = donnees.prix_mensuel
    if donnees.duree_mois is not None:
        formule.duree_mois = donnees.duree_mois
    if donnees.quota_heures is not None:
        formule.quota_heures = donnees.quota_heures
    if donnees.quota_ateliers is not None:
        formule.quota_ateliers = donnees.quota_ateliers
    if donnees.est_actif is not None:
        formule.est_actif = donnees.est_actif
    if langues is not None:
        formule.langues = langues
    db.commit()
    db.refresh(formule)
    return FormuleAdminOut.model_validate(formule)


@router_admin.delete("/{id_formule}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_formule(id_formule: int, db: DbSession, _admin: Administrateur) -> Response:
    """Supprime physiquement une formule jamais utilisée par un abonnement ni une facture."""
    formule = _formule_ou_404(db, id_formule, verrouiller=True)
    utilisee_abonnement = db.scalar(select(exists().where(Abonnement.id_formule == id_formule)))
    utilisee_facture = db.scalar(select(exists().where(LigneFacture.id_formule == id_formule)))
    if utilisee_abonnement or utilisee_facture:
        raise ErreurFormule(Code.FORMULE_UTILISEE)
    db.delete(formule)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ErreurFormule(Code.FORMULE_UTILISEE) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router_admin.post("/{id_formule}/desactiver", response_model=FormuleAdminOut)
def desactiver_formule(id_formule: int, db: DbSession, _admin: Administrateur) -> FormuleAdminOut:
    """Désactive une formule : elle sort du catalogue et n'est plus acceptée à l'inscription."""
    formule = _formule_ou_404(db, id_formule, verrouiller=True)
    formule.est_actif = False
    db.commit()
    db.refresh(formule)
    return FormuleAdminOut.model_validate(formule)


@router_admin.post("/{id_formule}/reactiver", response_model=FormuleAdminOut)
def reactiver_formule(id_formule: int, db: DbSession, _admin: Administrateur) -> FormuleAdminOut:
    """Réactive une formule désactivée."""
    formule = _formule_ou_404(db, id_formule, verrouiller=True)
    formule.est_actif = True
    db.commit()
    db.refresh(formule)
    return FormuleAdminOut.model_validate(formule)
