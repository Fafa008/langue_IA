"use client";

import { CalendarRange, CircleDot, FilterX, Search, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import FilterSelect from "@/components/ui/FilterSelect";
import IconInput from "@/components/ui/IconInput";
import Select from "@/components/ui/Select";
import { useAdminFormules } from "@/hooks/useAdminFormules";
import { useAnnuaireApprenants } from "@/hooks/useAdminAnnuaire";
import type { AbonnementsAdminFiltres, StatutAbonnement } from "@/types/abonnement";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";

const STATUTS: StatutAbonnement[] = ["EN_ATTENTE", "ACTIF", "SUSPENDU", "EXPIRE"];

/** Libellés des filtres, dans l'ordre de la maquette (En attente, Actif, Suspendu, Expiré). */
const OPTIONS_STATUT = STATUTS.map((statut) => ({
  value: statut,
  label: statut === "EN_ATTENTE" ? "En attente" : STATUT_ABONNEMENT_LABELS[statut],
}));

interface AbonnementsFiltersProps {
  filtres: AbonnementsAdminFiltres;
  onChange: (changes: Partial<AbonnementsAdminFiltres>) => void;
}

/** Filtres de la liste des abonnements : statut effectif, apprenant, formule et période (URL). */
export default function AbonnementsFilters({ filtres, onChange }: AbonnementsFiltersProps) {
  const annuaire = useAnnuaireApprenants();
  const formules = useAdminFormules({ recherche: "", estActif: null, page: 1, taille: 50 });
  const [rechercheApprenant, setRechercheApprenant] = useState("");

  const apprenants = useMemo(
    () =>
      Array.from(annuaire.data?.values() ?? []).sort((a, b) =>
        `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr"),
      ),
    [annuaire.data],
  );

  const terme = rechercheApprenant.trim().toLocaleLowerCase("fr");
  const apprenantsFiltres = useMemo(() => {
    const correspond = (nom: string, prenom: string, email: string) =>
      !terme || `${prenom} ${nom} ${email}`.toLocaleLowerCase("fr").includes(terme);
    const liste = apprenants.filter((a) => correspond(a.nom, a.prenom, a.email));
    // L'apprenant sélectionné reste visible même si le filtre de recherche local ne correspond pas
    const selection = apprenants.find((a) => a.idUser === filtres.idApprenant);
    return selection && !liste.includes(selection) ? [selection, ...liste] : liste;
  }, [apprenants, terme, filtres.idApprenant]);

  const optionsApprenants = [
    { value: "", label: annuaire.isLoading ? "Chargement des apprenants…" : "Tous les apprenants" },
    ...apprenantsFiltres.map((a) => ({ value: String(a.idUser), label: `${a.prenom} ${a.nom}` })),
  ];

  const optionsFormules = [
    { value: "", label: "Toutes les formules" },
    ...(formules.data?.items ?? []).map((f) => ({ value: String(f.idFormule), label: f.libelle })),
  ];

  const filtresActifs =
    filtres.statut !== null ||
    filtres.idApprenant !== null ||
    filtres.idFormule !== null ||
    filtres.dateDebut !== null ||
    filtres.dateFin !== null;

  return (
    <div className="card flex flex-col gap-4 p-4 sm:p-5">
      <div role="search" aria-label="Filtrer les abonnements" className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <FilterSelect
          icon={CircleDot}
          prefix="Statut :"
          label="Filtrer par statut d'abonnement"
          allLabel="Tous"
          value={filtres.statut}
          options={OPTIONS_STATUT}
          onChange={(statut) => onChange({ statut })}
        />

        <label className="flex flex-col gap-1 text-small font-medium text-content md:w-56">
          <span className="flex items-center gap-1.5 text-content-secondary">
            <UsersRound size={16} aria-hidden />
            Apprenant
          </span>
          <Select
            aria-label="Filtrer par apprenant"
            options={optionsApprenants}
            value={filtres.idApprenant === null ? "" : String(filtres.idApprenant)}
            onChange={(e) => onChange({ idApprenant: e.target.value ? Number(e.target.value) : null })}
          />
        </label>

        <label className="flex flex-col gap-1 text-small font-medium text-content md:w-56">
          <span className="text-content-secondary">Recherche accélérée</span>
          <IconInput
            icon={Search}
            type="search"
            aria-label="Rechercher un apprenant dans la liste"
            placeholder="Nom ou e-mail"
            value={rechercheApprenant}
            onChange={(e) => setRechercheApprenant(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1 text-small font-medium text-content md:w-48">
          <span className="text-content-secondary">Formule</span>
          <Select
            aria-label="Filtrer par formule"
            options={optionsFormules}
            value={filtres.idFormule === null ? "" : String(filtres.idFormule)}
            onChange={(e) => onChange({ idFormule: e.target.value ? Number(e.target.value) : null })}
          />
        </label>

        <label className="flex flex-col gap-1 text-small font-medium text-content">
          <span className="flex items-center gap-1.5 text-content-secondary">
            <CalendarRange size={16} aria-hidden />
            Période du
          </span>
          <input
            type="date"
            aria-label="Date de début de la période"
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
            aria-label="Date de fin de la période"
            className="input"
            value={filtres.dateFin ?? ""}
            min={filtres.dateDebut ?? undefined}
            onChange={(e) => onChange({ dateFin: e.target.value || null })}
          />
        </label>

        {filtresActifs && (
          <button
            type="button"
            onClick={() => {
              setRechercheApprenant("");
              onChange({ statut: null, idApprenant: null, idFormule: null, dateDebut: null, dateFin: null });
            }}
            className="btn-secondary whitespace-nowrap px-3 py-2"
          >
            <FilterX size={18} aria-hidden />
            Réinitialiser
          </button>
        )}
      </div>
      <p className="text-small text-content-secondary">
        La période sélectionne les abonnements qui chevauchent ces dates (bornes incluses).
      </p>
    </div>
  );
}
