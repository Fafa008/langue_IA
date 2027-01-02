"""Paiement simulé d'un abonnement (US172).

La route est réservée aux apprenants authentifiés et à leur propre abonnement : un autre rôle reçoit
403, l'abonnement d'un tiers 404. Les erreurs métier sont rendues sous la forme
``{"detail": "<message lisible>", "code": "<CODE_STABLE>"}`` comme pour les ateliers.
"""

from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import selectinload

from app.api.deps import DbSession, Pagination, UtilisateurConnecte
from app.models import Abonnement, Role, StatutAbonnement, Utilisateur
from app.models.facturation import Facture, Paiement, StatutFacture
from app.schemas.facturation import (
    AbonnementAdminOut,
    AbonnementDetailOut,
    AbonnementOut,
    FactureAdminOut,
    FactureDetailOut,
    FactureListOut,
    FactureOut,
    FormuleOut,
    LigneFactureOut,
    ModePaiementOut,
    PageAbonnementsAdmin,
    PageFacturesAdmin,
    PaiementOut,
    PaiementSimuleIn,
    PaiementSimuleOut,
    formule_abonnement_out,
)
from app.services import facturation as service
from app.services.facturation import CodeErreurFacturation as Code
from app.services.facturation import ErreurFacturation
from app.services.regles_ateliers import date_utc

router = APIRouter(prefix="/abonnements", tags=["facturation"])
router_admin = APIRouter(prefix="/admin", tags=["administration de la facturation"])

_403, _404, _409, _422 = (
    status.HTTP_403_FORBIDDEN,
    status.HTTP_404_NOT_FOUND,
    status.HTTP_409_CONFLICT,
    status.HTTP_422_UNPROCESSABLE_ENTITY,
)

_ERREURS_FACTURATION_HTTP: dict[Code, tuple[int, str]] = {
    Code.ABONNEMENT_INTROUVABLE: (_404, "Abonnement introuvable."),
    Code.FORMULE_INCOMPATIBLE: (_409, "La formule indiquée ne correspond pas à cette opération de paiement."),
    Code.ABONNEMENT_NON_PAYABLE: (_409, "Cet abonnement n'est pas en attente de paiement."),
    Code.MODE_PAIEMENT_INCONNU: (_422, "Mode de paiement inconnu ou inactif."),
    Code.PAIEMENT_SIMULE_INTERDIT: (_403, "Le paiement simulé est désactivé en production."),
    Code.CLE_IDEMPOTENCE_INVALIDE: (_422, "La clé d'idempotence est obligatoire."),
    Code.MONTANT_INVALIDE: (_422, "Le montant de la facture est invalide."),
    Code.NUMEROTATION_EPUISEE: (_409, "La numérotation annuelle des factures est épuisée."),
    Code.TRANSITION_ABONNEMENT_INVALIDE: (_409, "Cette transition d'abonnement est invalide."),
    Code.PERIODE_ABONNEMENT_TERMINEE: (_409, "La période de l'abonnement est terminée."),
    Code.ABONNEMENT_ACTIF_EXISTANT: (_409, "Un autre abonnement actif existe pour cet apprenant."),
}


def gerer_erreur_facturation(_request: Request, erreur: ErreurFacturation) -> JSONResponse:
    """Gestionnaire d'exception enregistré sur l'application (app/main.py)."""
    code_http, message = _ERREURS_FACTURATION_HTTP[erreur.code]
    return JSONResponse(status_code=code_http, content={"detail": message, "code": erreur.code.value})


@router.post("/{id_abonnement}/paiements/simules", response_model=PaiementSimuleOut)
def payer_abonnement_simule(
    id_abonnement: int,
    donnees: PaiementSimuleIn,
    db: DbSession,
    utilisateur: UtilisateurConnecte,
) -> PaiementSimuleOut:
    """Paie en simulation l'abonnement en attente de l'apprenant connecté.

    Le renvoi d'un échec simulé reste un 200 : la facture et le paiement ECHOUE sont enregistrés.
    Rejouer la même clé avec la même formule renvoie le résultat initial ; une autre formule donne 409.
    """
    if utilisateur.role != Role.APPRENANT:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants.")
    resultat = service.payer_abonnement_simule(
        db,
        id_apprenant=utilisateur.id_user,
        id_abonnement=id_abonnement,
        id_formule=donnees.id_formule,
        cle_idempotence=donnees.cle_idempotence,
        libelle_mode_paiement=donnees.mode_paiement,
        scenario=donnees.scenario,
    )
    return PaiementSimuleOut(
        facture=FactureOut.model_validate(resultat.facture),
        paiement=PaiementOut.model_validate(resultat.paiement),
        abonnement=AbonnementOut.model_validate(resultat.abonnement),
    )


_401 = status.HTTP_401_UNAUTHORIZED


def _verifier_role_apprenant(utilisateur: UtilisateurConnecte) -> None:
    if utilisateur.role != Role.APPRENANT:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants.")


def _extraire_id_apprenant(utilisateur: UtilisateurConnecte) -> int:
    return utilisateur.id_user


@router.get("/me", response_model=AbonnementDetailOut, tags=["lecture"])
def abonnement_me(
    db: DbSession,
    utilisateur: UtilisateurConnecte,
) -> AbonnementDetailOut:
    """Retourne l'abonnement courant de l'apprenant connecté, avec les compteurs d'heures et d'ateliers.

    L'abonnement est déterminé par l'id_apprenant extrait du jeton JWT.
    Si aucun abonnement n'existe, une réponse cohérente est retournée avec les quotas nuls.
    Les compteurs d'ateliers réutilisent la règle de quota des réservations (US175), sans la modifier ; les
    heures consommées sont celles enregistrées après les appels IA décomptés (US176).
    """
    _verifier_role_apprenant(utilisateur)
    id_apprenant = _extraire_id_apprenant(utilisateur)

    abonnement = db.scalar(
        select(Abonnement)
        .where(Abonnement.id_apprenant == id_apprenant)
        .order_by(Abonnement.date_debut.desc())
        .limit(1)
    )

    if abonnement is None:
        formule_vide = FormuleOut(
            id_formule=0,
            libelle="",
            prix_mensuel=0.0,
            duree_mois=0,
            quota_heures=0,
            quota_ateliers=0,
            langues=[],
        )
        return AbonnementDetailOut(
            id_abonnement=0,
            date_debut=date.today(),
            date_fin=date.today(),
            statut=StatutAbonnement.EN_ATTENTE,
            quota_heures=0,
            quota_ateliers=0,
            formule=formule_vide,
        )

    from app.models import Reservation
    from app.services.regles_ateliers import (
        abonnement_est_actif,
        quota_atelier_restant,
        reservation_consomme,
    )

    formule_out = formule_abonnement_out(abonnement)

    statut = abonnement.statut
    if statut == StatutAbonnement.ACTIF and not abonnement_est_actif(abonnement, date.today()):
        statut = StatutAbonnement.EXPIRE

    reservations = db.scalars(select(Reservation).where(Reservation.id_abonnement == abonnement.id_abonnement)).all()
    ateliers_consommes = sum(1 for reservation in reservations if reservation_consomme(reservation))
    ateliers_restants = quota_atelier_restant(abonnement, reservations)
    heures_consommees = abonnement.heures_consommees or Decimal("0")
    heures_restantes = max(Decimal("0"), Decimal(abonnement.quota_heures) - heures_consommees)

    return AbonnementDetailOut(
        id_abonnement=abonnement.id_abonnement,
        date_debut=abonnement.date_debut,
        date_fin=abonnement.date_fin,
        statut=statut,
        quota_heures=abonnement.quota_heures,
        quota_ateliers=abonnement.quota_ateliers,
        formule=formule_out,
        heures_consommees=float(heures_consommees),
        quota_heures_restant=float(heures_restantes),
        ateliers_consommes=ateliers_consommes,
        quota_atelier_restant=ateliers_restants,
    )


@router.get("/factures", response_model=list[FactureListOut], tags=["lecture"])
def factures_liste(
    db: DbSession,
    utilisateur: UtilisateurConnecte,
    statut: str | None = Query(None, description="Filtre facultatif par statut de la facture"),
) -> list[FactureListOut]:
    """Liste les factures de l'apprenant connecté, triées du plus récent au plus ancien.

    Un filtre facultatif par statut peut être appliqué. Seules les factures
    appartenant à l'apprenant connecté sont retournées.
    """
    _verifier_role_apprenant(utilisateur)
    id_apprenant = _extraire_id_apprenant(utilisateur)

    requete = (
        select(Facture)
        .where(Facture.id_apprenant == id_apprenant)
        .order_by(Facture.date_emission.desc(), Facture.id_facture.desc())
    )

    if statut is not None:
        from app.models.enums import StatutFacture

        try:
            statut_enum = StatutFacture(statut)
        except ValueError:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "Statut de facture invalide.",
            ) from None

        requete = requete.where(Facture.statut == statut_enum.value)

    factures_db = db.scalars(requete).all()

    return [
        FactureListOut(
            id_facture=f.id_facture,
            numero_facture=f.numero_facture,
            date_emission=f.date_emission,
            date_echeance=f.date_echeance,
            montant_total=float(f.montant_total) if f.montant_total is not None else 0.0,
            montant_paye=float(f.montant_paye) if f.montant_paye is not None else 0.0,
            statut=f.statut,
            type_facture=f.type_facture or "ABONNEMENT",
            devise=f.devise or "MGA",
        )
        for f in factures_db
    ]


@router.get("/factures/{id_facture}", response_model=FactureDetailOut, tags=["lecture"])
def facture_detail(
    id_facture: int,
    db: DbSession,
    utilisateur: UtilisateurConnecte,
) -> FactureDetailOut:
    """Retourne le détail d'une facture de l'apprenant connecté.

    La facture demandée doit appartenir à l'apprenant connecté. Si elle appartient
    à un autre apprenant ou n'existe pas, retourner 404.
    """
    _verifier_role_apprenant(utilisateur)
    id_apprenant = _extraire_id_apprenant(utilisateur)

    facture = db.scalar(select(Facture).where(Facture.id_facture == id_facture, Facture.id_apprenant == id_apprenant))

    if facture is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Facture introuvable.")

    return _construire_facture_detail(facture)


def _construire_facture_detail(facture: Facture) -> FactureDetailOut:
    lignes_out = [
        LigneFactureOut(
            id_ligne=ligne.id_ligne,
            id_formule=ligne.id_formule if ligne.id_formule is not None else None,
            designation=ligne.designation or "",
            quantite=ligne.quantite,
            prix_unitaire=float(ligne.prix_unitaire) if ligne.prix_unitaire is not None else 0.0,
            montant=float(ligne.montant) if ligne.montant is not None else 0.0,
        )
        for ligne in facture.lignes
    ]

    paiements_out = None
    if facture.paiements:
        from app.schemas.facturation import PaiementOut

        paiements_out = [
            PaiementOut(
                id_paiement=p.id_paiement,
                id_facture=p.id_facture,
                id_echeance=p.id_echeance if p.id_echeance is not None else None,
                mode_paiement=ModePaiementOut(
                    id_mode_paiement=p.id_mode_paiement,
                    libelle=p.mode_paiement.libelle if p.mode_paiement else "",
                ),
                date_paiement=p.date_paiement,
                montant=float(p.montant) if p.montant is not None else 0.0,
                reference=p.reference or "",
                statut=p.statut,
                est_simule=p.est_simule,
            )
            for p in facture.paiements
        ]

    echeances_out = None
    if facture.echeances:
        from app.schemas.facturation import EcheanceDetailOut

        echeances_out = [
            EcheanceDetailOut(
                id_echeance=e.id_echeance,
                date_prevue=e.date_prevue,
                montant_du=float(e.montant_du) if e.montant_du is not None else 0.0,
                statut=e.statut,
            )
            for e in facture.echeances
        ]

    return FactureDetailOut(
        id_facture=facture.id_facture,
        id_apprenant=facture.id_apprenant,
        id_abonnement=facture.id_abonnement,
        numero_facture=facture.numero_facture,
        date_emission=facture.date_emission,
        date_echeance=facture.date_echeance,
        montant_remise=float(facture.montant_remise) if facture.montant_remise is not None else 0.0,
        montant_total=float(facture.montant_total) if facture.montant_total is not None else 0.0,
        montant_paye=float(facture.montant_paye) if facture.montant_paye is not None else 0.0,
        statut=facture.statut,
        type_facture=facture.type_facture or "ABONNEMENT",
        devise=facture.devise or "MGA",
        lignes=lignes_out,
        paiements=paiements_out,
        echeances=echeances_out,
    )


# ----- Administration des abonnements et factures (US179) -----


def _administrateur(utilisateur: UtilisateurConnecte) -> Utilisateur:
    if utilisateur.role != Role.ADMINISTRATEUR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants.")
    return utilisateur


Administrateur = Annotated[Utilisateur, Depends(_administrateur)]


def _abonnement_admin_out(abonnement: Abonnement, jour: date) -> AbonnementAdminOut:
    return AbonnementAdminOut(
        id_abonnement=abonnement.id_abonnement,
        id_apprenant=abonnement.id_apprenant,
        id_formule=abonnement.id_formule,
        date_debut=abonnement.date_debut,
        date_fin=abonnement.date_fin,
        statut=service.statut_abonnement_effectif(abonnement, jour),
        quota_heures=abonnement.quota_heures,
        quota_ateliers=abonnement.quota_ateliers,
        heures_consommees=float(abonnement.heures_consommees or 0),
        formule=FormuleOut.model_validate(abonnement.formule),
    )


def _valider_periode(date_debut: date | None, date_fin: date | None) -> None:
    if date_debut is not None and date_fin is not None and date_debut > date_fin:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Période invalide : date_debut après date_fin.")


@router_admin.get("/abonnements", response_model=PageAbonnementsAdmin)
def lister_abonnements_admin(
    db: DbSession,
    _admin: Administrateur,
    pagination: Annotated[Pagination, Depends()],
    statut: StatutAbonnement | None = Query(None, description="Filtre sur le statut effectif de l'abonnement"),
    id_apprenant: int | None = Query(None, description="Filtre par apprenant"),
    id_formule: int | None = Query(None, description="Filtre par formule"),
    date_debut: date | None = Query(None, description="Début de la période (chevauchement inclusif)"),
    date_fin: date | None = Query(None, description="Fin de la période (chevauchement inclusif)"),
) -> PageAbonnementsAdmin:
    """Liste paginée et filtrée des abonnements, avec statut effectif calculé à la date UTC du jour."""
    _valider_periode(date_debut, date_fin)
    jour = date_utc(datetime.now(UTC))
    filtres = []
    if statut is not None:
        if statut == StatutAbonnement.ACTIF:
            filtres.append(and_(Abonnement.statut == StatutAbonnement.ACTIF, Abonnement.date_fin >= jour))
        elif statut == StatutAbonnement.EXPIRE:
            filtres.append(
                or_(
                    Abonnement.statut == StatutAbonnement.EXPIRE,
                    and_(Abonnement.statut == StatutAbonnement.ACTIF, Abonnement.date_fin < jour),
                )
            )
        else:
            filtres.append(Abonnement.statut == statut)
    if id_apprenant is not None:
        filtres.append(Abonnement.id_apprenant == id_apprenant)
    if id_formule is not None:
        filtres.append(Abonnement.id_formule == id_formule)
    if date_debut is not None:
        filtres.append(Abonnement.date_fin >= date_debut)
    if date_fin is not None:
        filtres.append(Abonnement.date_debut <= date_fin)

    total = db.scalar(select(func.count()).select_from(Abonnement).where(*filtres)) or 0
    abonnements = db.scalars(
        select(Abonnement)
        .where(*filtres)
        .order_by(Abonnement.date_debut.desc(), Abonnement.id_abonnement.desc())
        .offset(pagination.offset)
        .limit(pagination.page_size)
    ).all()
    return PageAbonnementsAdmin(
        items=[_abonnement_admin_out(abonnement, jour) for abonnement in abonnements],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router_admin.get("/factures", response_model=PageFacturesAdmin)
def lister_factures_admin(
    db: DbSession,
    _admin: Administrateur,
    pagination: Annotated[Pagination, Depends()],
    statut: StatutFacture | None = Query(None, description="Filtre par statut de facture"),
    date_debut: date | None = Query(None, description="Début de la période sur date_emission (incluse)"),
    date_fin: date | None = Query(None, description="Fin de la période sur date_emission (incluse)"),
) -> PageFacturesAdmin:
    """Liste paginée et filtrée de toutes les factures, ordonnée de la plus récente à la plus ancienne."""
    _valider_periode(date_debut, date_fin)
    filtres = []
    if statut is not None:
        filtres.append(Facture.statut == statut)
    if date_debut is not None:
        filtres.append(Facture.date_emission >= date_debut)
    if date_fin is not None:
        filtres.append(Facture.date_emission <= date_fin)

    total = db.scalar(select(func.count()).select_from(Facture).where(*filtres)) or 0
    factures = db.scalars(
        select(Facture)
        .where(*filtres)
        .order_by(Facture.date_emission.desc(), Facture.id_facture.desc())
        .offset(pagination.offset)
        .limit(pagination.page_size)
    ).all()
    return PageFacturesAdmin(
        items=[
            FactureAdminOut(
                id_facture=facture.id_facture,
                id_apprenant=facture.id_apprenant,
                id_abonnement=facture.id_abonnement,
                numero_facture=facture.numero_facture,
                date_emission=facture.date_emission,
                date_echeance=facture.date_echeance,
                montant_remise=float(facture.montant_remise) if facture.montant_remise is not None else 0.0,
                montant_total=float(facture.montant_total) if facture.montant_total is not None else 0.0,
                montant_paye=float(facture.montant_paye) if facture.montant_paye is not None else 0.0,
                statut=facture.statut,
                type_facture=facture.type_facture or "ABONNEMENT",
                devise=facture.devise or "MGA",
            )
            for facture in factures
        ],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router_admin.get("/factures/{id_facture}", response_model=FactureDetailOut)
def detail_facture_admin(
    id_facture: int,
    db: DbSession,
    _admin: Administrateur,
) -> FactureDetailOut:
    """Détail de toute facture pour l'administrateur ; 404 si l'identifiant est inconnu."""
    facture = db.scalar(
        select(Facture)
        .where(Facture.id_facture == id_facture)
        .options(
            selectinload(Facture.lignes),
            selectinload(Facture.paiements).joinedload(Paiement.mode_paiement),
            selectinload(Facture.echeances),
        )
    )
    if facture is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Facture introuvable.")
    return _construire_facture_detail(facture)


@router_admin.post("/abonnements/{id_abonnement}/suspendre", response_model=AbonnementAdminOut)
def suspendre_abonnement_admin(
    id_abonnement: int,
    db: DbSession,
    admin: Administrateur,
) -> AbonnementAdminOut:
    """Suspend un abonnement ACTIF effectif ; 409 avec code si la transition est refusée."""
    maintenant = datetime.now(UTC)
    abonnement = service.suspendre_abonnement(
        db,
        id_abonnement=id_abonnement,
        id_admin=admin.id_user,
        instant=maintenant,
    )
    return _abonnement_admin_out(abonnement, date_utc(maintenant))


@router_admin.post("/abonnements/{id_abonnement}/reactiver", response_model=AbonnementAdminOut)
def reactiver_abonnement_admin(
    id_abonnement: int,
    db: DbSession,
    admin: Administrateur,
) -> AbonnementAdminOut:
    """Réactive un abonnement SUSPENDU non expiré, sans autre actif ; 409 avec code sinon."""
    maintenant = datetime.now(UTC)
    abonnement = service.reactiver_abonnement(
        db,
        id_abonnement=id_abonnement,
        id_admin=admin.id_user,
        instant=maintenant,
    )
    return _abonnement_admin_out(abonnement, date_utc(maintenant))
