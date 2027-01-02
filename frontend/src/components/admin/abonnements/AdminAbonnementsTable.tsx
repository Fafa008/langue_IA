"use client";

import { Ban, RotateCcw } from "lucide-react";
import ActionsLigne from "@/components/ui/ActionsLigne";
import { CLASSES_STATUT_ABONNEMENT, formaterAteliers, formaterHeures, quotaRestant } from "@/lib/abonnement";
import { formatDateCourte } from "@/lib/date";
import { pluriel } from "@/lib/format";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import type { AbonnementAdmin } from "@/types/abonnement";
import type { Utilisateur } from "@/types/utilisateur";

export type ActionAbonnement = "suspendre" | "reactiver";

const COLONNES = ["Apprenant", "Formule", "Période", "Quotas", "Statut"];

interface AdminAbonnementsTableProps {
  abonnements: AbonnementAdmin[];
  annuaire: Map<number, Utilisateur> | undefined;
  onAction: (action: ActionAbonnement, abonnement: AbonnementAdmin) => void;
}

/** Tableau des abonnements : apprenant, formule, période, quotas, statut effectif et actions. */
export default function AdminAbonnementsTable({ abonnements, annuaire, onAction }: AdminAbonnementsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[64rem] text-left">
        <caption className="sr-only">Liste des abonnements des apprenants</caption>
        <thead>
          <tr className="border-b border-border">
            {COLONNES.map((colonne) => (
              <th key={colonne} scope="col" className="whitespace-nowrap px-4 py-4 font-semibold text-content">
                {colonne}
              </th>
            ))}
            <th scope="col" className="px-4 py-4 text-center font-semibold text-content">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {abonnements.map((abonnement) => {
            const apprenant = annuaire?.get(abonnement.idApprenant);
            const nom = apprenant ? `${apprenant.prenom} ${apprenant.nom}` : `Apprenant #${abonnement.idApprenant}`;
            const restantHeures = quotaRestant(abonnement.quotaHeures, abonnement.heuresConsommees);
            const actions: Parameters<typeof ActionsLigne>[0]["actions"] = [];

            if (abonnement.statut === "ACTIF") {
              actions.push({
                label: "Suspendre",
                icon: Ban,
                danger: true,
                onSelect: () => onAction("suspendre", abonnement),
              });
            } else if (abonnement.statut === "SUSPENDU") {
              actions.push({
                label: "Réactiver",
                icon: RotateCcw,
                onSelect: () => onAction("reactiver", abonnement),
              });
            }

            return (
              <tr key={abonnement.idAbonnement} className="border-b border-border last:border-0 hover:bg-background/60">
                <td className="px-4 py-3">
                  <p className="font-semibold text-content">{nom}</p>
                  {apprenant?.email ? (
                    <p className="text-small text-content-secondary">{apprenant.email}</p>
                  ) : (
                    <p className="text-small text-content-secondary">Identifiant : {abonnement.idApprenant}</p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-content">{abonnement.formule.libelle}</p>
                  <p className="text-small text-content-secondary">Abonnement #{abonnement.idAbonnement}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="text-content">
                    Du {formatDateCourte(abonnement.dateDebut)} au {formatDateCourte(abonnement.dateFin)}
                  </p>
                  <p className="text-small text-content-secondary">{pluriel(abonnement.formule.dureeMois, "mois")}</p>
                </td>
                <td className="px-4 py-3">
                  <div className="space-y-0.5 text-small">
                    <p className="text-content">
                      <strong className="font-semibold">{formaterHeures(abonnement.heuresConsommees)}</strong> consommées
                      sur {formaterHeures(abonnement.quotaHeures)}
                    </p>
                    <p className="text-content-secondary">
                      Restant : {formaterHeures(restantHeures ?? 0)}
                    </p>
                    <p className="text-content-secondary">
                      Ateliers : {formaterAteliers(abonnement.quotaAteliers)} inclus
                      {abonnement.quotaAteliers > 0 && " (consommation non exposée)"}
                    </p>
                  </div>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-small font-semibold ${
                      CLASSES_STATUT_ABONNEMENT[abonnement.statut]
                    }`}
                  >
                    {STATUT_ABONNEMENT_LABELS[abonnement.statut]}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {actions.length > 0 ? (
                    <ActionsLigne label={`Actions pour l'abonnement ${abonnement.idAbonnement}`} actions={actions} />
                  ) : (
                    <p className="text-center text-small text-content-secondary">Aucune transition possible</p>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
