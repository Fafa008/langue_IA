import {
  CLASSES_STATUT_ECHEANCE,
  CLASSES_STATUT_FACTURE,
  CLASSES_STATUT_PAIEMENT,
  STATUT_ECHEANCE_LABELS,
  STATUT_FACTURE_LABELS,
  STATUT_PAIEMENT_LABELS,
} from "@/lib/facturation";
import type { StatutEcheance, StatutFacture, StatutPaiement } from "@/types/facturation";

function Pastille({ classes, children }: { classes: string; children: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-small font-semibold ${classes}`}>
      {children}
    </span>
  );
}

export function StatutFactureBadge({ statut }: { statut: StatutFacture }) {
  return <Pastille classes={CLASSES_STATUT_FACTURE[statut]}>{STATUT_FACTURE_LABELS[statut]}</Pastille>;
}

export function StatutPaiementBadge({ statut }: { statut: StatutPaiement }) {
  return <Pastille classes={CLASSES_STATUT_PAIEMENT[statut]}>{STATUT_PAIEMENT_LABELS[statut]}</Pastille>;
}

export function StatutEcheanceBadge({ statut }: { statut: StatutEcheance }) {
  return <Pastille classes={CLASSES_STATUT_ECHEANCE[statut]}>{STATUT_ECHEANCE_LABELS[statut]}</Pastille>;
}
