"use client";

import { ArrowLeft, Download, Loader2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import Alert from "@/components/ui/Alert";
import { useDetailFacture } from "@/hooks/useFacturation";
import { useProfil } from "@/hooks/useProfil";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { formatDateCourte } from "@/lib/date";
import { MENTION_PAIEMENT_SIMULE, formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { FactureDetail, Paiement } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";
import NavEspaceApprenant from "./NavEspaceApprenant";
import { StatutEcheanceBadge, StatutFactureBadge, StatutPaiementBadge } from "./StatutsFacturation";

/** Détail d'une facture (US178) : lignes, récapitulatif, échéancier et paiements. */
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
  const impressionFaite = useRef(false);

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
    <div className="mx-auto max-w-[1180px] space-y-5">
      <NavEspaceApprenant actif="factures" />

      <div className="flex items-center gap-2">
        <ReceiptText size={26} className="text-primary" aria-hidden />
        <h1 id="titre-facture">
          {requete.data ? `Facture ${requete.data.numeroFacture}` : "Facture"}
        </h1>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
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
        <>
          <DocumentFacture facture={requete.data} apprenant={profil.data} />
          <EcheancierEtPaiements facture={requete.data} />
        </>
      ) : null}
    </div>
  );
}

function messageErreurFacture(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Cette facture est introuvable.";
  return getErrorMessage(error);
}

function DocumentFacture({
  facture,
  apprenant,
}: {
  facture: FactureDetail;
  apprenant: Utilisateur | undefined;
}) {
  const montant = (valeur: number) => formaterMontant(valeur, facture.devise);
  const nom = apprenant ? `${apprenant.prenom} ${apprenant.nom}` : `Apprenant #${facture.idApprenant}`;

  return (
    <article aria-labelledby="titre-facture" className="facture-imprimable card space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="font-bold text-content">{nom}</p>
          <p className="text-small text-content-secondary">Abonnement #{facture.idAbonnement}</p>
        </div>
        <div className="text-small text-content-secondary sm:text-right">
          <p>Émise le {formatDateCourte(facture.dateEmission)}</p>
          <p>Dernière échéance le {formatDateCourte(facture.dateEcheance)}</p>
        </div>
      </div>

      <p
        role="note"
        className="rounded-btn border-2 border-warning bg-warning/10 px-4 py-3 text-center text-small font-bold uppercase tracking-wide text-warning-dark"
      >
        {MENTION_PAIEMENT_SIMULE}
      </p>

      <section aria-labelledby="titre-lignes-facture">
        <h2 id="titre-lignes-facture" className="sr-only">
          Lignes de la facture
        </h2>
        <div className="overflow-x-auto rounded-card border border-border">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-background/60">
                <th scope="col" className="px-3 py-3 text-small font-semibold text-content-secondary">
                  Désignation
                </th>
                <th scope="col" className="px-3 py-3 text-small font-semibold text-content-secondary">
                  Quantité
                </th>
                <th scope="col" className="px-3 py-3 text-small font-semibold text-content-secondary">
                  Prix unitaire
                </th>
                <th scope="col" className="px-3 py-3 text-small font-semibold text-content-secondary">
                  Montant
                </th>
              </tr>
            </thead>
            <tbody>
              {facture.lignes.length === 0 && facture.montantRemise === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-4 text-content-secondary">
                    Aucune ligne sur cette facture.
                  </td>
                </tr>
              ) : (
                <>
                  {facture.lignes.map((ligne) => (
                    <tr key={ligne.idLigne} className="border-t border-border">
                      <td className="px-3 py-3 text-content">{ligne.designation}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-content">{ligne.quantite}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-content">
                        {montant(ligne.prixUnitaire)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-content">{montant(ligne.montant)}</td>
                    </tr>
                  ))}
                  {facture.montantRemise > 0 && (
                    <tr className="border-t border-border">
                      <td className="px-3 py-3 text-content">Remise</td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3" />
                      <td className="whitespace-nowrap px-3 py-3 text-content">
                        − {montant(facture.montantRemise)}
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="titre-recap-facture" className="text-right leading-loose">
        <h2 id="titre-recap-facture" className="sr-only">
          Récapitulatif financier
        </h2>
        <p>
          Total : <strong>{montant(facture.montantTotal)}</strong>
        </p>
        <p>Payé : {montant(facture.montantPaye)}</p>
        <p className="text-lg font-bold">Reste dû : {montant(resteAPayer(facture))}</p>
        <p className="text-small text-content-secondary">Devise : {facture.devise}</p>
      </section>
    </article>
  );
}

function EcheancierEtPaiements({ facture }: { facture: FactureDetail }) {
  if (facture.echeances === undefined && facture.paiements === undefined) return null;

  const echeances = facture.echeances ?? [];
  const paiements = facture.paiements ?? [];
  const paiementsLies = new Set<number>();
  const lignesEcheances = echeances.map((echeance) => {
    const paiement =
      paiements.find((p) => p.idEcheance === echeance.idEcheance && p.statut === "VALIDE") ??
      paiements.find((p) => p.idEcheance === echeance.idEcheance);
    if (paiement) paiementsLies.add(paiement.idPaiement);
    return { echeance, paiement };
  });
  const paiementsSansEcheance = paiements.filter((paiement) => !paiementsLies.has(paiement.idPaiement));
  const aucunLigne = lignesEcheances.length === 0 && paiementsSansEcheance.length === 0;

  return (
    <section aria-labelledby="titre-echeancier-paiements" className="space-y-3">
      <h2 id="titre-echeancier-paiements" className="text-h3 text-primary">
        Échéancier et paiements
      </h2>
      <div className="card overflow-x-auto p-0">
        {aucunLigne ? (
          <div className="space-y-2 px-4 py-8 text-center text-content-secondary">
            {facture.echeances !== undefined && <p>Aucune échéance.</p>}
            {facture.paiements !== undefined && <p>Aucun paiement enregistré.</p>}
          </div>
        ) : (
          <table className="w-full min-w-[44rem] text-left">
            <caption className="sr-only">Échéancier et paiements de la facture</caption>
            <thead>
              <tr className="border-b border-border bg-background/60">
                {["Échéance", "Montant", "Règlement", "Statut"].map((colonne) => (
                  <th
                    key={colonne}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-small font-semibold text-content-secondary"
                  >
                    {colonne}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignesEcheances.map(({ echeance, paiement }) => (
                <tr key={echeance.idEcheance} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-content">
                    {formatDateCourte(echeance.datePrevue)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-content">
                    {formaterMontant(echeance.montantDu, facture.devise)}
                  </td>
                  <td className="px-4 py-3 text-content">
                    {paiement ? <Reglement paiement={paiement} /> : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatutEcheanceBadge statut={echeance.statut} />
                  </td>
                </tr>
              ))}
              {paiementsSansEcheance.map((paiement) => (
                <tr key={paiement.idPaiement} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-content">
                    {formatDateCourte(paiement.datePaiement)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-content">
                    {formaterMontant(paiement.montant, facture.devise)}
                  </td>
                  <td className="px-4 py-3 text-content">
                    <Reglement paiement={paiement} />
                  </td>
                  <td className="px-4 py-3">
                    <StatutPaiementBadge statut={paiement.statut} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function Reglement({ paiement }: { paiement: Paiement }) {
  return (
    <>
      <span>
        {paiement.modePaiement.libelle} {paiement.reference}
      </span>
      {paiement.estSimule && (
        <span className="mt-0.5 block text-small text-content-secondary">Paiement simulé</span>
      )}
    </>
  );
}
