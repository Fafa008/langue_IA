import { ApiError, getErrorMessage } from "@/lib/api-client";
import { normaliserEspaces } from "@/lib/saisie";
import type { FormuleAdmin, FormuleFormValues, FormuleModification, FormulePayload } from "@/types/formule";

/* Administration des formules d'abonnement (US180) : valeurs du formulaire, conversion vers l'API et erreurs métier. */

/** Longueur maximale du libellé (colonne formule.libelle, contrôle backend). */
export const LIBELLE_FORMULE_MAX = 100;

/** Valeurs initiales du formulaire de création. */
export const FORMULE_VIDE: FormuleFormValues = {
  libelle: "",
  prixMensuel: "",
  dureeMois: "",
  quotaHeures: "",
  quotaAteliers: "",
  langues: [],
};

/** Préremplit le formulaire à partir d'une formule existante (ou le vide pour une création). */
export function versValeursFormule(formule: FormuleAdmin | null): FormuleFormValues {
  if (!formule) return { ...FORMULE_VIDE, langues: [] };
  return {
    libelle: formule.libelle,
    prixMensuel: String(formule.prixMensuel),
    dureeMois: String(formule.dureeMois),
    quotaHeures: String(formule.quotaHeures),
    quotaAteliers: String(formule.quotaAteliers),
    langues: formule.langues.map((langue) => langue.code),
  };
}

/** Montant saisi (virgule ou point accepté) → nombre, ou null si la saisie n'est pas un montant valide. */
export function lireMontant(valeur: string): number | null {
  const texte = valeur.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(texte)) return null;
  const nombre = Number(texte);
  return Number.isFinite(nombre) ? nombre : null;
}

/** Convertit les valeurs valides du formulaire au format de l'API (langues par code). */
export function versPayloadFormule(values: FormuleFormValues): FormulePayload {
  return {
    libelle: normaliserEspaces(values.libelle),
    prixMensuel: lireMontant(values.prixMensuel) ?? 0,
    dureeMois: Number(values.dureeMois),
    quotaHeures: Number(values.quotaHeures),
    quotaAteliers: Number(values.quotaAteliers),
    langues: [...values.langues],
  };
}

const memeEnsemble = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false;
  const tries = [...b].sort();
  return [...a].sort().every((valeur, index) => valeur === tries[index]);
};

/**
 * Modification partielle : seuls les champs réellement modifiés sont envoyés au PATCH.
 * Une formule existante sans langue (`langues: []`) couvre toutes les langues : si on ne coche
 * aucune langue pour une telle formule, on omet `langues` (l'API refuse une liste vide).
 */
export function versModificationFormule(values: FormuleFormValues, formule: FormuleAdmin): FormuleModification {
  const saisie = versPayloadFormule(values);
  const modifications: FormuleModification = {};
  if (saisie.libelle !== normaliserEspaces(formule.libelle)) modifications.libelle = saisie.libelle;
  if (saisie.prixMensuel !== formule.prixMensuel) modifications.prixMensuel = saisie.prixMensuel;
  if (saisie.dureeMois !== formule.dureeMois) modifications.dureeMois = saisie.dureeMois;
  if (saisie.quotaHeures !== formule.quotaHeures) modifications.quotaHeures = saisie.quotaHeures;
  if (saisie.quotaAteliers !== formule.quotaAteliers) modifications.quotaAteliers = saisie.quotaAteliers;
  if (!memeEnsemble(saisie.langues, formule.langues.map((langue) => langue.code))) {
    modifications.langues = saisie.langues;
  }
  return modifications;
}

/** Codes métier renvoyés par l'administration des formules (backend US180). */
const ERREURS_FORMULE: Record<string, string> = {
  FORMULE_INTROUVABLE: "Cette formule est introuvable.",
  FORMULE_UTILISEE: "Cette formule est utilisée par un abonnement ou une facture : l'action est refusée.",
  FORMULE_INACTIVE: "Cette formule est désactivée.",
  LANGUE_INCONNUE: "Une des langues sélectionnées est inconnue.",
};

/** Message lisible d'une erreur de formule : code métier du backend d'abord, puis message HTTP générique. */
export function messageErreurFormule(error: unknown): string {
  if (error instanceof ApiError && error.code && ERREURS_FORMULE[error.code]) return ERREURS_FORMULE[error.code];
  return getErrorMessage(error);
}
