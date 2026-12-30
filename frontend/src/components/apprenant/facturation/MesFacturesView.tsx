"use client";

import { Loader2, ReceiptText } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import { useMesFactures } from "@/hooks/useFacturation";
import { getErrorMessage } from "@/lib/api-client";
import { formatDateCourte } from "@/lib/date";
import { formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { Facture } from "@/types/facturation";
import { StatutFactureBadge } from "./StatutsFacturation";

const COLONNES = ["Numéro", "Émise le", "Échéance", "Total", "Payé", "Reste à payer", "Statut", "Actions"];

/** Page « Mes factures » (US178) : historique des factures de l'apprenant connecté et accès au détail imprimable. */
export default function MesFacturesView() {
  const requete = useMesFactures();

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex items-center gap-2">
        <ReceiptText size={26} className="text-primary" aria-hidden />
        <h1 id="titre-mes-factures">Mes factures</h1>
      </div>

      {requete.isPending ? (
        <div className="card flex justify-center py-16 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement de vos factures" />
        </div>
      ) : requete.isError ? (
        <div className="card space-y-4">
          <Alert>{getErrorMessage(requete.error)}</Alert>
          <button type="button" onClick={() => void requete.refetch()} className="btn-secondary px-4 py-2">
            Réessayer
          </button>
        </div>
      ) : !requete.data || requete.data.length === 0 ? (
        <section aria-labelledby="titre-aucune-facture" className="card flex flex-col items-center px-6 py-16 text-center">
          <ReceiptText size={38} className="text-primary" aria-hidden />
          <h2 id="titre-aucune-facture" className="mt-3 text-h3 text-primary">
            Aucune facture
          </h2>
          <p className="mt-2 text-content-secondary">Vous n&apos;avez aucune facture pour le moment.</p>
          <Link href={ROUTES.apprenant.abonnement} className="mt-4 font-semibold text-primary hover:underline">
            Voir mon abonnement
          </Link>
        </section>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-left">
            <caption className="sr-only">Liste de vos factures</caption>
            <thead>
              <tr className="border-b border-border">
                {COLONNES.map((colonne) => (
                  <th
                    key={colonne}
                    scope="col"
                    className="whitespace-nowrap px-4 py-4 text-small font-semibold uppercase tracking-wide text-content-secondary"
                  >
                    {colonne}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {requete.data.map((facture) => (
                <LigneFacture key={facture.idFacture} facture={facture} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LigneFacture({ facture }: { facture: Facture }) {
  return (
    <tr className="border-b border-border last:border-0 hover:bg-background/60">
      <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">{facture.numeroFacture}</td>
      <td className="whitespace-nowrap px-4 py-3 text-content">{formatDateCourte(facture.dateEmission)}</td>
      <td className="whitespace-nowrap px-4 py-3 text-content">{formatDateCourte(facture.dateEcheance)}</td>
      <td className="whitespace-nowrap px-4 py-3 text-content">
        {formaterMontant(facture.montantTotal, facture.devise)}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-content">
        {formaterMontant(facture.montantPaye, facture.devise)}
      </td>
      <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">
        {formaterMontant(resteAPayer(facture), facture.devise)}
      </td>
      <td className="px-4 py-3">
        <StatutFactureBadge statut={facture.statut} />
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <Link
          href={ROUTES.apprenant.facture(facture.idFacture)}
          aria-label={`Voir la facture ${facture.numeroFacture}`}
          className="btn-secondary px-4 py-2"
        >
          Voir
        </Link>
      </td>
    </tr>
  );
}
