"use client";

import { Loader2, SearchX, UsersRound } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import Alert from "@/components/ui/Alert";
import PaginationFooter from "@/components/ui/PaginationFooter";
import Toast from "@/components/ui/Toast";
import { useAdminAbonnements } from "@/hooks/useAdminAbonnements";
import { useAdminAbonnementsFiltres } from "@/hooks/useAdminFiltres";
import { useAnnuaireApprenants, nomApprenant } from "@/hooks/useAdminAnnuaire";
import { getErrorMessage } from "@/lib/api-client";
import { nombreDePages } from "@/lib/pagination";
import type { AbonnementAdmin } from "@/types/abonnement";
import AbonnementActionDialog from "./AbonnementActionDialog";
import AbonnementsFilters from "./AbonnementsFilters";
import AdminAbonnementsTable, { type ActionAbonnement } from "./AdminAbonnementsTable";
import AdminFormulesSection from "@/components/admin/formules/AdminFormulesSection";

type ActionEnCours = { type: ActionAbonnement; abonnement: AbonnementAdmin } | null;

/**
 * Page « Abonnements et formules » (US179/US180) : liste paginée des abonnements (statut effectif,
 * suspension/réactivation) et gestion des formules (cartes, création, modification, désactivation).
 */
export default function AdminAbonnementsView() {
  const params = useSearchParams();
  const [toast, setToast] = useState<string | null>(() => {
    const notification = params.get("notification");
    if (notification === "formule-creee") return "La nouvelle formule a été créée.";
    if (notification === "formule-modifiee") return "La formule a été mise à jour.";
    return null;
  });
  const fermerToast = useCallback(() => setToast(null), []);

  const { filtres, setFiltres } = useAdminAbonnementsFiltres();
  const liste = useAdminAbonnements(filtres);
  const annuaire = useAnnuaireApprenants();
  const data = liste.data;
  const totalPages = data ? nombreDePages(data.total, data.taille) : 1;

  const [action, setAction] = useState<ActionEnCours>(null);
  const fermerAction = useCallback(() => setAction(null), []);

  // Page demandée au-delà de la dernière (lien ancien, filtre…) : retour à la dernière page
  useEffect(() => {
    if (data && !liste.isPlaceholderData && filtres.page > totalPages) setFiltres({ page: totalPages });
  }, [data, liste.isPlaceholderData, filtres.page, totalPages, setFiltres]);

  const nomDe = useCallback(
    (abonnement: AbonnementAdmin) => nomApprenant(annuaire.data, abonnement.idApprenant),
    [annuaire.data],
  );

  function confirmer(message: string) {
    setAction(null);
    setToast(message);
  }

  const apprenantSelectionne = useMemo(() => {
    if (filtres.idApprenant === null) return null;
    const u = annuaire.data?.get(filtres.idApprenant);
    return u ? `${u.prenom} ${u.nom}` : `Apprenant #${filtres.idApprenant}`;
  }, [annuaire.data, filtres.idApprenant]);

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {toast && <Toast onClose={fermerToast}>{toast}</Toast>}

      <div>
        <div className="mb-8 flex items-start gap-4">
          <UsersRound size={36} className="mt-1 shrink-0 text-primary" aria-hidden />
          <div>
            <h1>Abonnements et formules</h1>
            <p className="mt-1 text-base text-content-secondary">
              Suivez les abonnements des apprenants, suspendez ou réactivez-les, et gérez les formules proposées.
            </p>
          </div>
        </div>

        <AbonnementsFilters filtres={filtres} onChange={setFiltres} />

        {apprenantSelectionne && (
          <p className="mt-3 text-small text-content-secondary">
            Filtre apprenant actif : <strong className="font-semibold text-content">{apprenantSelectionne}</strong>
          </p>
        )}

        <section aria-label="Liste des abonnements" aria-busy={liste.isFetching} className="card mt-6 p-0">
          {liste.isError ? (
            <div className="space-y-4 p-6">
              <Alert>{getErrorMessage(liste.error)}</Alert>
              <button type="button" onClick={() => void liste.refetch()} className="btn-secondary px-4 py-2">
                Réessayer
              </button>
            </div>
          ) : !data ? (
            <div className="flex justify-center py-20 text-content-secondary">
              <Loader2 className="animate-spin" aria-label="Chargement des abonnements" />
            </div>
          ) : data.items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center text-content-secondary">
              <SearchX size={36} className="text-primary" aria-hidden />
              <p className="mt-3 font-medium text-content">Aucun abonnement ne correspond à ces filtres.</p>
              <p className="mt-1">Modifiez la recherche d&apos;apprenant, le statut, la formule ou la période.</p>
            </div>
          ) : (
            <div className={`transition-opacity ${liste.isPlaceholderData ? "opacity-60" : ""}`}>
              <AdminAbonnementsTable
                abonnements={data.items}
                annuaire={annuaire.data}
                onAction={(type, abonnement) => setAction({ type, abonnement })}
              />
            </div>
          )}

          {data && data.total > 0 && (
            <PaginationFooter
              data={data}
              element="abonnement"
              onPage={(page) => setFiltres({ page })}
              onTaille={(taille) => setFiltres({ taille })}
            />
          )}
        </section>
      </div>

      <AdminFormulesSection onToast={setToast} />

      {action && (
        <AbonnementActionDialog
          abonnement={action.abonnement}
          action={action.type}
          nomApprenant={nomDe(action.abonnement)}
          onClose={fermerAction}
          onDone={confirmer}
        />
      )}
    </div>
  );
}

