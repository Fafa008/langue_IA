"""Paiement simulé d'un abonnement (US172).

La route est réservée aux apprenants authentifiés et à leur propre abonnement : un autre rôle reçoit
403, l'abonnement d'un tiers 404. Les erreurs métier sont rendues sous la forme
``{"detail": "<message lisible>", "code": "<CODE_STABLE>"}`` comme pour les ateliers.
"""

from datetime import date

from fastapi import APIRouter, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.api.deps import DbSession, UtilisateurConnecte
from app.models import Abonnement, Role, StatutAbonnement
from app.models.facturation import Facture
from app.schemas.facturation import (
    AbonnementOut,
    FactureDetailOut,
    FactureListOut,
    FactureOut,
    LigneFactureOut,
    ModePaiementOut,
    PaiementOut,
    PaiementSimuleIn,
    PaiementSimuleOut,
)
from app.services import facturation as service
from app.services.facturation import CodeErreurFacturation as Code
from app.services.facturation import ErreurFacturation

router = APIRouter(prefix="/abonnements", tags=["facturation"])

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


# ---- Endpoints de lecture US173 ----

_401 = status.HTTP_401_UNAUTHORIZED


def _verifier_role_apprenant(utilisateur: UtilisateurConnecte) -> None:
    """Lève 403 si l'utilisateur n'est pas apprenant."""
    if utilisateur.role != Role.APPRENANT:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Droits insuffisants.")


def _extraire_id_apprenant(utilisateur: UtilisateurConnecte) -> int:
    """Retourne l'id_user de l'apprenant connecté."""
    return utilisateur.id_user


# GET /abonnements/me — Abonnement courant de l'apprenant connecté
@router.get("/me", response_model=AbonnementOut, tags=["lecture"])
def abonnement_me(
    db: DbSession,
    utilisateur: UtilisateurConnecte,
) -> AbonnementOut:
    """Retourne l'abonnement courant de l'apprenant connecté.

    L'abonnement est déterminé par l'id_apprenant extrait du jeton JWT.
    Aucun abonnement est inventé : si aucun n'existe, une réponse cohérente est
    retournée avec les quotas nuls.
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
        # Aucun abonnement : retourner un schéma minimal avec quotas à zéro
        from app.schemas.facturation import FormuleOut

        formule_vide = FormuleOut(
            id_formule=0,
            libelle="",
            prix_mensuel=0.0,
            duree_mois=0,
            quota_heures=0,
            quota_ateliers=0,
            langues=[],
        )
        return AbonnementOut(
            id_abonnement=0,
            date_debut=date.today(),
            date_fin=date.today(),
            statut=StatutAbonnement.EN_ATTENTE,
            quota_heures=0,
            quota_ateliers=0,
            formule=formule_vide,
        )

    from app.schemas.facturation import FormuleOut

    formule_out = FormuleOut.model_validate(abonnement.formule)

    return AbonnementOut(
        id_abonnement=abonnement.id_abonnement,
        date_debut=abonnement.date_debut,
        date_fin=abonnement.date_fin,
        statut=abonnement.statut,
        quota_heures=abonnement.quota_heures,
        quota_ateliers=abonnement.quota_ateliers,
        formule=formule_out,
    )


# GET /factures — Liste des factures de l'apprenant connecté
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
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Statut de facture invalide.")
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


# GET /factures/{id_facture} — Détail d'une facture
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

    # On vérifie d'abord que la facture existe et appartient à l'apprenant
    facture = db.scalar(select(Facture).where(Facture.id_facture == id_facture, Facture.id_apprenant == id_apprenant))

    if facture is None:
        # Facture inexistante ou appartenant à un autre apprenant : 404
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Facture introuvable.")

    # Conversion des lignes

    lignes_out = [
        LigneFactureOut(
            id_ligne=l.id_ligne,
            id_formule=l.id_formule if l.id_formule is not None else None,
            designation=l.designation or "",
            quantite=l.quantite,
            prix_unitaire=float(l.prix_unitaire) if l.prix_unitaire is not None else 0.0,
            montant=float(l.montant) if l.montant is not None else 0.0,
        )
        for l in facture.lignes
    ]

    # Conversion des paiements (optionnels)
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

    # Conversion des échéances (optionnelles)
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

    # Conversion du modèle Facture complet
    from app.schemas.facturation import FactureOut

    facture_out = FactureOut.model_validate(facture)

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
