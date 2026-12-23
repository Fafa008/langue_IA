"use client";
import { CalendarX, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import { useCalendrierAteliers } from "@/hooks/useReservations";
import { getErrorMessage } from "@/lib/api-client";
import { correspondRechercheAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import {
  ateliersParJour,
  aujourdhui,
  decalerPeriode,
  estPeriodeCourante,
  formatJourCourt,
  formatJourLong,
  joursAffiches,
  libellePeriode,
  type VueCalendrier,
} from "@/lib/calendrier";
import type { Atelier, StatutAtelier } from "@/types/atelier";

/** Séances montrées par jour dans la vue mois ; les suivantes s'ouvrent dans la vue semaine. */
const MAX_PAR_JOUR = 3;

interface CalendrierAteliersProps {
  vue: VueCalendrier;
  /** Jour choisi ; null : aujourd'hui. */
  jour: string | null;
  codeLangue: string | null;
  codeNiveau: string | null;
  recherche?: string;
  onJour: (jour: string | null) => void;
  /** Ouvre la semaine d'un jour (vue mois, jour chargé). */
  onSemaine: (jour: string) => void;
  onVoir: (atelier: Atelier) => void;
}

/**
 * Séances à venir par semaine ou par mois (US61), en heure du centre. Sur grand écran : une grille de 7 colonnes ;
 * sur mobile : la liste des jours. La navigation reste utilisable pendant un chargement ou après une erreur.
 */
export default function CalendrierAteliers({ vue, jour, codeLangue, codeNiveau, recherche = "", onJour, onSemaine, onVoir }: CalendrierAteliersProps) {
  const present = aujourdhui();
  // Un lien ancien peut pointer sur une date passée : aucune séance à venir ne s'y trouve
  const reference = jour && jour > present ? jour : present;
  const jours = joursAffiches(vue, reference);
  const seances = useCalendrierAteliers({ codeLangue, codeNiveau, premierJour: jours[0], dernierJour: jours[jours.length - 1] });
  const ateliers = seances.data?.filter((atelier) => correspondRechercheAtelier(atelier, recherche));
  const parJour = ateliersParJour(ateliers ?? []);
  const unite = vue === "semaine" ? "Semaine" : "Mois";
  const suffixe = vue === "semaine" ? "e" : "";

  return (
    <section aria-label="Calendrier des ateliers" aria-busy={seances.isFetching} className="card mt-6 p-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
        <h2 aria-live="polite" className="mr-auto text-h3 text-content first-letter:uppercase">
          {libellePeriode(vue, reference)}
        </h2>
        <Button type="button" variant="secondary" disabled={reference === present} onClick={() => onJour(null)}>
          Aujourd&apos;hui
        </Button>
        <div className="flex gap-2 max-sm:w-full max-sm:justify-between">
          <Button
            type="button"
            variant="secondary"
            aria-label={`${unite} précédent${suffixe}`}
            disabled={estPeriodeCourante(vue, reference, present)}
            onClick={() => onJour(decalerPeriode(vue, reference, -1))}
          >
            <ChevronLeft size={18} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-label={`${unite} suivant${suffixe}`}
            onClick={() => onJour(decalerPeriode(vue, reference, 1))}
          >
            <ChevronRight size={18} aria-hidden />
          </Button>
        </div>
      </div>

      {seances.isError ? (
        <div className="p-6">
          <Alert>{getErrorMessage(seances.error)}</Alert>
          <Button type="button" variant="secondary" className="mt-4" loading={seances.isFetching} onClick={() => seances.refetch()}>
            Réessayer
          </Button>
        </div>
      ) : !seances.data ? (
        <div className="flex justify-center py-20 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement du calendrier" />
        </div>
      ) : (
        <>
          {ateliers?.length === 0 && (
            <div role="status" className="flex flex-col items-center px-6 py-8 text-center text-content-secondary">
              <CalendarX size={36} className="text-primary" aria-hidden />
              <p className="mt-3 font-medium text-content">
                {recherche.trim()
                  ? "Aucun atelier ne correspond à cette recherche sur cette période."
                  : "Aucun atelier à venir sur cette période."}
              </p>
              <p className="mt-1">Passez à la période suivante, ou changez la langue ou le niveau.</p>
            </div>
          )}
          <ol className="divide-y divide-border overflow-hidden rounded-b-card lg:grid lg:grid-cols-7 lg:gap-px lg:divide-y-0 lg:bg-border">
            {jours.map((j) => (
              <Jour
                key={j}
                jour={j}
                vue={vue}
                present={j === present}
                horsMois={vue === "mois" && j.slice(0, 7) !== reference.slice(0, 7)}
                ateliers={parJour.get(j) ?? []}
                onSemaine={onSemaine}
                onVoir={onVoir}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

interface JourProps {
  jour: string;
  vue: VueCalendrier;
  present: boolean;
  horsMois: boolean;
  ateliers: Atelier[];
  onSemaine: (jour: string) => void;
  onVoir: (atelier: Atelier) => void;
}

/** Une case de la grille ; sur mobile, un jour sans séance n'est pas affiché. */
function Jour({ jour, vue, present, horsMois, ateliers, onSemaine, onVoir }: JourProps) {
  const compact = vue === "mois";
  const visibles = compact ? ateliers.slice(0, MAX_PAR_JOUR) : ateliers;
  const reste = ateliers.length - visibles.length;
  return (
    <li
      aria-label={formatJourLong(jour)}
      aria-current={present ? "date" : undefined}
      className={`min-w-0 p-3 lg:p-1.5 ${compact ? "lg:min-h-28" : "lg:min-h-72"} ${horsMois ? "bg-background" : "bg-surface"} ${
        ateliers.length === 0 ? "hidden lg:block" : ""
      }`}
    >
      <p
        className={`mb-2 inline-block rounded-full px-2 py-0.5 text-small font-semibold first-letter:uppercase ${
          present ? "bg-primary text-white" : "text-content-secondary"
        }`}
      >
        {formatJourCourt(jour)}
      </p>
      <ul className="space-y-1.5">
        {visibles.map((a) => (
          <li key={a.idAtelier}>
            <Seance atelier={a} compact={compact} onVoir={onVoir} />
          </li>
        ))}
      </ul>
      {reste > 0 && (
        <button type="button" onClick={() => onSemaine(jour)} className="mt-1.5 text-small font-semibold text-primary hover:underline">
          + {reste} {reste > 1 ? "autres ateliers" : "autre atelier"}
        </button>
      )}
    </li>
  );
}

/** Nuances de la couleur principale, comme les badges de statut : trait plein, tireté (complet) ou grisé (annulé). */
const STYLES: Record<StatutAtelier, string> = {
  OUVERT: "border-primary bg-primary/5 text-content hover:bg-primary/10",
  COMPLET: "border-dashed border-primary bg-surface text-content hover:bg-primary/5",
  ANNULE: "border-border bg-background text-content-secondary hover:border-content-secondary",
};

function Seance({ atelier: a, compact, onVoir }: { atelier: Atelier; compact: boolean; onVoir: (atelier: Atelier) => void }) {
  // Vue mois sur grand écran : les cases étroites ne montrent que l'essentiel, le reste est dans le détail
  const complement = compact ? "lg:hidden" : "";
  return (
    <button
      type="button"
      data-statut={a.statut}
      onClick={() => onVoir(a)}
      className={`block w-full break-words rounded-lg border p-2 text-left text-small transition-colors ${STYLES[a.statut]}`}
    >
      <span className="block">
        {formatPlageHoraire(a.dateHeure, a.fin)}
        <span className={complement}>
          {" "}
          <span className="whitespace-nowrap">({a.duree} min)</span>
        </span>
      </span>
      <span className={`block font-semibold ${a.statut === "ANNULE" ? "line-through" : ""}`}>{a.titre}</span>
      <span className="block">
        {a.langue.libelle} · {a.niveau.code}
      </span>
      <span className={`block ${complement}`}>{nomPersonne(a.formateur)}</span>
      {a.statut !== "OUVERT" && (
        <span className="mt-1 block">
          <AtelierStatutBadge statut={a.statut} />
        </span>
      )}
    </button>
  );
}
