"""Paiement simulé d'un abonnement (US172).

La route est réservée aux apprenants authentifiés et à leur propre abonnement : un autre rôle reçoit
403, l'abonnement d'un tiers 404. Les erreurs métier sont rendues sous la forme
``{"detail": "<message lisible>", "code": "<CODE_STABLE>"}`` comme pour les ateliers.
"""

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import JSONResponse

from app.api.deps import DbSession, UtilisateurConnecte
from app.models import Role
from app.schemas.facturation import (
    AbonnementOut,
    FactureOut,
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
