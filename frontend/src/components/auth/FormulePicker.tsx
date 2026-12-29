"use client";
import { CheckCircle2 } from "lucide-react";
import Alert from "@/components/ui/Alert";
import { useFormules } from "@/hooks/useFormules";
import { formatAriary, pluriel } from "@/lib/format";
import { libelleLangue } from "@/lib/languages";
import type { Formule } from "@/types/formule";

interface FormulePickerProps {
  value: number | null;
  onChange: (idFormule: number) => void;
  error?: string;
}

const libellesLangues = (formule: Formule) =>
  formule.langues.length === 0
    ? "toutes les langues"
    : formule.langues.map(libelleLangue).join(", ");

/** Choix de la formule dans des cartes comparables, chargées depuis l'API. */
export default function FormulePicker({ value, onChange, error }: FormulePickerProps) {
  const { data: formules = [], isPending, isError, refetch } = useFormules();

  return (
    <fieldset
      id="idFormule"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? "idFormule-error" : undefined}
      className="mt-4"
    >
      <legend className="mb-2 block font-medium text-content">Formule d&apos;abonnement</legend>

      {isPending ? (
        <p role="status" className="rounded-btn border border-border bg-surface px-4 py-3 text-content-secondary">
          Chargement des formules…
        </p>
      ) : isError ? (
        <Alert>
          Impossible de charger les formules.{" "}
          <button type="button" onClick={() => refetch()} className="underline">
            Réessayer
          </button>
        </Alert>
      ) : (
        <div className="grid gap-3">
          {formules.map((formule) => {
            const selectionnee = formule.idFormule === value;
            return (
              <label
                key={formule.idFormule}
                className={`relative block cursor-pointer rounded-card border p-4 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${
                  selectionnee
                    ? "border-primary bg-primary/5 ring-2 ring-primary"
                    : "border-border bg-surface hover:border-primary/50"
                }`}
              >
                <input
                  type="radio"
                  name="idFormule"
                  value={formule.idFormule}
                  checked={selectionnee}
                  onChange={() => onChange(formule.idFormule)}
                  className="sr-only"
                />
                <span className="flex items-start justify-between gap-3">
                  <span>
                    <span className="block font-semibold text-content">{formule.libelle}</span>
                    <span className="mt-0.5 block font-semibold text-primary">
                      {formatAriary(formule.prixMensuel)}
                      <span className="text-small font-normal text-content-secondary"> / mois</span>
                    </span>
                  </span>
                  {selectionnee && (
                    <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                  )}
                </span>
                <span className="mt-3 block text-small text-content-secondary">
                  {formule.dureeMois} mois · {formule.quotaHeures} h de cours · {pluriel(formule.quotaAteliers, "atelier")} ·{" "}
                  {libellesLangues(formule)}
                </span>
                <span className="mt-1 block text-small font-medium text-content">
                  Total sur la période : {formatAriary(formule.prixMensuel * formule.dureeMois)}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {error && (
        <p id="idFormule-error" className="msg-error mt-1.5">
          {error}
        </p>
      )}
    </fieldset>
  );
}
