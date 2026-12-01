import { ROUTES } from "@/lib/routes";
import type { Reservation, StatutReservation } from "@/types/atelier";

/*
 * Règles d'affichage des réservations de l'apprenant. Les décisions restent au backend : ici, seulement de quoi
 * classer les réservations, prévenir avant une annulation tardive et expliquer un refus.
 */

export const STATUT_RESERVATION_LABELS: Record<StatutReservation, string> = {
  CONFIRMEE: "Confirmée",
  ANNULEE: "Annulée",
  EN_ATTENTE: "En attente",
};

/** Délai au-delà duquel une annulation recrédite l'atelier sur l'abonnement (R11). */
export const DELAI_RESTITUTION_MS = 24 * 60 * 60 * 1000;

const debut = (r: Reservation) => Date.parse(r.atelier.dateHeure);

/** À venir : réservation confirmée d'un atelier qui n'a pas commencé (ce que renvoie a_venir=true). */
export const estAVenir = (r: Reservation, maintenant = Date.now()): boolean =>
  r.statut === "CONFIRMEE" && debut(r) > maintenant;

/** Historique : tout le reste (ateliers passés, réservations annulées), du plus récent au plus ancien. */
export const historique = (reservations: Reservation[], maintenant = Date.now()): Reservation[] =>
  reservations.filter((r) => !estAVenir(r, maintenant)).sort((a, b) => debut(b) - debut(a));

/** Seule une réservation confirmée d'un atelier qui n'a pas commencé peut être annulée (AT2). */
export const peutAnnuler = estAVenir;

/** Vrai si une annulation maintenant recréditerait l'atelier (au moins 24 h avant le début, 24 h pile comprises). */
export const quotaSeraRestitue = (dateHeure: string, maintenant = Date.now()): boolean =>
  Date.parse(dateHeure) - maintenant >= DELAI_RESTITUTION_MS;

/** Explication d'un refus de réservation, et le lien qui permet d'y remédier quand il existe. */
export interface RaisonNonReservable {
  message: string;
  action?: { libelle: string; href: string };
}

/** Mêmes messages que le backend (routes/ateliers.py), affichés avant même d'essayer de réserver. */
const RAISONS: Record<string, RaisonNonReservable> = {
  ATELIER_COMPLET: { message: "Cet atelier est complet." },
  DOUBLE_RESERVATION: { message: "Vous avez déjà réservé cet atelier." },
  CHEVAUCHEMENT_APPRENANT: { message: "Vous avez déjà un atelier réservé sur ce créneau." },
  ATELIER_NON_OUVERT: { message: "Cet atelier a été annulé." },
  ATELIER_PASSE: { message: "Cet atelier a déjà commencé ou est passé." },
  ABONNEMENT_INACTIF: { message: "Vous n'avez pas d'abonnement actif." },
  QUOTA_EPUISE: { message: "Vous avez utilisé tous les ateliers inclus dans votre abonnement." },
  LANGUE_NON_INCLUSE: { message: "La langue de cet atelier n'est pas incluse dans votre formule." },
  HORS_PERIODE_ABONNEMENT: { message: "Cet atelier a lieu après la fin de votre abonnement." },
  NIVEAU_INSUFFISANT: { message: "Votre niveau dans cette langue est inférieur au niveau requis." },
  NIVEAU_INCONNU: {
    message: "Passez le test de positionnement dans cette langue pour réserver.",
    action: { libelle: "Passer le test", href: ROUTES.apprenant.testDiagnostic.demarrage },
  },
};

/** Code inconnu (nouvelle règle du backend) : message générique plutôt qu'un code technique. */
export const raisonNonReservable = (code: string): RaisonNonReservable =>
  RAISONS[code] ?? { message: "Cet atelier ne peut pas être réservé pour le moment." };
