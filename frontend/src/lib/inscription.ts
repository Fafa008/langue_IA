import { ApiError } from "@/lib/api-client";

/* Étapes de l'inscription (création, connexion automatique, lecture de l'abonnement) et erreurs lisibles US177. */

export type EtapeInscription = "creation" | "connexion" | "abonnement";

/** Porte l'étape où l'inscription a échoué pour afficher un message adapté sans renvoyer le détail technique. */
export class ErreurInscription extends Error {
  constructor(
    public readonly etape: EtapeInscription,
    public readonly erreurOrigine: unknown,
  ) {
    super("Échec de l'inscription");
    this.name = "ErreurInscription";
  }
}

function messageCreation(error: unknown): string {
  if (!(error instanceof ApiError)) return "L'inscription n'a pas abouti. Veuillez réessayer.";
  if (error.status === 0) {
    return error.delaiDepasse
      ? "Le serveur met trop de temps à répondre. Vérifiez votre connexion puis réessayez."
      : "Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.";
  }
  if (error.status === 409) return "Un compte existe déjà avec cette adresse e-mail.";
  if (error.status === 422) {
    const detail = error.detail ?? "";
    if (detail.includes("Formule inconnue")) {
      return "La formule choisie n'est plus disponible. Choisissez une autre formule.";
    }
    if (detail.includes("ne couvre pas")) {
      return "Cette formule ne couvre pas toutes les langues choisies. Modifiez votre formule ou vos langues.";
    }
    if (detail.includes("Langue inconnue")) {
      return "Une langue choisie n'est pas disponible. Vérifiez votre sélection.";
    }
    return "Les informations saisies sont invalides. Vérifiez le formulaire.";
  }
  if (error.status === 403) return "La création de ce compte n'est pas autorisée.";
  if (error.status >= 500) return "Le serveur rencontre un problème. Réessayez dans quelques instants.";
  return "L'inscription n'a pas abouti. Veuillez réessayer.";
}

/** Traduit les erreurs d'inscription (création, connexion automatique, abonnement en attente). */
export function messageErreurInscription(error: unknown): string {
  if (error instanceof ErreurInscription) {
    if (error.etape === "creation") return messageCreation(error.erreurOrigine);
    if (error.etape === "connexion") {
      return "Votre compte a été créé, mais la connexion automatique a échoué. Connectez-vous pour poursuivre votre paiement.";
    }
    return "Votre compte a été créé, mais votre abonnement n'a pas pu être chargé. Réessayez ou reconnectez-vous pour poursuivre.";
  }
  return messageCreation(error);
}
