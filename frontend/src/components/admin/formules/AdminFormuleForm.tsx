"use client";

import { ArrowLeft, BookOpen, Loader2, Save } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import FieldGroup from "@/components/ui/FieldGroup";
import FormField from "@/components/ui/FormField";
import Input from "@/components/ui/Input";
import { useAdminFormule, useCreerFormule, useModifierFormule } from "@/hooks/useAdminFormules";
import { useForm } from "@/hooks/useForm";
import { useLanguesChoix } from "@/hooks/useLangues";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import {
  LIBELLE_FORMULE_MAX,
  messageErreurFormule,
  versModificationFormule,
  versPayloadFormule,
  versValeursFormule,
} from "@/lib/formule";
import { ROUTES } from "@/lib/routes";
import { validateFormuleForm } from "@/lib/validation/formule";
import type { FormuleAdmin, FormuleFormValues, LangueFormule } from "@/types/formule";

/**
 * Création ou modification d'une formule (US180). En modification, la formule est chargée depuis
 * GET /admin/formules/{id} puis le formulaire est prérempli ; les erreurs serveur sont affichées
 * sans perdre les valeurs saisies.
 */
export default function AdminFormuleForm({ idFormule }: { idFormule?: number }) {
  const estModification = idFormule !== undefined;
  const requete = useAdminFormule(estModification ? idFormule : null);

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href={ROUTES.admin.abonnements}
        className="inline-flex items-center gap-2 font-semibold text-primary hover:underline"
      >
        <ArrowLeft size={18} aria-hidden />
        Retour aux abonnements et formules
      </Link>

      <div className="mb-6 mt-4 flex items-start gap-4">
        <BookOpen size={36} className="mt-1 shrink-0 text-primary" aria-hidden />
        <div>
          <h1>{estModification ? "Modifier la formule" : "Nouvelle formule"}</h1>
          <p className="mt-1 text-base text-content-secondary">
            {estModification
              ? "Mettez à jour les caractéristiques de la formule. Les abonnements déjà souscrits conservent leurs quotas."
              : "Définissez le tarif, la durée, les quotas et les langues couvertes par la nouvelle formule."}
          </p>
        </div>
      </div>

      {!estModification ? (
        <FormulaireFormule formule={null} />
      ) : requete.isPending ? (
        <div className="card flex justify-center py-16 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement de la formule" />
        </div>
      ) : requete.isError ? (
        <div className="card space-y-4">
          <Alert>{messageErreurFormule(requete.error)}</Alert>
          <button type="button" onClick={() => void requete.refetch()} className="btn-secondary px-4 py-2">
            Réessayer
          </button>
        </div>
      ) : requete.data ? (
        <FormulaireFormule key={requete.data.idFormule} formule={requete.data} />
      ) : null}
    </div>
  );
}

interface FormulaireFormuleProps {
  /** null : création. */
  formule: FormuleAdmin | null;
}

function FormulaireFormule({ formule }: FormulaireFormuleProps) {
  const router = useRouter();
  const langues = useLanguesChoix();
  const creer = useCreerFormule();
  const modifier = useModifierFormule();
  const mutation = formule ? modifier : creer;

  const languesInitiales = useMemo(() => formule?.langues.map((langue) => langue.code) ?? [], [formule]);

  // Les langues de la formule restent visibles même si le référentiel ne les renvoie pas (donnée ancienne)
  const languesDisponibles = useMemo<LangueFormule[]>(() => {
    const base: LangueFormule[] = (langues.data ?? []).map((langue) => ({
      code: langue.code,
      libelle: langue.libelle,
    }));
    const connues = new Set(base.map((langue) => langue.code));
    for (const langue of formule?.langues ?? []) {
      if (!connues.has(langue.code)) {
        base.push({ code: langue.code, libelle: langue.libelle });
        connues.add(langue.code);
      }
    }
    return base.sort((a, b) => a.libelle.localeCompare(b.libelle, "fr"));
  }, [langues.data, formule]);

  const form = useForm({
    initialValues: versValeursFormule(formule),
    validate: (values) =>
      validateFormuleForm(values, formule ? { languesInitiales } : undefined),
    submitting: mutation.isPending,
    onSubmit: (values) => {
      if (formule) {
        const payload = versModificationFormule(values, formule);
        modifier.mutate(
          { idFormule: formule.idFormule, payload },
          { onSuccess: () => router.push(`${ROUTES.admin.abonnements}?notification=formule-modifiee`) },
        );
      } else {
        creer.mutate(versPayloadFormule(values), {
          onSuccess: () => router.push(`${ROUTES.admin.abonnements}?notification=formule-creee`),
        });
      }
    },
  });
  const { values, errors, handleSubmit } = form;

  /** Toute modification efface l'erreur renvoyée par le serveur, sans toucher aux valeurs saisies. */
  const setField: typeof form.setField = (name, value) => {
    if (mutation.isError) mutation.reset();
    form.setField(name, value);
  };

  const erreurApi = mutation.isError ? messageErreurFormule(mutation.error) : null;
  const erreurLanguesApi =
    mutation.isError && mutation.error instanceof ApiError && mutation.error.code === "LANGUE_INCONNUE"
      ? erreurApi ?? undefined
      : undefined;

  return (
    <form onSubmit={handleSubmit} noValidate className="card">
      {mutation.isError && <Alert className="mb-4">{erreurApi}</Alert>}

      <FormField id="formule-libelle" label="Libellé *" error={errors.libelle}>
        {(field) => (
          <Input
            {...field}
            maxLength={LIBELLE_FORMULE_MAX}
            placeholder="Ex. : Essentiel"
            value={values.libelle}
            onChange={(e) => setField("libelle", e.target.value)}
          />
        )}
      </FormField>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <FormField
          id="formule-prix"
          label="Prix mensuel (Ar) *"
          error={errors.prixMensuel}
          hint="Montant en ariary, supérieur ou égal à 0."
        >
          {({ invalid, ...field }) => (
            <Input
              {...field}
              invalid={invalid}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="Ex. : 140000"
              value={values.prixMensuel}
              onChange={(e) => setField("prixMensuel", e.target.value)}
            />
          )}
        </FormField>

        <FormField id="formule-duree" label="Durée (mois) *" error={errors.dureeMois}>
          {({ invalid, ...field }) => (
            <Input
              {...field}
              invalid={invalid}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              placeholder="Ex. : 3"
              value={values.dureeMois}
              onChange={(e) => setField("dureeMois", e.target.value)}
            />
          )}
        </FormField>

        <FormField id="formule-quota-heures" label="Quota d'heures IA *" error={errors.quotaHeures}>
          {({ invalid, ...field }) => (
            <Input
              {...field}
              invalid={invalid}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder="Ex. : 20"
              value={values.quotaHeures}
              onChange={(e) => setField("quotaHeures", e.target.value)}
            />
          )}
        </FormField>

        <FormField id="formule-quota-ateliers" label="Quota d'ateliers *" error={errors.quotaAteliers}>
          {({ invalid, ...field }) => (
            <Input
              {...field}
              invalid={invalid}
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder="Ex. : 4"
              value={values.quotaAteliers}
              onChange={(e) => setField("quotaAteliers", e.target.value)}
            />
          )}
        </FormField>
      </div>

      <FieldGroup
        id="formule-langues"
        legend="Langues incluses *"
        hint={
          formule && languesInitiales.length === 0 && values.langues.length === 0
            ? "Aucune langue cochée : la formule couvre toutes les langues."
            : "Cochez au moins une langue couverte par la formule."
        }
        error={errors.langues ?? erreurLanguesApi}
      >
        <div className={`rounded-btn border bg-surface ${errors.langues || erreurLanguesApi ? "border-error" : "border-border"}`}>
          {langues.isError ? (
            <div className="space-y-3 p-4">
              <Alert>{getErrorMessage(langues.error)}</Alert>
              <button type="button" onClick={() => void langues.refetch()} className="btn-secondary px-3 py-2">
                Réessayer le chargement des langues
              </button>
            </div>
          ) : !langues.data ? (
            <div className="flex justify-center py-6 text-content-secondary">
              <Loader2 className="animate-spin" aria-label="Chargement des langues" />
            </div>
          ) : languesDisponibles.length === 0 ? (
            <p className="p-4 text-content-secondary">
              Aucune langue n&apos;est encore disponible dans le référentiel.
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-border overflow-y-auto">
              {languesDisponibles.map((langue) => (
                <li key={langue.code}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-background/60">
                    <input
                      type="checkbox"
                      checked={values.langues.includes(langue.code)}
                      onChange={(e) =>
                        setField(
                          "langues",
                          e.target.checked
                            ? [...values.langues, langue.code]
                            : values.langues.filter((code) => code !== langue.code),
                        )
                      }
                      className="h-4 w-4 shrink-0 cursor-pointer rounded accent-primary"
                    />
                    <span className="text-content">{langue.libelle}</span>
                    <span aria-hidden className="ml-auto text-small font-medium uppercase text-content-secondary">
                      {langue.code.toUpperCase()}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </FieldGroup>

      <p className="mt-4 text-small text-content-secondary">
        Les heures consommées sont calculées automatiquement à partir des quotas de l&apos;abonnement. Les abonnements
        déjà souscrits gardent leurs quotas et leur formule.
      </p>

      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push(ROUTES.admin.abonnements)}
          disabled={mutation.isPending}
        >
          Annuler
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {!mutation.isPending && <Save size={18} aria-hidden />}
          {formule ? "Enregistrer les modifications" : "Créer la formule"}
        </Button>
      </div>
    </form>
  );
}
