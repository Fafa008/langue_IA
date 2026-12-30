"use client";

import { ArrowLeft, Loader2, Printer, ReceiptText } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import { useDetailFacture } from "@/hooks/useFacturation";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { formatDateCourte, formatDateHeure } from "@/lib/date";
import { MENTION_PAIEMENT_SIMULE, formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { FactureDetail } from "@/types/facturation";
import { StatutEcheanceBadge, StatutFactureBadge, StatutPaiementBadge } from "./StatutsFacturation";

/** Détail d'une facture (US178) : lignes, récapitulatif financier, paiements et échéances du contrat API. */
export default function FactureDetailView({ idFacture }: { idFacture: number }) {
  const requete = useDetailFacture(idFacture);

  function imprimer() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={ROUTES.apprenant.factures} className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">
          <ArrowLeft size={18} aria-hidden />
          Retour à mes factures
        </Link>
        {requete.data && (
          <button type="button" onClick={imprimer} className="btn-primary px-4 py-2">
            <Printer size={18} aria-hidden />
            Imprimer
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
        <DocumentFacture facture={requete.data} />
      ) : null}
    </div>
  );
}

function messageErreurFacture(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Cette facture est introuvable.";
  return getErrorMessage(error);
}

function DocumentFacture({ facture }: { facture: FactureDetail }) {
  const montant = (valeur: number) => formaterMontant(valeur, facture.devise);

  return (
    <article aria-labelledby="titre-facture" className="facture-imprimable card space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <ReceiptText size={18} aria-hidden />
            Document de facturation
          </p>
          <h1 id="titre-facture" className="mt-1 text-h2 text-primary">
            Facture {facture.numeroFacture}
          </h1>
          <p className="mt-1 text-small text-content-secondary">
            Émise le {formatDateCourte(facture.dateEmission)} · Échéance le {formatDateCourte(facture.dateEcheance)}
          </p>
        </div>
        <div className="text-right">
          <StatutFactureBadge statut={facture.statut} />
          <p className="mt-2 text-small text-content-secondary">Type : {facture.typeFacture}</p>
        </div>
      </header>

      <p role="note" className="rounded-btn border-2 border-warning bg-warning/10 px-4 py-3 text-center text-small font-bold uppercase tracking-wide text-warning-dark">
        {MENTION_PAIEMENT_SIMULE}
      </p>

      <section aria-labelledby="titre-lignes-facture">
        <h2 id="titre-lignes-facture" className="text-h3 text-primary">
          Lignes de la facture
        </h2>
        {facture.lignes.length === 0 ? (
          <p className="mt-3 text-content-secondary">Aucune ligne sur cette facture.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                    Désignation
                  </th>
                  <th scope="col" className="px-3 py-2 text-right text-small font-semibold uppercase tracking-wide text-content-secondary">
                    Quantité
                  </th>
                  <th scope="col" className="px-3 py-2 text-right text-small font-semibold uppercase tracking-wide text-content-secondary">
                    Prix unitaire
                  </th>
                  <th scope="col" className="px-3 py-2 text-right text-small font-semibold uppercase tracking-wide text-content-secondary">
                    Montant
                  </th>
                </tr>
              </thead>
              <tbody>
                {facture.lignes.map((ligne) => (
                  <tr key={ligne.idLigne} className="border-b border-border last:border-0">
                    <td className="px-3 py-2 text-content">{ligne.designation}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-content">{ligne.quantite}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-content">{montant(ligne.prixUnitaire)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-content">{montant(ligne.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="titre-recap-facture">
        <h2 id="titre-recap-facture" className="text-h3 text-primary">
          Récapitulatif financier
        </h2>
        <dl className="mt-3 ml-auto max-w-sm divide-y divide-border rounded-btn border border-border">
          <div className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="text-content-secondary">Remise</dt>
            <dd className="text-right font-medium text-content">{montant(facture.montantRemise)}</dd>
          </div>
          <div className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="text-content-secondary">Total</dt>
            <dd className="text-right font-semibold text-content">{montant(facture.montantTotal)}</dd>
          </div>
          <div className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="text-content-secondary">Montant payé</dt>
            <dd className="text-right font-medium text-content">{montant(facture.montantPaye)}</dd>
          </div>
          <div className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="font-semibold text-content">Reste à payer</dt>
            <dd className="text-right font-semibold text-content">{montant(resteAPayer(facture))}</dd>
          </div>
        </dl>
        <p className="mt-2 text-right text-small text-content-secondary">Devise : {facture.devise}</p>
      </section>

      {facture.paiements !== undefined && (
        <section aria-labelledby="titre-paiements-facture">
          <h2 id="titre-paiements-facture" className="text-h3 text-primary">
            Paiements
          </h2>
          {facture.paiements.length === 0 ? (
            <p className="mt-3 text-content-secondary">Aucun paiement enregistré.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Date
                    </th>
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Mode
                    </th>
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Référence
                    </th>
                    <th scope="col" className="px-3 py-2 text-right text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Montant
                    </th>
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Statut
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {facture.paiements.map((paiement) => (
                    <tr key={paiement.idPaiement} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap px-3 py-2 text-content">{formatDateHeure(paiement.datePaiement)}</td>
                      <td className="px-3 py-2 text-content">{paiement.modePaiement.libelle}</td>
                      <td className="px-3 py-2 text-content">
                        <span className="block">{paiement.reference}</span>
                        {paiement.estSimule && (
                          <span className="mt-0.5 inline-flex rounded-full bg-background px-2 py-0.5 text-small font-medium text-content-secondary ring-1 ring-inset ring-border">
                            Paiement simulé
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-content">
                        {montant(paiement.montant)}
                      </td>
                      <td className="px-3 py-2">
                        <StatutPaiementBadge statut={paiement.statut} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {facture.echeances !== undefined && (
        <section aria-labelledby="titre-echeances-facture">
          <h2 id="titre-echeances-facture" className="text-h3 text-primary">
            Échéances
          </h2>
          {facture.echeances.length === 0 ? (
            <p className="mt-3 text-content-secondary">Aucune échéance.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Date prévue
                    </th>
                    <th scope="col" className="px-3 py-2 text-right text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Montant dû
                    </th>
                    <th scope="col" className="px-3 py-2 text-small font-semibold uppercase tracking-wide text-content-secondary">
                      Statut
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {facture.echeances.map((echeance) => (
                    <tr key={echeance.idEcheance} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap px-3 py-2 text-content">{formatDateCourte(echeance.datePrevue)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-content">
                        {montant(echeance.montantDu)}
                      </td>
                      <td className="px-3 py-2">
                        <StatutEcheanceBadge statut={echeance.statut} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </article>
  );
}
