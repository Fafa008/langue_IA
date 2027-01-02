"use client";

import { Ban, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { formaterAteliers, formaterHeures } from "@/lib/abonnement";
import { formatAriary, pluriel } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { FormuleAdmin } from "@/types/formule";

export type ActionFormule = "desactiver" | "reactiver";

const CLASSES_ACTION =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-small font-medium text-content transition-colors";
const CLASSES_ACTIVE = "bg-success/10 text-success-dark";
const CLASSES_INACTIVE = "bg-background text-content-secondary";

interface FormuleCarteProps {
  formule: FormuleAdmin;
  onAction: (action: ActionFormule, formule: FormuleAdmin) => void;
}

/** Carte d'une formule : tarif, durée, quotas, langues couvertes, état et actions. */
export default function FormuleCarte({ formule, onAction }: FormuleCarteProps) {
  return (
    <article aria-labelledby={`formule-${formule.idFormule}-titre`} className="card flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <h3 id={`formule-${formule.idFormule}-titre`} className="text-h4 font-semibold text-content">
          {formule.libelle}
        </h3>
        <span
          className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-small font-semibold ${
            formule.estActif ? CLASSES_ACTIVE : CLASSES_INACTIVE
          }`}
        >
          {formule.estActif ? "Active" : "Inactive"}
        </span>
      </header>

      <div>
        <p className="text-h3 font-semibold text-primary">{formatAriary(formule.prixMensuel)}</p>
        <p className="text-small text-content-secondary">par mois</p>
      </div>

      <p className="text-small text-content">
        {pluriel(formule.dureeMois, "mois")} · {formaterHeures(formule.quotaHeures)} IA ·{" "}
        {formaterAteliers(formule.quotaAteliers)}
      </p>

      <div>
        <p className="text-small font-medium text-content-secondary">Langues couvertes</p>
        {formule.langues.length === 0 ? (
          <p className="mt-1 text-small text-content-secondary">Toutes les langues</p>
        ) : (
          <ul aria-label={`Langues couvertes par ${formule.libelle}`} className="mt-1.5 flex flex-wrap gap-1.5">
            {formule.langues.map((langue) => (
              <li
                key={langue.code}
                title={langue.code.toUpperCase()}
                className="rounded-full bg-primary/5 px-2.5 py-0.5 text-small font-medium text-primary ring-1 ring-inset ring-primary/15"
              >
                {langue.libelle}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <Link
          href={ROUTES.admin.formules.modifier(formule.idFormule)}
          aria-label={`Modifier la formule ${formule.libelle}`}
          className={`${CLASSES_ACTION} hover:border-primary/40 hover:text-primary`}
        >
          <Pencil size={16} aria-hidden />
          Modifier
        </Link>
        {formule.estActif ? (
          <button
            type="button"
            onClick={() => onAction("desactiver", formule)}
            aria-label={`Désactiver la formule ${formule.libelle}`}
            className={`${CLASSES_ACTION} hover:border-error/40 hover:text-error`}
          >
            <Ban size={16} aria-hidden />
            Désactiver
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onAction("reactiver", formule)}
            aria-label={`Réactiver la formule ${formule.libelle}`}
            className={`${CLASSES_ACTION} hover:border-primary/40 hover:text-primary`}
          >
            <RotateCcw size={16} aria-hidden />
            Réactiver
          </button>
        )}
      </div>
    </article>
  );
}
