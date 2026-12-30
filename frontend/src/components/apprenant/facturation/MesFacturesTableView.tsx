"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileText, X } from "lucide-react";
import type { Facture, StatutFacture, TypeFacture } from "@/types/facture";

export type ActionFacture = "detail" | "telecharger";

const COLONNES = ["Numéro", "Date d’échéance", "Montant total", "Statut"];

const STATUTS: Record<StatutFacture, { libelle: string; classes: string }> = {
  EN_ATTENTE: { libelle: "En attente", classes: "bg-amber-100 text-amber-800" },
  IMPAYEE: { libelle: "Impayée", classes: "bg-red-100 text-red-800" },
  PARTIELLEMENT_PAYEE: { libelle: "Partiellement payée", classes: "bg-blue-100 text-blue-800" },
  PAYEE: { libelle: "Payée", classes: "bg-green-100 text-green-800" },
};

const TYPES: Record<TypeFacture, string> = {
  FRAIS_COURS: "Frais de cours",
  SERVICES_COMPLEMENTAIRES: "Services complémentaires",
};

// Changez "MGA" si vos montants sont dans une autre devise
const formatMontant = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "MGA" });
const formatDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });

// Une API JSON renvoie les dates sous forme de chaînes : on les convertit
const afficherDate = (date: Date | string) => formatDate.format(new Date(date));

interface FacturesTableProps {
  factures: Facture[];
  onAction: (action: ActionFacture, facture: Facture) => void;
}

function BadgeStatut({ statut }: { statut: StatutFacture }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-small font-medium ${STATUTS[statut].classes}`}>
      {STATUTS[statut].libelle}
    </span>
  );
}

function DetailFacture({ facture, onClose }: { facture: Facture; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  // showModal gère le focus, la touche Échap et le fond assombri
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const lignes = [
    ["Statut", <BadgeStatut key="statut" statut={facture.statut} />],
    ["Type", TYPES[facture.typeFacture]],
    ["Date d’émission", afficherDate(facture.dateEmission)],
    ["Date d’échéance", afficherDate(facture.dateEcheance)],
    ["Montant total", formatMontant.format(facture.montantTotal)],
    ["Montant payé", formatMontant.format(facture.montantPaye)],
    ["Reste à payer", formatMontant.format(facture.montantTotal - facture.montantPaye)],
  ] as const;

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(28rem,92vw)] rounded-btn border border-border bg-surface p-6 text-content backdrop:bg-black/50">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-semibold">Facture {facture.numeroFacture}</h2>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Fermer">
          <X size={20} aria-hidden />
        </button>
      </div>
      <dl>
        {lignes.map(([libelle, valeur]) => (
          <div key={libelle} className="flex justify-between gap-4 border-b border-border py-2 last:border-0">
            <dt className="text-content-secondary">{libelle}</dt>
            <dd className="text-right">{valeur}</dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}

export default function FacturesTable({ factures, onAction }: FacturesTableProps) {
  const [selection, setSelection] = useState<Facture | null>(null);

  return (
    // Défilement horizontal du tableau seul sur petit écran
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border">
            {COLONNES.map((c) => (
              <th key={c} scope="col" className="whitespace-nowrap px-4 py-4 text-small font-semibold uppercase tracking-wide text-content-secondary">
                {c}
              </th>
            ))}
            <th scope="col" className="px-4 py-4 text-center text-small font-semibold uppercase tracking-wide text-content-secondary">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {factures.length === 0 && (
            <tr>
              <td colSpan={COLONNES.length + 1} className="px-4 py-8 text-center text-content-secondary">
                Aucune facture à afficher.
              </td>
            </tr>
          )}
          {factures.map((f) => (
            <tr key={f.idFacture} className="border-b border-border last:border-0 hover:bg-background/60">
              <td className="whitespace-nowrap px-4 py-3 font-semibold text-content">{f.numeroFacture}</td>
              <td className="whitespace-nowrap px-4 py-3 text-content">{afficherDate(f.dateEcheance)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-content">{formatMontant.format(f.montantTotal)}</td>
              <td className="whitespace-nowrap px-4 py-3">
                <BadgeStatut statut={f.statut} />
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelection(f)}
                    className="inline-flex items-center gap-1.5 rounded-btn border border-border bg-surface px-4 py-2 font-semibold text-primary hover:bg-background"
                    aria-label={`Détail de la facture ${f.numeroFacture}`}
                  >
                    <FileText size={16} aria-hidden />
                    Détail
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction("telecharger", f)}
                    className="inline-flex items-center gap-1.5 rounded-btn border border-border bg-surface px-4 py-2 font-semibold text-primary hover:bg-background"
                    aria-label={`Télécharger la facture ${f.numeroFacture}`}
                  >
                    <Download size={16} aria-hidden />
                    Télécharger
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {selection && <DetailFacture facture={selection} onClose={() => setSelection(null)} />}
    </div>
  );
}