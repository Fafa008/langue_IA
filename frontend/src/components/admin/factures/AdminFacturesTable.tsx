"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { StatutFactureBadge } from "@/components/apprenant/facturation/StatutsFacturation";
import { formatDateCourte } from "@/lib/date";
import { formaterMontant, resteAPayer } from "@/lib/facturation";
import { ROUTES } from "@/lib/routes";
import type { FactureAdmin } from "@/types/facturation";
import type { Utilisateur } from "@/types/utilisateur";

const COLONNES = ["Numéro", "Apprenant", "Émission", "Total", "Reste dû", "Statut", "Actions"];

interface AdminFacturesTableProps {
  factures: FactureAdmin[];
  annuaire: Map<number, Utilisateur> | undefined;
}

/** Tableau des factures : numéro, apprenant, date d'émission, montants, statut et accès au détail. */
export default function AdminFacturesTable({ factures, annuaire }: AdminFacturesTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[62rem] text-left">
        <caption className="sr-only">Liste des factures de tous les apprenants</caption>
        <thead>
          <tr className="border-b border-border">
            {COLONNES.map((colonne) => (
              <th key={colonne} scope="col" className="whitespace-nowrap px-4 py-4 font-semibold text-content">
                {colonne}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {factures.map((facture) => {
            const apprenant = annuaire?.get(facture.idApprenant);
            const nom = apprenant ? `${apprenant.prenom} ${apprenant.nom}` : `Apprenant #${facture.idApprenant}`;
            return (
              <tr key={facture.idFacture} className="border-b border-border last:border-0 hover:bg-background/60">
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="font-semibold text-content">{facture.numeroFacture}</p>
                  <p className="text-small text-content-secondary">{facture.typeFacture}</p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-content">{nom}</p>
                  {apprenant?.email ? (
                    <p className="text-small text-content-secondary">{apprenant.email}</p>
                  ) : (
                    <p className="text-small text-content-secondary">Identifiant : {facture.idApprenant}</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="text-content">{formatDateCourte(facture.dateEmission)}</p>
                  <p className="text-small text-content-secondary">
                    Échéance le {formatDateCourte(facture.dateEcheance)}
                  </p>
                </td>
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
                  <Link
                    href={ROUTES.admin.facture(facture.idFacture)}
                    aria-label={`Voir le détail de la facture ${facture.numeroFacture}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-small font-medium text-content transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    <FileText size={16} aria-hidden />
                    Détails
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
