"use client";

import { ArrowLeft, Download, Loader2 } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import FactureA4 from "@/components/admin/factures/FactureA4";
import { useAdminAbonnementsApprenant } from "@/hooks/useAdminAbonnements";
import { useAdminFacture } from "@/hooks/useAdminFactures";
import { useAnnuaireApprenants } from "@/hooks/useAdminAnnuaire";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";

/**
 * Détail d'une facture côté administration (US179/US180) : document A4 conforme à la maquette PDF.
 * Le bouton « Télécharger » ouvre la boîte d'impression native (« Enregistrer en PDF »).
 */
export default function AdminFactureDetailView({ idFacture }: { idFacture: number }) {
  const requete = useAdminFacture(idFacture);
  const annuaire = useAnnuaireApprenants();
  const abonnements = useAdminAbonnementsApprenant(requete.data?.idApprenant ?? null);
  const abonnement = requete.data
    ? abonnements.data?.items.find((item) => item.idAbonnement === requete.data?.idAbonnement)
    : undefined;

  /** Sans endpoint PDF, le navigateur produit le fichier via sa boîte d'impression (« Enregistrer en PDF »). */
  function telecharger() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  return (
    <div className="facture-a4-page mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href={ROUTES.admin.factures}
          className="inline-flex items-center gap-2 font-semibold text-primary hover:underline"
        >
          <ArrowLeft size={18} aria-hidden />
          Retour aux factures
        </Link>
        {requete.data && (
          <button type="button" onClick={telecharger} className="btn-primary px-4 py-2">
            <Download size={18} aria-hidden />
            Télécharger
          </button>
        )}
      </div>

      {requete.isPending ? (
        <div className="card flex justify-center py-16 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement de la facture" />
        </div>
      ) : requete.isError ? (
        <div className="card space-y-4">
          <Alert>{messageErreurFacture(requete.error)}</Alert>
          <button type="button" onClick={() => void requete.refetch()} className="btn-secondary px-4 py-2">
            Réessayer
          </button>
        </div>
      ) : requete.data ? (
        <div className="facture-a4-cadre">
          <FactureA4
            facture={requete.data}
            apprenant={annuaire.data?.get(requete.data.idApprenant)}
            abonnement={abonnement}
          />
        </div>
      ) : null}
    </div>
  );
}

function messageErreurFacture(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Cette facture est introuvable.";
  return getErrorMessage(error);
}
