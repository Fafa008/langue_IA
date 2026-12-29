import { ApiError } from "@/lib/api-client";
import type { ResultatPaiementSimule } from "@/types/facturation";

/* Règles d'affichage, clés d'idempotence et traduction des erreurs du paiement simulé (US177). */

/** Clé unique par tentative de paiement ; conservée tant que l'issue technique reste incertaine. */
export function creerCleIdempotence(): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return `paiement-${uuid}`;
}

/** Le backend renvoie 200 même pour un échec simulé : seul un paiement VALIDE active l'abonnement. */
export function estPaiementConfirme(resultat: ResultatPaiementSimule): boolean {
  return (
    resultat.paiement.statut === "VALIDE" &&
    resultat.facture.statut === "PAYEE" &&
    resultat.abonnement.statut === "ACTIF"
  );
}

/** Panne réseau, délai dépassé ou 5xx : l'issue est incertaine, la même clé doit être rejouée. */
export function estErreurTechniquePaiement(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

function messageErreurReseau(error: ApiError): string {
  if (error.delaiDepasse) {
    return "Le serveur met trop de temps à répondre. Vérifiez votre connexion puis réessayez.";
  }
  return "Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.";
}

/** Traduit les codes HTTP/métier (T9-03) en messages lisibles, sans détail technique. */
export function messageErreurPaiement(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Le paiement n'a pas abouti. Veuillez réessayer.";
  }
  if (error.status === 0) return messageErreurReseau(error);

  switch (error.code) {
    case "FORMULE_INCOMPATIBLE":
      return "La formule de votre abonnement ne correspond plus au paiement. Revenez à l'étape précédente pour vérifier votre formule.";
    case "ABONNEMENT_NON_PAYABLE":
      return "Cet abonnement a déjà été payé ou n'est plus en attente de paiement.";
    case "ABONNEMENT_INTROUVABLE":
      return "Votre abonnement est introuvable ou n'est plus valide. Reconnectez-vous ou contactez le support.";
    case "MODE_PAIEMENT_INCONNU":
      return "Ce mode de paiement n'est plus disponible. Choisissez un autre mode.";
    case "PAIEMENT_SIMULE_INTERDIT":
      return "Le paiement en ligne est indisponible pour le moment.";
    case "CLE_IDEMPOTENCE_INVALIDE":
      return "Le paiement n'a pas pu être initié. Veuillez réessayer.";
    case "MONTANT_INVALIDE":
      return "Le montant de votre abonnement est invalide. Contactez le support.";
    case "NUMEROTATION_EPUISEE":
      return "Le paiement ne peut pas être enregistré pour le moment. Réessayez plus tard.";
    default:
      break;
  }

  if (error.status === 401) return "Votre session a expiré. Reconnectez-vous pour finaliser votre paiement.";
  if (error.status === 403) return "Vous n'êtes pas autorisé à effectuer ce paiement.";
  if (error.status === 404) return "Votre abonnement est introuvable ou n'est plus valide. Reconnectez-vous ou contactez le support.";
  if (error.status === 409) {
    return "Une autre opération est en cours sur cet abonnement. Actualisez la page puis réessayez.";
  }
  if (error.status === 422) return "Les informations du paiement sont invalides. Vérifiez votre abonnement puis réessayez.";
  if (error.status >= 500) return "Le serveur rencontre un problème. Réessayez dans quelques instants.";
  return "Le paiement n'a pas abouti. Veuillez réessayer.";
}

/** Message d'échec confirmé renvoyé par le backend (paiement ECHOUE ou abonnement resté EN_ATTENTE). */
export const MESSAGE_PAIEMENT_REFUSE =
  "Votre paiement a été refusé. Votre abonnement reste en attente ; vous pouvez réessayer avec le même mode de paiement.";

export function messageErreurModesPaiement(error: unknown): string {
  if (!(error instanceof ApiError)) return "Impossible de charger les modes de paiement. Veuillez réessayer.";
  if (error.status === 0) return messageErreurReseau(error);
  if (error.status >= 500) return "Le serveur rencontre un problème. Réessayez dans quelques instants.";
  if (error.status === 401) return "Votre session a expiré. Reconnectez-vous pour poursuivre.";
  return "Les modes de paiement ne sont pas disponibles pour le moment. Veuillez réessayer.";
}
