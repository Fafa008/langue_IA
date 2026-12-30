"use client";

import FacturesTable from "@/components/apprenant/facturation/MesFacturesTableView";
import type { Facture } from "@/types/facture";

// Données d'essai, à remplacer par l'appel à votre API
const factures: Facture[] = [
  {
    idFacture: 1, numeroFacture: "FAC-001",
    dateEmission: new Date("2026-12-01"), dateEcheance: new Date("2026-12-31"),
    montantTotal: 200000, montantPaye: 50000,
    statut: "PARTIELLEMENT_PAYEE", typeFacture: "FRAIS_COURS",
  },
];

export default function MesFacturesTableView() {
  return (
    <FacturesTable
      factures={factures}
      onAction={(action, facture) => console.log(action, facture.numeroFacture)}
    />
  );
}