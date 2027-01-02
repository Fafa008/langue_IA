import { ApiError, getErrorMessage } from "@/lib/api-client";
import { pluriel } from "@/lib/format";
import type { StatutAbonnement } from "@/types/abonnement";

/* Calculs et styles d'affichage des quotas d'un abonnement (US178) : restant jamais négatif, jauge bornée à 100 %. */

const NOMBRE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** Styles de statut alignés sur les messages (vert = actif, orange = attente, rouge = suspendu, neutre = expiré). */
export const CLASSES_STATUT_ABONNEMENT: Record<StatutAbonnement, string> = {
  ACTIF: "bg-success/10 text-success-dark",
  EN_ATTENTE: "bg-warning/10 text-warning-dark",
  SUSPENDU: "bg-error/10 text-error-dark",
  EXPIRE: "bg-background text-content-secondary",
};

/** Consommation réelle, ou null tant que le backend ne l'expose pas (aucune valeur inventée). */
export function consommationConnue(consomme: number | undefined): number | null {
  if (consomme === undefined || !Number.isFinite(consomme)) return null;
  return Math.max(0, consomme);
}

/** Restant = max(0, quota − consommé), ou null si la consommation est inconnue. */
export function quotaRestant(quota: number, consomme: number | undefined): number | null {
  const reel = consommationConnue(consomme);
  if (reel === null) return null;
  return Math.max(0, Math.max(0, quota) - reel);
}

/** Part consommée en pourcentage, bornée entre 0 et 100 ; null si la consommation est inconnue. */
export function pourcentageConsomme(quota: number, consomme: number | undefined): number | null {
  const reel = consommationConnue(consomme);
  if (reel === null) return null;
  const total = Math.max(0, quota);
  if (total === 0) return 0;
  return Math.min(100, Math.max(0, (reel / total) * 100));
}

export function estQuotaEpuise(quota: number, consomme: number | undefined): boolean {
  const total = Math.max(0, quota);
  return total > 0 && quotaRestant(total, consomme) === 0;
}

export function formaterHeures(valeur: number): string {
  return `${NOMBRE.format(valeur)} h`;
}

export function formaterAteliers(valeur: number): string {
  return pluriel(valeur, "atelier");
}

/** Codes métier des transitions d'abonnement côté administration (US179). */
const ERREURS_ABONNEMENT: Record<string, string> = {
  ABONNEMENT_INTROUVABLE: "Cet abonnement est introuvable.",
  PERIODE_ABONNEMENT_TERMINEE: "La période de cet abonnement est terminée : cette action n'est plus possible.",
  TRANSITION_ABONNEMENT_INVALIDE: "Cette action n'est pas autorisée depuis le statut actuel de l'abonnement.",
  ABONNEMENT_ACTIF_EXISTANT: "Un autre abonnement actif existe déjà pour cet apprenant.",
};

/** Message lisible d'une erreur de suspension / réactivation d'abonnement. */
export function messageErreurAbonnement(error: unknown): string {
  if (error instanceof ApiError && error.code && ERREURS_ABONNEMENT[error.code]) return ERREURS_ABONNEMENT[error.code];
  return getErrorMessage(error);
}
