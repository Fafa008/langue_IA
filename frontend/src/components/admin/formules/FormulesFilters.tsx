"use client";

import { CircleDot, Plus } from "lucide-react";
import Link from "next/link";
import FilterSelect from "@/components/ui/FilterSelect";
import SearchField from "@/components/ui/SearchField";
import { ROUTES } from "@/lib/routes";
import type { FormulesAdminFiltres } from "@/types/formule";

type FiltreStatutFormule = "actives" | "inactives";

const OPTIONS_STATUT: { value: FiltreStatutFormule; label: string }[] = [
  { value: "actives", label: "Actives" },
  { value: "inactives", label: "Inactives" },
];

interface FormulesFiltersProps {
  filtres: FormulesAdminFiltres;
  onChange: (changes: Partial<FormulesAdminFiltres>) => void;
}

/** Recherche par libellé, filtre actif/inactif et accès à la création d'une formule. */
export default function FormulesFilters({ filtres, onChange }: FormulesFiltersProps) {
  const statut: FiltreStatutFormule | null =
    filtres.estActif === null ? null : filtres.estActif ? "actives" : "inactives";

  return (
    <div className="card flex flex-col gap-3 p-4 sm:p-5 md:flex-row md:flex-wrap md:items-center">
      <div role="search" className="md:min-w-[16rem] md:flex-1">
        <SearchField
          label="Rechercher une formule"
          value={filtres.recherche}
          onSearch={(recherche) => onChange({ recherche })}
        />
      </div>
      <FilterSelect<FiltreStatutFormule>
        icon={CircleDot}
        prefix="Statut :"
        label="Filtrer les formules par statut"
        allLabel="Toutes"
        value={statut}
        options={OPTIONS_STATUT}
        onChange={(valeur) => onChange({ estActif: valeur === null ? null : valeur === "actives" })}
      />
      <Link href={ROUTES.admin.formules.nouvelle} className="btn-primary whitespace-nowrap">
        <Plus size={18} aria-hidden />
        Nouvelle formule
      </Link>
    </div>
  );
}
