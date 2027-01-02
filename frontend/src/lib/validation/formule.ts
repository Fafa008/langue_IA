import { LIBELLE_FORMULE_MAX } from "@/lib/formule";
import { normaliserEspaces } from "@/lib/saisie";
import type { FieldErrors } from "@/types/form";
import type { FormuleFormValues } from "@/types/formule";
import { compact } from "./auth";

/** Quota maximal accepté par une colonne entière (précaution de saisie, le backend revérifie). */
const ENTIER_MAX = 2_147_483_647;

function entier(valeur: string): number | null {
  const texte = valeur.trim();
  if (!/^\d+$/.test(texte)) return null;
  const nombre = Number(texte);
  return Number.isSafeInteger(nombre) ? nombre : null;
}

function validerMontant(valeur: string): string | undefined {
  const texte = valeur.trim().replace(",", ".");
  if (!texte) return "Le prix mensuel est requis.";
  if (texte.startsWith("-")) return "Le prix mensuel ne peut pas être négatif.";
  if (!/^\d+(?:\.\d{1,2})?$/.test(texte)) return "Saisissez un montant valide (2 décimales au plus).";
  const montant = Number(texte);
  if (!Number.isFinite(montant) || montant > 9_999_999_999.99) return "Le montant est trop élevé.";
  return undefined;
}

function validerEntier(valeur: string, libelle: string, minimum: number, accord: "requis" | "requise" = "requis"): string | undefined {
  if (!valeur.trim()) return `${libelle} est ${accord}.`;
  const nombre = entier(valeur);
  if (nombre === null || nombre < minimum || nombre > ENTIER_MAX) {
    return minimum >= 1
      ? `${libelle} doit être un nombre entier supérieur ou égal à ${minimum}.`
      : `${libelle} doit être un nombre entier supérieur ou égal à 0.`;
  }
  return undefined;
}

interface OptionsValidationFormule {
  /** Langues de la formule existante : vide signifie « toutes les langues » (aucune langue à cocher). */
  languesInitiales?: string[];
}

/** Contrôles avant envoi, alignés sur FormuleCreate / FormuleUpdate du backend (US180). */
export function validateFormuleForm(
  values: FormuleFormValues,
  { languesInitiales }: OptionsValidationFormule = {},
): FieldErrors<FormuleFormValues> {
  const libelle = normaliserEspaces(values.libelle);
  const toutesLangues = languesInitiales !== undefined && languesInitiales.length === 0 && values.langues.length === 0;

  return compact<FormuleFormValues>({
    libelle: !libelle
      ? "Le libellé est requis."
      : libelle.length > LIBELLE_FORMULE_MAX
        ? `Le libellé ne doit pas dépasser ${LIBELLE_FORMULE_MAX} caractères.`
        : undefined,
    prixMensuel: validerMontant(values.prixMensuel),
    dureeMois: validerEntier(values.dureeMois, "La durée", 1, "requise"),
    quotaHeures: validerEntier(values.quotaHeures, "Le quota d'heures IA", 0),
    quotaAteliers: validerEntier(values.quotaAteliers, "Le quota d'ateliers", 0),
    langues: values.langues.length === 0 && !toutesLangues ? "Choisissez au moins une langue." : undefined,
  });
}
