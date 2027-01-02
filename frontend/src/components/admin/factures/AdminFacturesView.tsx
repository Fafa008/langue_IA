"use client";

import { Loader2, ReceiptText, SearchX } from "lucide-react";
import { useEffect } from "react";
import Alert from "@/components/ui/Alert";
import PaginationFooter from "@/components/ui/PaginationFooter";
import { useAdminFactures } from "@/hooks/useAdminFactures";
import { useAdminFacturesFiltres } from "@/hooks/useAdminFiltres";
import { useAnnuaireApprenants } from "@/hooks/useAdminAnnuaire";
import { getErrorMessage } from "@/lib/api-client";
import { nombreDePages } from "@/lib/pagination";
import AdminFacturesTable from "./AdminFacturesTable";
import FacturesFilters from "./FacturesFilters";

/** Page « Facturation et paiements » (US179) : liste paginée et filtrée des factures de tous les apprenants. */
export default function AdminFacturesView() {
  const { filtres, setFiltres } = useAdminFacturesFiltres();
  const liste = useAdminFactures(filtres);
  const annuaire = useAnnuaireApprenants();
  const data = liste.data;
  const totalPages = data ? nombreDePages(data.total, data.taille) : 1;

  // Page demandée au-delà de la dernière (lien ancien, filtre…) : retour à la dernière page
  useEffect(() => {
    if (data && !liste.isPlaceholderData && filtres.page > totalPages) setFiltres({ page: totalPages });
  }, [data, liste.isPlaceholderData, filtres.page, totalPages, setFiltres]);

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-8 flex items-start gap-4">
        <ReceiptText size={36} className="mt-1 shrink-0 text-primary" aria-hidden />
        <div>
          <h1>Facturation et paiements</h1>
          <p className="mt-1 text-base text-content-secondary">
            Consultez les factures de tous les apprenants, suivez les montants payés et le reste dû.
          </p>
        </div>
      </div>

      <FacturesFilters filtres={filtres} onChange={setFiltres} />

      <section aria-label="Liste des factures" aria-busy={liste.isFetching} className="card mt-6 p-0">
        {liste.isError ? (
          <div className="space-y-4 p-6">
            <Alert>{getErrorMessage(liste.error)}</Alert>
            <button type="button" onClick={() => void liste.refetch()} className="btn-secondary px-4 py-2">
              Réessayer
            </button>
          </div>
        ) : !data ? (
          <div className="flex justify-center py-20 text-content-secondary">
            <Loader2 className="animate-spin" aria-label="Chargement des factures" />
          </div>
        ) : data.items.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center text-content-secondary">
            <SearchX size={36} className="text-primary" aria-hidden />
            <p className="mt-3 font-medium text-content">Aucune facture ne correspond à ces filtres.</p>
            <p className="mt-1">Modifiez le statut ou la période d&apos;émission.</p>
          </div>
        ) : (
          <div className={`transition-opacity ${liste.isPlaceholderData ? "opacity-60" : ""}`}>
            <AdminFacturesTable factures={data.items} annuaire={annuaire.data} />
          </div>
        )}

        {data && data.total > 0 && (
          <PaginationFooter
            data={data}
            element="facture"
            onPage={(page) => setFiltres({ page })}
            onTaille={(taille) => setFiltres({ taille })}
          />
        )}
      </section>
    </div>
  );
}
