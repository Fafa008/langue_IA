"use client";

import { BookOpen, Loader2, SearchX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Alert from "@/components/ui/Alert";
import PaginationFooter from "@/components/ui/PaginationFooter";
import { useAdminFormules } from "@/hooks/useAdminFormules";
import { useAdminFormulesFiltres } from "@/hooks/useAdminFiltres";
import { getErrorMessage } from "@/lib/api-client";
import { nombreDePages } from "@/lib/pagination";
import type { FormuleAdmin } from "@/types/formule";
import FormuleCarte, { type ActionFormule } from "./FormuleCarte";
import FormuleStatutDialog from "./FormuleStatutDialog";
import FormulesFilters from "./FormulesFilters";

type ActionEnCours = { type: ActionFormule; formule: FormuleAdmin } | null;

interface AdminFormulesSectionProps {
  /** Affiche la confirmation en haut de la page (toast partagé avec la section abonnements). */
  onToast: (message: string) => void;
}

/** Section « Formules disponibles » : liste paginée des formules et actions désactiver / réactiver. */
export default function AdminFormulesSection({ onToast }: AdminFormulesSectionProps) {
  const { filtres, setFiltres } = useAdminFormulesFiltres();
  const liste = useAdminFormules(filtres);
  const data = liste.data;
  const totalPages = data ? nombreDePages(data.total, data.taille) : 1;

  const [action, setAction] = useState<ActionEnCours>(null);
  const fermer = useCallback(() => setAction(null), []);

  // Page demandée au-delà de la dernière (filtre, lien ancien…) : retour à la dernière page
  useEffect(() => {
    if (data && !liste.isPlaceholderData && filtres.page > totalPages) setFiltres({ page: totalPages });
  }, [data, liste.isPlaceholderData, filtres.page, totalPages, setFiltres]);

  return (
    <section aria-labelledby="titre-formules-disponibles">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-4">
          <BookOpen size={32} className="mt-1 shrink-0 text-primary" aria-hidden />
          <div>
            <h2 id="titre-formules-disponibles" className="text-h2 text-primary">
              Formules disponibles
            </h2>
            <p className="mt-1 text-content-secondary">
              Créez, modifiez ou désactivez les formules d&apos;abonnement. Les abonnements existants conservent leurs
              quotas.
            </p>
          </div>
        </div>
      </div>

      <FormulesFilters filtres={filtres} onChange={setFiltres} />

      <div aria-busy={liste.isFetching} className="mt-6">
        {liste.isError ? (
          <div className="card space-y-4">
            <Alert>{getErrorMessage(liste.error)}</Alert>
            <button type="button" onClick={() => void liste.refetch()} className="btn-secondary px-4 py-2">
              Réessayer
            </button>
          </div>
        ) : !data ? (
          <div className="card flex justify-center py-16 text-content-secondary">
            <Loader2 className="animate-spin" aria-label="Chargement des formules" />
          </div>
        ) : data.items.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-16 text-center text-content-secondary">
            <SearchX size={36} className="text-primary" aria-hidden />
            <p className="mt-3 font-medium text-content">Aucune formule ne correspond à ces filtres.</p>
            <p className="mt-1">Modifiez la recherche ou le statut, ou créez une nouvelle formule.</p>
          </div>
        ) : (
          <div
            className={`grid gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-3 ${
              liste.isPlaceholderData ? "opacity-60" : ""
            }`}
          >
            {data.items.map((formule) => (
              <FormuleCarte
                key={formule.idFormule}
                formule={formule}
                onAction={(type, cible) => setAction({ type, formule: cible })}
              />
            ))}
          </div>
        )}

        {data && data.total > 0 && (
          <div className="card mt-4 p-0">
            <PaginationFooter
              data={data}
              element="formule"
              onPage={(page) => setFiltres({ page })}
              onTaille={(taille) => setFiltres({ taille })}
            />
          </div>
        )}
      </div>

      {action && (
        <FormuleStatutDialog
          formule={action.formule}
          action={action.type}
          onClose={fermer}
          onDone={(message) => {
            setAction(null);
            onToast(message);
          }}
        />
      )}
    </section>
  );
}
