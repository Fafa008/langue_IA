"use client";

import { CalendarRange, CircleDot, FilterX, Search, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import FilterSelect from "@/components/ui/FilterSelect";
import IconInput from "@/components/ui/IconInput";
import Select from "@/components/ui/Select";
import { useAdminFormules } from "@/hooks/useAdminFormules";
import { useAnnuaireApprenants } from "@/hooks/useAdminAnnuaire";
import type { AbonnementsAdminFiltres, StatutAbonnement } from "@/types/abonnement";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import type { Utilisateur } from "@/types/utilisateur";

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

/**
 * Recherche d'apprenant au-dessus des filtres de la liste des abonnements.
 * Les filtres de la rangée se limitent au statut effectif, à la formule et à la période (URL).
 */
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

  const apprenantSelectionne = filtres.idApprenant === null ? undefined : annuaire.data?.get(filtres.idApprenant);
  const libelleSelection = apprenantSelectionne ? `${apprenantSelectionne.prenom} ${apprenantSelectionne.nom}` : "";

  // Affiche le nom de l'apprenant filtré (lien direct, retour arrière, annuaire chargé après le montage)
  const dernierIdRef = useRef(filtres.idApprenant);
  useEffect(() => {
    if (dernierIdRef.current !== filtres.idApprenant) {
      dernierIdRef.current = filtres.idApprenant;
      setRechercheApprenant(filtres.idApprenant !== null ? libelleSelection : "");
    } else if (filtres.idApprenant !== null && libelleSelection && rechercheApprenant === "") {
      setRechercheApprenant(libelleSelection);
    }
  }, [filtres.idApprenant, libelleSelection, rechercheApprenant]);

  const terme = rechercheApprenant.trim().toLocaleLowerCase("fr");
  const suggestions = useMemo(() => {
    if (!terme) return [];
    return apprenants
      .filter((a) => `${a.prenom} ${a.nom} ${a.email}`.toLocaleLowerCase("fr").includes(terme))
      .slice(0, 8);
  }, [apprenants, terme]);

  const afficherSuggestions = terme.length > 0 && rechercheApprenant !== libelleSelection;

  function choisirApprenant(apprenant: Utilisateur) {
    setRechercheApprenant(`${apprenant.prenom} ${apprenant.nom}`);
    onChange({ idApprenant: apprenant.idUser });
  }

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
      <div role="search" aria-label="Recherche d'apprenant">
        <div className="flex flex-col gap-1 text-small font-medium text-content md:max-w-md">
          <span className="flex items-center gap-1.5 text-content-secondary">
            <UserRound size={16} aria-hidden />
            Rechercher un apprenant
          </span>
          <IconInput
            icon={Search}
            type="search"
            aria-label="Rechercher un apprenant"
            placeholder="Nom, prénom ou e-mail"
            autoComplete="off"
            value={rechercheApprenant}
            onChange={(e) => {
              const valeur = e.target.value;
              setRechercheApprenant(valeur);
              if (!valeur && filtres.idApprenant !== null) onChange({ idApprenant: null });
            }}
          />
        </div>

        {afficherSuggestions && (
          <ul
            aria-label="Apprenants correspondants"
            className="mt-2 max-w-md divide-y divide-border overflow-hidden rounded-btn border border-border bg-surface"
          >
            {annuaire.isLoading ? (
              <li className="px-3 py-2 text-small text-content-secondary">Chargement des apprenants…</li>
            ) : suggestions.length === 0 ? (
              <li className="px-3 py-2 text-small text-content-secondary">Aucun apprenant trouvé.</li>
            ) : (
              suggestions.map((apprenant) => (
                <li key={apprenant.idUser}>
                  <button
                    type="button"
                    onClick={() => choisirApprenant(apprenant)}
                    className="flex w-full flex-col px-3 py-2 text-left text-content transition-colors hover:bg-background"
                  >
                    <span className="font-medium">
                      {apprenant.prenom} {apprenant.nom}
                    </span>
                    <span className="text-small text-content-secondary">{apprenant.email}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <div
        role="search"
        aria-label="Filtrer les abonnements"
        className="flex flex-col gap-3 border-t border-border pt-4 md:flex-row md:flex-wrap md:items-end"
      >
        <FilterSelect
          icon={CircleDot}
          prefix="Statut :"
          label="Filtrer par statut d'abonnement"
          allLabel="Tous"
          value={filtres.statut}
          options={OPTIONS_STATUT}
          onChange={(statut) => onChange({ statut })}
        />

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
