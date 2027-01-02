"use client";

import { CalendarRange, CircleDot, FilterX } from "lucide-react";
import FilterSelect from "@/components/ui/FilterSelect";
import { STATUT_FACTURE_LABELS } from "@/lib/facturation";
import type { FacturesAdminFiltres, StatutFacture } from "@/types/facturation";

const STATUTS: StatutFacture[] = ["EN_ATTENTE", "PARTIELLEMENT_PAYEE", "PAYEE", "ANNULEE"];
const OPTIONS_STATUT = STATUTS.map((statut) => ({
  value: statut,
  label: STATUT_FACTURE_LABELS[statut],
}));

interface FacturesFiltersProps {
  filtres: FacturesAdminFiltres;
  onChange: (changes: Partial<FacturesAdminFiltres>) => void;
}

/** Filtres de la liste des factures : statut et période sur la date d'émission (contrat GET /admin/factures). */
export default function FacturesFilters({ filtres, onChange }: FacturesFiltersProps) {
  const filtresActifs = filtres.statut !== null || filtres.dateDebut !== null || filtres.dateFin !== null;

  return (
    <div className="card flex flex-col gap-4 p-4 sm:p-5">
      <div role="search" aria-label="Filtrer les factures" className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <FilterSelect
          icon={CircleDot}
          prefix="Statut :"
          label="Filtrer par statut de facture"
          allLabel="Toutes"
          value={filtres.statut}
          options={OPTIONS_STATUT}
          onChange={(statut) => onChange({ statut })}
        />

        <label className="flex flex-col gap-1 text-small font-medium text-content">
          <span className="flex items-center gap-1.5 text-content-secondary">
            <CalendarRange size={16} aria-hidden />
            Émission du
          </span>
          <input
            type="date"
            aria-label="Date de début de la période d'émission"
            className="input"
            value={filtres.dateDebut ?? ""}
            max={filtres.dateFin ?? undefined}
            onChange={(e) => onChange({ dateDebut: e.target.value || null })}
          />
        </label>

        <label className="flex flex-col gap-1 text-small font-medium text-content">
          <span className="text-content-secondary">au</span>
          <input
            type="date"
            aria-label="Date de fin de la période d'émission"
            className="input"
            value={filtres.dateFin ?? ""}
            min={filtres.dateDebut ?? undefined}
            onChange={(e) => onChange({ dateFin: e.target.value || null })}
          />
        </label>

        {filtresActifs && (
          <button
            type="button"
            onClick={() => onChange({ statut: null, dateDebut: null, dateFin: null })}
            className="btn-secondary whitespace-nowrap px-3 py-2"
          >
            <FilterX size={18} aria-hidden />
            Réinitialiser
          </button>
        )}
      </div>
      <p className="text-small text-content-secondary">
        Période appliquée à la date d&apos;émission des factures (bornes incluses). Les montants sont affichés dans leur
        devise (ariary par défaut).
      </p>
    </div>
  );
}
