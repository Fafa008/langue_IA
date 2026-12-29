"use client";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import { useCalendrierAteliers } from "@/hooks/useReservations";
import { getErrorMessage } from "@/lib/api-client";
import { aujourdhui, bornesPeriode, decalerPeriode, estPeriodeCourante, libellePeriode, type VueCalendrier } from "@/lib/calendrier";
import type { Atelier } from "@/types/atelier";
import CatalogueCartes from "./CatalogueCartes";

interface AteliersPeriodeProps {
  vue: VueCalendrier;
  jour: string | null;
  codeLangue: string | null;
  codeNiveau: string | null;
  recherche: string;
  idAteliersReserves: ReadonlySet<number>;
  onJour: (jour: string | null) => void;
  onVoir: (atelier: Atelier) => void;
}

/** Ateliers d'une semaine ou d'un mois, présentés comme les cartes de la vue Liste. */
export default function AteliersPeriode({
  vue,
  jour,
  codeLangue,
  codeNiveau,
  recherche,
  idAteliersReserves,
  onJour,
  onVoir,
}: AteliersPeriodeProps) {
  const present = aujourdhui();
  const reference = jour && jour > present ? jour : present;
  const { premierJour, dernierJour } = bornesPeriode(vue, reference);
  const ateliers = useCalendrierAteliers({ codeLangue, codeNiveau, premierJour, dernierJour });
  const nomPeriode = vue === "semaine" ? "Semaine" : "Mois";
  const suffixe = vue === "semaine" ? "e" : "";

  return (
    <section aria-label="Ateliers de la période" aria-busy={ateliers.isFetching} className="mt-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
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
            aria-label={`${nomPeriode} précédent${suffixe}`}
            disabled={estPeriodeCourante(vue, reference, present)}
            onClick={() => onJour(decalerPeriode(vue, reference, -1))}
          >
            <ChevronLeft size={18} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-label={`${nomPeriode} suivant${suffixe}`}
            onClick={() => onJour(decalerPeriode(vue, reference, 1))}
          >
            <ChevronRight size={18} aria-hidden />
          </Button>
        </div>
      </div>

      {ateliers.isError ? (
        <div className="card p-6">
          <Alert>{getErrorMessage(ateliers.error)}</Alert>
          <Button type="button" variant="secondary" className="mt-4" loading={ateliers.isFetching} onClick={() => ateliers.refetch()}>
            Réessayer
          </Button>
        </div>
      ) : !ateliers.data ? (
        <div className="flex justify-center py-20 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement des ateliers" />
        </div>
      ) : (
        <CatalogueCartes
          ateliers={ateliers.data}
          recherche={recherche}
          idAteliersReserves={idAteliersReserves}
          onVoir={onVoir}
          messageVide={
            recherche.trim()
              ? "Aucun atelier ne correspond à cette recherche sur cette période."
              : "Aucun atelier à venir sur cette période."
          }
        />
      )}
    </section>
  );
}
