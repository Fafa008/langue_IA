import { depuisSaisieCentre, versSaisieCentre } from "@/lib/atelier";
import type { Atelier } from "@/types/atelier";

/*
 * Calendrier des ateliers : calculs sur des jours « AAAA-MM-JJ » du centre (Antananarivo), sans heure. Les jours sont
 * additionnés en UTC : ni le fuseau du navigateur ni un changement d'heure ne peuvent décaler une séance.
 */

export type VueCalendrier = "semaine" | "mois";

export const VUES_CALENDRIER: readonly VueCalendrier[] = ["semaine", "mois"];

const UN_JOUR = 86_400_000;
const enDate = (jour: string) => new Date(`${jour}T00:00:00Z`);
const enJour = (date: Date) => date.toISOString().slice(0, 10);

/** Jour du centre où commence une séance (ou l'instant présent). */
export const jourDuCentre = (iso: string): string => versSaisieCentre(iso).slice(0, 10);

export const aujourdhui = (): string => jourDuCentre(new Date().toISOString());

/** Vrai pour une date réelle : « 2026-02-31 » est refusé. */
export function estJour(valeur: string | null): valeur is string {
  if (!valeur || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false;
  const date = enDate(valeur);
  return !Number.isNaN(date.getTime()) && enJour(date) === valeur;
}

/** Minuit au centre, au format ISO avec fuseau. */
export const debutDuJour = (jour: string): string => depuisSaisieCentre(`${jour}T00:00`);

export const ajouterJours = (jour: string, nombre: number): string => enJour(new Date(enDate(jour).getTime() + nombre * UN_JOUR));

/** Lundi de la semaine de ce jour. */
const lundi = (jour: string) => ajouterJours(jour, -((enDate(jour).getUTCDay() + 6) % 7));

const premierDuMois = (jour: string) => `${jour.slice(0, 7)}-01`;

function moisSuivant(jour: string, nombre: number): string {
  const date = enDate(premierDuMois(jour));
  date.setUTCMonth(date.getUTCMonth() + nombre);
  return enJour(date);
}

/** Jours affichés : les 7 jours de la semaine, ou les semaines entières qui couvrent le mois. */
export function joursAffiches(vue: VueCalendrier, jour: string): string[] {
  const debut = lundi(vue === "semaine" ? jour : premierDuMois(jour));
  const dernier = vue === "semaine" ? debut : lundi(ajouterJours(moisSuivant(jour, 1), -1));
  const jours: string[] = [];
  for (let j = debut; j < ajouterJours(dernier, 7); j = ajouterJours(j, 1)) jours.push(j);
  return jours;
}

/** Même période, avancée ou reculée d'une semaine ou d'un mois (1er du mois). */
export const decalerPeriode = (vue: VueCalendrier, jour: string, sens: 1 | -1): string =>
  vue === "semaine" ? ajouterJours(lundi(jour), 7 * sens) : moisSuivant(jour, sens);

/** Bornes calendaires exactes d'une semaine ou d'un mois, sans jours des périodes voisines. */
export function bornesPeriode(vue: VueCalendrier, jour: string): { premierJour: string; dernierJour: string } {
  const premierJour = vue === "semaine" ? lundi(jour) : premierDuMois(jour);
  const dernierJour = vue === "semaine" ? ajouterJours(premierJour, 6) : ajouterJours(moisSuivant(jour, 1), -1);
  return { premierJour, dernierJour };
}

/** La période contient le jour présent : il n'y a pas de séance à venir avant elle. */
export const estPeriodeCourante = (vue: VueCalendrier, jour: string, present: string): boolean =>
  vue === "semaine" ? lundi(jour) <= lundi(present) : premierDuMois(jour) <= premierDuMois(present);

const formateur = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" });
  return (jour: string) => format.format(enDate(jour));
};

/** « lun. 14 déc. » */
export const formatJourCourt = formateur({ weekday: "short", day: "numeric", month: "short" });
/** « lundi 14 décembre 2026 » */
export const formatJourLong = formateur({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const formatMois = formateur({ month: "long", year: "numeric" });
const formatJourMois = formateur({ day: "numeric", month: "short" });
const formatJourMoisAnnee = formateur({ day: "numeric", month: "short", year: "numeric" });

/** « décembre 2026 » ou « 14 déc. – 20 déc. 2026 ». */
export const libellePeriode = (vue: VueCalendrier, jour: string): string =>
  vue === "mois" ? formatMois(jour) : `${formatJourMois(lundi(jour))} – ${formatJourMoisAnnee(ajouterJours(lundi(jour), 6))}`;

/** Séances regroupées par jour du centre, dans l'ordre reçu (chronologique). */
export function ateliersParJour(ateliers: Atelier[]): Map<string, Atelier[]> {
  const parJour = new Map<string, Atelier[]>();
  for (const atelier of ateliers) {
    const jour = jourDuCentre(atelier.dateHeure);
    parJour.set(jour, [...(parJour.get(jour) ?? []), atelier]);
  }
  return parJour;
}
