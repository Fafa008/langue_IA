"use client";

import { ArrowLeft, Download, Loader2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import FactureA4 from "@/components/admin/factures/FactureA4";
import Alert from "@/components/ui/Alert";
import { useDetailFacture, useMonAbonnement } from "@/hooks/useFacturation";
import { useProfil } from "@/hooks/useProfil";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { ROUTES } from "@/lib/routes";
import NavEspaceApprenant from "./NavEspaceApprenant";
import { StatutFactureBadge } from "./StatutsFacturation";

/**
 * Détail d'une facture côté apprenant (US178) : document A4 partagé avec l'administration
 * (même maquette PDF via FactureA4). Le bouton « Télécharger le PDF » ouvre la boîte
 * d'impression native (« Enregistrer en PDF »).
 */
export default function FactureDetailView({
  idFacture,
  telecharger = false,
}: {
  idFacture: number;
  /** Ouvre la boîte d'impression (« Enregistrer en PDF ») une fois la facture chargée. */
  telecharger?: boolean;
}) {
  const requete = useDetailFacture(idFacture);
  const profil = useProfil();
  const monAbonnement = useMonAbonnement();
  const impressionFaite = useRef(false);

  const abonnement =
    requete.data && monAbonnement.data?.idAbonnement === requete.data.idAbonnement
      ? monAbonnement.data
      : undefined;

  function imprimer() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  useEffect(() => {
    if (telecharger && requete.data && !impressionFaite.current) {
      impressionFaite.current = true;
      imprimer();
    }
  }, [telecharger, requete.data]);

  return (
    <div className="facture-a4-page mx-auto max-w-[1180px] space-y-5">
      <div className="no-print space-y-5">
        <NavEspaceApprenant actif="factures" />

        <div className="flex items-center gap-2">
          <ReceiptText size={26} className="text-primary" aria-hidden />
          <h1 id="titre-facture">
            {requete.data ? `Facture ${requete.data.numeroFacture}` : "Facture"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={ROUTES.apprenant.factures}
            className="inline-flex min-h-11 items-center gap-2 rounded-btn border border-border bg-surface px-4 py-2 font-semibold text-content hover:bg-background"
          >
            <ArrowLeft size={18} aria-hidden />
            Retour aux factures
          </Link>
          {requete.data && (
            <div className="flex flex-wrap items-center gap-3">
              <StatutFactureBadge statut={requete.data.statut} />
              <button type="button" onClick={imprimer} className="btn-primary px-4 py-2">
                <Download size={18} aria-hidden />
                Télécharger le PDF
              </button>
            </div>
          )}
        </div>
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
          <FactureA4 facture={requete.data} apprenant={profil.data} abonnement={abonnement} />
        </div>
      ) : null}
    </div>
  );
}

function messageErreurFacture(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Cette facture est introuvable.";
  return getErrorMessage(error);
}
