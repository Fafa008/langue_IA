"use client";

import { ArrowLeft, Download, Loader2, ReceiptText, UserRound } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import {
  StatutEcheanceBadge,
  StatutFactureBadge,
  StatutPaiementBadge,
} from "@/components/apprenant/facturation/StatutsFacturation";
import { useAdminFacture } from "@/hooks/useAdminFactures";
import { useAnnuaireApprenants, nomApprenant } from "@/hooks/useAdminAnnuaire";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { formatDateCourte, formatDateHeure } from "@/lib/date";
import { IDENTITE_CENTRE, formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { FactureDetail } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

/**
 * Détail d'une facture côté administration (US179) : informations sur l'apprenant, abonnement,
 * lignes, récapitulatif, paiements et échéances lorsqu'ils sont exposés par l'API.
 */
export default function AdminFactureDetailView({ idFacture }: { idFacture: number }) {
  const requete = useAdminFacture(idFacture);
  const annuaire = useAnnuaireApprenants();

  /** Sans endpoint PDF, le navigateur produit le fichier via sa boîte d'impression (« Enregistrer en PDF »). */
  function telecharger() {
    if (typeof window !== "undefined" && typeof window.print === "function") window.print();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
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
        <DocumentFactureAdmin facture={requete.data} apprenant={annuaire.data?.get(requete.data.idApprenant)} />
      ) : null}
    </div>
  );
}

function messageErreurFacture(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Cette facture est introuvable.";
  return getErrorMessage(error);
}

interface DocumentFactureAdminProps {
  facture: FactureDetail;
  apprenant: Utilisateur | undefined;
}

function DocumentFactureAdmin({ facture, apprenant }: DocumentFactureAdminProps) {
  const montant = (valeur: number) => formaterMontant(valeur, facture.devise);
  const nom = apprenant
    ? `${apprenant.prenom} ${apprenant.nom}`
    : nomApprenant(undefined, facture.idApprenant);

  return (
    <article aria-labelledby="titre-facture-admin" className="space-y-6">
      <header className="card flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-h4 font-semibold text-primary">{IDENTITE_CENTRE.nom}</p>
          <p className="mt-1 text-small text-content-secondary">{IDENTITE_CENTRE.adresse}</p>
          <p className="eyebrow mt-4 flex items-center gap-2">
            <ReceiptText size={18} aria-hidden />
            Document de facturation
          </p>
          <h1 id="titre-facture-admin" className="mt-1 text-h2 text-primary">
            Facture {facture.numeroFacture}
          </h1>
          <p className="mt-1 text-small text-content-secondary">
            Émise le {formatDateCourte(facture.dateEmission)} · Échéance le{" "}
            {formatDateCourte(facture.dateEcheance)}
          </p>
        </div>
        <div className="text-right">
          <StatutFactureBadge statut={facture.statut} />
          <p className="mt-2 text-small text-content-secondary">Type : {facture.typeFacture}</p>
          <p className="text-small text-content-secondary">Devise : {facture.devise}</p>
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="titre-apprenant-facture" className="card">
          <h2 id="titre-apprenant-facture" className="flex items-center gap-2 text-h3 text-primary">
            <UserRound size={20} aria-hidden />
            Apprenant
          </h2>
          <dl className="mt-4 space-y-2 text-small">
            <div>
              <dt className="text-content-secondary">Nom</dt>
              <dd className="font-semibold text-content">{nom}</dd>
            </div>
            <div>
              <dt className="text-content-secondary">E-mail</dt>
              <dd className="text-content">{apprenant?.email ?? "Non disponible"}</dd>
            </div>
            <div>
              <dt className="text-content-secondary">Identifiant</dt>
              <dd className="text-content">#{facture.idApprenant}</dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="titre-abonnement-facture" className="card">
          <h2 id="titre-abonnement-facture" className="text-h3 text-primary">
            Abonnement
          </h2>
          <p className="mt-4 text-content">Abonnement #{facture.idAbonnement}</p>
          <Link
            href={`${ROUTES.admin.abonnements}?id_apprenant=${facture.idApprenant}`}
            className="mt-2 inline-block font-semibold text-primary hover:underline"
          >
            Voir les abonnements de cet apprenant
          </Link>
        </section>
      </div>

      <section aria-labelledby="titre-lignes-facture-admin" className="card">
        <h2 id="titre-lignes-facture-admin" className="text-h3 text-primary">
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
                    <td className="whitespace-nowrap px-3 py-2 text-right text-content">
                      {montant(ligne.prixUnitaire)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-content">
                      {montant(ligne.montant)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="titre-recap-facture-admin" className="card">
        <h2 id="titre-recap-facture-admin" className="text-h3 text-primary">
          Récapitulatif financier
        </h2>
        <dl className="ml-auto mt-3 max-w-sm divide-y divide-border rounded-btn border border-border">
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
      </section>

      {facture.paiements !== undefined && (
        <section aria-labelledby="titre-paiements-facture-admin" className="card">
          <h2 id="titre-paiements-facture-admin" className="text-h3 text-primary">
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
                      <td className="whitespace-nowrap px-3 py-2 text-content">
                        {formatDateHeure(paiement.datePaiement)}
                      </td>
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
        <section aria-labelledby="titre-echeances-facture-admin" className="card">
          <h2 id="titre-echeances-facture-admin" className="text-h3 text-primary">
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
                      <td className="whitespace-nowrap px-3 py-2 text-content">
                        {formatDateCourte(echeance.datePrevue)}
                      </td>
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
