"use client";
import { CalendarDays, CalendarRange, Globe, GraduationCap, List, Loader2, Search, SearchX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Alert from "@/components/ui/Alert";
import FilterSelect from "@/components/ui/FilterSelect";
import PaginationFooter from "@/components/ui/PaginationFooter";
import Toast from "@/components/ui/Toast";
import { useCatalogueAteliers, useCatalogueFiltres, useMesReservations } from "@/hooks/useReservations";
import { useLanguesDiagnostic } from "@/hooks/useTestDiagnostic";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier } from "@/lib/atelier";
import { nombreDePages } from "@/lib/pagination";
import { ROUTES } from "@/lib/routes";
import type { VueCalendrier } from "@/lib/calendrier";
import type { Atelier, CatalogueFiltres } from "@/types/atelier";
import AtelierDetailPanel from "./AtelierDetailPanel";
import AteliersPeriode from "./AteliersPeriode";
import CatalogueCartes from "./CatalogueCartes";
import FiltreDate from "./FiltreDate";

const VUES: { id: VueCalendrier | null; libelle: string; icon: LucideIcon }[] = [
  { id: null, libelle: "Liste", icon: List },
  { id: "semaine", libelle: "Semaine", icon: CalendarRange },
  { id: "mois", libelle: "Mois", icon: CalendarDays },
];

/**
 * Catalogue des ateliers à venir, en liste, semaine ou mois, avec les mêmes filtres. Le détail indique, d'après le backend, si l'apprenant peut réserver
 * (niveau, créneau, capacité…) et permet de confirmer la réservation.
 */
export default function CatalogueView() {
  const { filtres, vue, setFiltres } = useCatalogueFiltres();
  const mesReservations = useMesReservations(true);
  const nombreReservations = mesReservations.data?.length;
  const idAteliersReserves = new Set(
    (mesReservations.data ?? []).filter((reservation) => reservation.statut === "CONFIRMEE").map((reservation) => reservation.idAtelier),
  );
  const [recherche, setRecherche] = useState("");

  // Langues de l'apprenant et leurs niveaux, pour les filtres
  const langues = useLanguesDiagnostic();
  const niveauOptions = (langues.data?.find((l) => l.code === filtres.codeLangue)?.niveaux ?? []).map((n) => ({ value: n, label: n }));

  const [idAtelier, setIdAtelier] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fermerToast = useCallback(() => setToast(null), []);
  const fermer = useCallback(() => setIdAtelier(null), []);

  return (
    <div className="mx-auto max-w-7xl">
      {toast && <Toast onClose={fermerToast}>{toast}</Toast>}

      <div className="mb-6 inline-flex rounded-btn border border-border bg-surface p-1 shadow-sm" role="tablist" aria-label="Ateliers">
        <Link
          href={ROUTES.apprenant.reserverAtelier}
          role="tab"
          aria-selected="true"
          className="rounded-lg bg-primary px-5 py-3 font-semibold text-white"
        >
          Catalogue des ateliers
        </Link>
        <Link
          href={ROUTES.apprenant.ateliers}
          role="tab"
          aria-selected="false"
          className="rounded-lg px-5 py-3 font-semibold text-content-secondary hover:bg-background hover:text-content"
        >
          Mes réservations{nombreReservations !== undefined ? ` (${nombreReservations})` : ""}
        </Link>
      </div>

      <div>
        <div className="min-w-0">
          <div role="search" className="mb-5 flex flex-col gap-3">
            <label className="relative w-full">
              <span className="sr-only">Rechercher un atelier</span>
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-content-secondary" aria-hidden />
              <input
                type="search"
                value={recherche}
                onChange={(event) => setRecherche(event.target.value)}
                placeholder="Rechercher un atelier, un formateur."
                className="input h-[3.25rem] pl-11"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <FilterSelect
                icon={Globe}
                prefix="Langue :"
                label="Filtrer par langue"
                allLabel="Toutes"
                value={filtres.codeLangue}
                options={(langues.data ?? []).map(({ code, libelle }) => ({ value: code, label: libelle }))}
                onChange={(codeLangue) => setFiltres({ codeLangue, codeNiveau: null })}
              />
              <FilterSelect
                icon={GraduationCap}
                prefix="Niveau :"
                label="Filtrer par niveau requis"
                allLabel="Tous"
                value={filtres.codeNiveau}
                options={niveauOptions}
                onChange={(codeNiveau) => setFiltres({ codeNiveau })}
              />
              <FiltreDate value={filtres.aPartirDu} onChange={(aPartirDu) => setFiltres({ aPartirDu })} />
              <div role="group" aria-label="Affichage des ateliers" className="flex rounded-btn border border-border p-1 sm:ml-auto">
                {VUES.map(({ id, libelle, icon: Icon }) => (
                  <button
                    key={libelle}
                    type="button"
                    aria-pressed={vue === id}
                    onClick={() => setFiltres({ vue: id })}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-medium transition-colors ${
                      vue === id ? "bg-primary text-white" : "text-content-secondary hover:bg-background hover:text-content"
                    }`}
                  >
                    <Icon size={16} aria-hidden />
                    {libelle}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {vue ? (
            <AteliersPeriode
              vue={vue}
              jour={filtres.aPartirDu}
              codeLangue={filtres.codeLangue}
              codeNiveau={filtres.codeNiveau}
              recherche={recherche}
              idAteliersReserves={idAteliersReserves}
              onJour={(aPartirDu) => setFiltres({ aPartirDu })}
              onVoir={(a) => setIdAtelier(a.idAtelier)}
            />
          ) : (
            <ListeAteliers
              filtres={filtres}
              recherche={recherche}
              setFiltres={setFiltres}
              idAteliersReserves={idAteliersReserves}
              onVoir={(a) => setIdAtelier(a.idAtelier)}
            />
          )}
        </div>

        {idAtelier !== null && (
          <AtelierDetailPanel
            key={idAtelier}
            idAtelier={idAtelier}
            onClose={fermer}
            onReserve={(r) => setToast(`Votre place est réservée : « ${r.atelier.titre} », ${formatJourAtelier(r.atelier.dateHeure)}.`)}
          />
        )}
      </div>
    </div>
  );
}

interface ListeAteliersProps {
  filtres: CatalogueFiltres;
  recherche: string;
  setFiltres: (changements: Partial<CatalogueFiltres>) => void;
  idAteliersReserves: ReadonlySet<number>;
  onVoir: (atelier: Atelier) => void;
}

/** Vue « Liste » : ateliers à venir, paginés, du plus proche au plus lointain. */
function ListeAteliers({ filtres, recherche, setFiltres, idAteliersReserves, onVoir }: ListeAteliersProps) {
  const liste = useCatalogueAteliers(filtres);
  const data = liste.data;
  const totalPages = data ? nombreDePages(data.total, data.taille) : 1;

  // Page demandée au-delà de la dernière (lien ancien, filtre…) : retour à la dernière page
  useEffect(() => {
    if (data && !liste.isPlaceholderData && filtres.page > totalPages) setFiltres({ page: totalPages });
  }, [data, liste.isPlaceholderData, filtres.page, totalPages, setFiltres]);

  return (
    <section aria-label="Ateliers proposés" aria-busy={liste.isFetching} className="mt-6">
      {liste.isError ? (
        <div className="p-6">
          <Alert>{getErrorMessage(liste.error)}</Alert>
        </div>
      ) : !data ? (
        <div className="flex justify-center py-20 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement des ateliers" />
        </div>
      ) : data.items.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-16 text-center text-content-secondary">
          <SearchX size={36} className="text-primary" aria-hidden />
          <p className="mt-3 font-medium text-content">Aucun atelier à venir ne correspond à ces filtres.</p>
          <p className="mt-1">Essayez une autre langue, un autre niveau ou une autre date.</p>
        </div>
      ) : (
        <div className={`transition-opacity ${liste.isPlaceholderData ? "opacity-60" : ""}`}>
          <CatalogueCartes
            ateliers={data.items}
            recherche={recherche}
            idAteliersReserves={idAteliersReserves}
            onVoir={onVoir}
          />
        </div>
      )}

      {data && data.total > 0 && (
        <PaginationFooter
          data={data}
          element="atelier"
          onPage={(page) => setFiltres({ page })}
          onTaille={(taille) => setFiltres({ taille })}
        />
      )}
    </section>
  );
}
