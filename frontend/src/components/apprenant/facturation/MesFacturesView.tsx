"use client";

import { Download, Eye, Loader2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import Alert from "@/components/ui/Alert";
import { useDetailsFactures, useMesFactures } from "@/hooks/useFacturation";
import { getErrorMessage } from "@/lib/api-client";
import { formatDateCourte } from "@/lib/date";
import { formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { Facture } from "@/types/facturation";
import NavEspaceApprenant from "./NavEspaceApprenant";
import { StatutFactureBadge, StatutPaiementBadge } from "./StatutsFacturation";

type FiltreFactures = "TOUTES" | "A_REGLE" | "PAYEES";

const FILTRES: { id: FiltreFactures; label: string }[] = [
  { id: "TOUTES", label: "Toutes" },
  { id: "A_REGLE", label: "À régler" },
  { id: "PAYEES", label: "Payées" },
];

const COLONNES = ["Facture", "Émission", "Total", "Reste dû", "Statut", "Actions"];

function correspondAuFiltre(facture: Facture, filtre: FiltreFactures): boolean {
  if (filtre === "TOUTES") return true;
  if (filtre === "A_REGLE") {
    return facture.statut === "EN_ATTENTE" || facture.statut === "PARTIELLEMENT_PAYEE";
  }
  return facture.statut === "PAYEE";
}

/** Page « Mes factures » (US178) : historique des factures et des paiements, filtres et accès au détail. */
export default function MesFacturesView() {
  const requete = useMesFactures();
  const [filtre, setFiltre] = useState<FiltreFactures>("TOUTES");
  const [recherche, setRecherche] = useState("");
  const factures = requete.data;
  const details = useDetailsFactures(factures);

  const terme = recherche.trim().toLocaleLowerCase("fr");
  const facturesFiltrees = (factures ?? []).filter(
    (facture) =>
      correspondAuFiltre(facture, filtre) &&
      (!terme || facture.numeroFacture.toLocaleLowerCase("fr").includes(terme)),
  );

  const paiements = details
    .flatMap((resultat) => {
      const detail = resultat.data;
      if (!detail?.paiements) return [];
      return detail.paiements.map((paiement) => ({
        paiement,
        facture: factures?.find((facture) => facture.idFacture === paiement.idFacture) ?? detail,
      }));
    })
    .sort((a, b) => b.paiement.datePaiement.localeCompare(a.paiement.datePaiement));
  const paiementsEnCours = details.some((resultat) => resultat.isPending);
  const paiementsEnErreur = details.some((resultat) => resultat.isError);

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      <NavEspaceApprenant actif="factures" />

      <div className="flex items-center gap-2">
        <ReceiptText size={26} className="text-primary" aria-hidden />
        <h1 id="titre-mes-factures">Mes factures et paiements</h1>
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
      ) : !factures || factures.length === 0 ? (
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
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-3" role="group" aria-label="Filtrer les factures">
              {FILTRES.map((option) => {
                const actif = filtre === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={actif}
                    onClick={() => setFiltre(option.id)}
                    className={`min-h-11 rounded-btn border px-4 py-2 text-body font-semibold transition-colors ${
                      actif
                        ? "border-primary bg-primary text-white"
                        : "border-border bg-surface text-content hover:bg-background"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <input
              type="search"
              aria-label="Rechercher"
              placeholder="Rechercher…"
              value={recherche}
              onChange={(event) => setRecherche(event.target.value)}
              className="input sm:ml-auto sm:w-72"
            />
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[56rem] text-left">
              <caption className="sr-only">Liste de vos factures</caption>
              <thead>
                <tr className="border-b border-border bg-background/60">
                  {COLONNES.map((colonne) => (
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
                {facturesFiltrees.length === 0 ? (
                  <tr>
                    <td colSpan={COLONNES.length} className="px-4 py-10 text-center text-content-secondary">
                      Aucune facture ne correspond à ces filtres.
                    </td>
                  </tr>
                ) : (
                  facturesFiltrees.map((facture) => (
                    <LigneFacture key={facture.idFacture} facture={facture} />
                  ))
                )}
              </tbody>
            </table>
          </div>

          <section aria-labelledby="titre-historique-paiements" className="space-y-3">
            <h2 id="titre-historique-paiements" className="text-h3 text-primary">
              Historique des paiements
            </h2>
            <div className="card overflow-x-auto p-0">
              {paiements.length === 0 ? (
                <p className="px-4 py-8 text-center text-content-secondary">
                  {paiementsEnCours
                    ? "Chargement des paiements…"
                    : paiementsEnErreur
                      ? "Historique des paiements indisponible pour le moment."
                      : "Aucun paiement enregistré."}
                </p>
              ) : (
                <table className="w-full min-w-[48rem] text-left">
                  <caption className="sr-only">Historique de vos paiements</caption>
                  <thead>
                    <tr className="border-b border-border bg-background/60">
                      {["Date", "Mode", "Référence", "Facture", "Montant"].map((colonne) => (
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
                    {paiements.map(({ paiement, facture }) => (
                      <tr key={paiement.idPaiement} className="border-b border-border last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 text-content">
                          {formatDateCourte(paiement.datePaiement)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-content">
                          {paiement.modePaiement.libelle}
                        </td>
                        <td className="px-4 py-3 text-content">
                          <span className="block">{paiement.reference}</span>
                          {paiement.statut !== "VALIDE" && (
                            <span className="mt-1 inline-flex">
                              <StatutPaiementBadge statut={paiement.statut} />
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Link
                            href={ROUTES.apprenant.facture(facture.idFacture)}
                            className="font-medium text-primary hover:underline"
                          >
                            {facture.numeroFacture}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">
                          {formaterMontant(paiement.montant, facture.devise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function LigneFacture({ facture }: { facture: Facture }) {
  const lienDetail = ROUTES.apprenant.facture(facture.idFacture);
  return (
    <tr className="border-b border-border last:border-0 hover:bg-background/60">
      <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">{facture.numeroFacture}</td>
      <td className="whitespace-nowrap px-4 py-3 text-content">{formatDateCourte(facture.dateEmission)}</td>
      <td className="whitespace-nowrap px-4 py-3 text-content">
        {formaterMontant(facture.montantTotal, facture.devise)}
      </td>
      <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">
        {formaterMontant(resteAPayer(facture), facture.devise)}
      </td>
      <td className="px-4 py-3">
        <StatutFactureBadge statut={facture.statut} />
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={lienDetail}
            aria-label={`Voir la facture ${facture.numeroFacture}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-border bg-surface px-4 py-2 text-body font-semibold text-content hover:bg-background"
          >
            <Eye size={17} aria-hidden />
            Voir
          </Link>
          <Link
            href={`${lienDetail}?telecharger=1`}
            aria-label={`Télécharger la facture ${facture.numeroFacture}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-border bg-surface px-4 py-2 text-body font-semibold text-content hover:bg-background"
          >
            <Download size={17} aria-hidden />
            Télécharger
          </Link>
        </div>
      </td>
    </tr>
  );
}
