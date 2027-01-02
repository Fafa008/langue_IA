import { formatAriary } from "@/lib/format";
import type { Facture, StatutEcheance, StatutFacture, StatutPaiement } from "@/types/facturation";

/* Libellés, mentions et calculs d'affichage de la facturation (US178). */

/** Mention obligatoire des factures et documents de paiement simulé (D-FAC-8). */
export const MENTION_PAIEMENT_SIMULE =
  "PAIEMENT SIMULÉ — DOCUMENT DE DÉMONSTRATION, NE CONSTITUE PAS UNE PREUVE DE PAIEMENT RÉEL";

/** Identité affichée sur les documents de facturation (sans NIF ni STAT). */
export const IDENTITE_CENTRE = {
  nom: "Digithèque-Centre de langues",
  adresse: "Lot 0051/B – Ambatotsidikaina, Andrainjato-Nord, Fianarantsoa 301",
} as const;

export const STATUT_FACTURE_LABELS: Record<StatutFacture, string> = {
  EN_ATTENTE: "En attente",
  PARTIELLEMENT_PAYEE: "Partiellement payée",
  PAYEE: "Payée",
  ANNULEE: "Annulée",
};

export const STATUT_PAIEMENT_LABELS: Record<StatutPaiement, string> = {
  EN_ATTENTE: "En attente",
  VALIDE: "Validé",
  ECHOUE: "Échoué",
  REMBOURSE: "Remboursé",
};

export const STATUT_ECHEANCE_LABELS: Record<StatutEcheance, string> = {
  EN_ATTENTE: "En attente",
  PAYEE: "Payée",
  EN_RETARD: "En retard",
  ANNULEE: "Annulée",
};

const TONS_SUCCES = "bg-success/10 text-success-dark";
const TONS_ATTENTE = "bg-warning/10 text-warning-dark";
const TONS_ERREUR = "bg-error/10 text-error-dark";
const TONS_NEUTRE = "bg-background text-content-secondary";

export const CLASSES_STATUT_FACTURE: Record<StatutFacture, string> = {
  EN_ATTENTE: TONS_ATTENTE,
  PARTIELLEMENT_PAYEE: TONS_ATTENTE,
  PAYEE: TONS_SUCCES,
  ANNULEE: TONS_NEUTRE,
};

export const CLASSES_STATUT_PAIEMENT: Record<StatutPaiement, string> = {
  EN_ATTENTE: TONS_ATTENTE,
  VALIDE: TONS_SUCCES,
  ECHOUE: TONS_ERREUR,
  REMBOURSE: TONS_NEUTRE,
};

export const CLASSES_STATUT_ECHEANCE: Record<StatutEcheance, string> = {
  EN_ATTENTE: TONS_ATTENTE,
  PAYEE: TONS_SUCCES,
  EN_RETARD: TONS_ERREUR,
  ANNULEE: TONS_NEUTRE,
};

/** Reste à payer jamais négatif, même si le backend renvoie un montant payé supérieur au total. */
export function resteAPayer(facture: Pick<Facture, "montantTotal" | "montantPaye">): number {
  return Math.max(0, facture.montantTotal - facture.montantPaye);
}

/** Montant dans la devise de la facture (Ariary par défaut ; toute autre devise reste lisible). */
export function formaterMontant(montant: number, devise: string): string {
  if (devise === "MGA") return formatAriary(montant);
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(montant)} ${devise}`;
}
