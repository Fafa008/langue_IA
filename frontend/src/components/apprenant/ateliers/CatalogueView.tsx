"use client";
import { CalendarDays, CalendarRange, Globe, GraduationCap, List, Loader2, Search, SearchX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import LangueFlag from "@/components/admin/langues/LangueFlag";
import Avatar from "@/components/ui/Avatar";
import Alert from "@/components/ui/Alert";
import FilterSelect from "@/components/ui/FilterSelect";
import PaginationFooter from "@/components/ui/PaginationFooter";
import Toast from "@/components/ui/Toast";
import { useCatalogueAteliers, useCatalogueFiltres, useMesReservations } from "@/hooks/useReservations";
import { useLanguesDiagnostic } from "@/hooks/useTestDiagnostic";
import { getErrorMessage } from "@/lib/api-client";
import { correspondRechercheAtelier, formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import { pluriel } from "@/lib/format";
import { nombreDePages } from "@/lib/pagination";
import { ROUTES } from "@/lib/routes";
import type { VueCalendrier } from "@/lib/calendrier";
import type { Atelier, CatalogueFiltres } from "@/types/atelier";
import AtelierDetailPanel from "./AtelierDetailPanel";
import CalendrierAteliers from "./CalendrierAteliers";
import FiltreDate from "./FiltreDate";

const VUES: { id: VueCalendrier | null; libelle: string; icon: LucideIcon }[] = [
  { id: null, libelle: "Liste", icon: List },
  { id: "semaine", libelle: "Semaine", icon: CalendarRange },
  { id: "mois", libelle: "Mois", icon: CalendarDays },
];

/**
 * Catalogue des ateliers à venir, en liste ou en calendrier (semaine, mois), avec les mêmes filtres. Le détail indique, d'après le backend, si l'apprenant peut réserver
 * (niveau, créneau, capacité…) et permet de confirmer la réservation.
 */
export default function CatalogueView() {
  const { filtres, vue, setFiltres } = useCatalogueFiltres();
  const mesReservations = useMesReservations(true);
  const nombreReservations = mesReservations.data?.length;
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

      <div className={idAtelier !== null ? "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-6" : ""}>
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
            <CalendrierAteliers
              vue={vue}
              jour={filtres.aPartirDu}
              codeLangue={filtres.codeLangue}
              codeNiveau={filtres.codeNiveau}
              recherche={recherche}
              onJour={(aPartirDu) => setFiltres({ aPartirDu })}
              onSemaine={(aPartirDu) => setFiltres({ vue: "semaine", aPartirDu })}
              onVoir={(a) => setIdAtelier(a.idAtelier)}
            />
          ) : (
            <ListeAteliers filtres={filtres} recherche={recherche} setFiltres={setFiltres} onVoir={(a) => setIdAtelier(a.idAtelier)} />
          )}
        </div>

        {idAtelier !== null && (
          <div className="mt-6 lg:mt-0">
            <AtelierDetailPanel
              key={idAtelier}
              idAtelier={idAtelier}
              onClose={fermer}
              onReserve={(r) => setToast(`Votre place est réservée : « ${r.atelier.titre} », ${formatJourAtelier(r.atelier.dateHeure)}.`)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

interface ListeAteliersProps {
  filtres: CatalogueFiltres;
  recherche: string;
  setFiltres: (changements: Partial<CatalogueFiltres>) => void;
  onVoir: (atelier: Atelier) => void;
}

/** Vue « Liste » : ateliers à venir, paginés, du plus proche au plus lointain. */
function ListeAteliers({ filtres, recherche, setFiltres, onVoir }: ListeAteliersProps) {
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
          <CatalogueCartes ateliers={data.items} recherche={recherche} onVoir={onVoir} />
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

function CatalogueCartes({ ateliers, recherche, onVoir }: { ateliers: Atelier[]; recherche: string; onVoir: (atelier: Atelier) => void }) {
  const dateCarte = (atelier: Atelier) => formatJourAtelier(atelier.dateHeure).replace(/\s+\d{4}$/u, "");
  const visibles = ateliers.filter((atelier) => correspondRechercheAtelier(atelier, recherche));

  if (visibles.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-card border border-border bg-surface px-6 py-16 text-center text-content-secondary">
        <SearchX size={36} className="text-primary" aria-hidden />
        <p className="mt-3 font-medium text-content">Aucun atelier ne correspond à cette recherche.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {visibles.map((atelier) => (
        <article key={atelier.idAtelier} className="flex min-h-[19rem] flex-col rounded-card border border-border bg-surface p-5 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 font-semibold text-primary">
              <LangueFlag code={atelier.langue.code} size={22} />
              <span>{atelier.langue.libelle}</span>
              <span>·</span>
              <span>{atelier.niveau.code}</span>
            </div>
            <AtelierStatutBadge statut={atelier.statut} />
          </div>
          <h2 className="mt-4 text-h3 text-content">{atelier.titre}</h2>
          <p className="mt-2 line-clamp-2 text-body text-content-secondary">{atelier.description}</p>

          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-3 text-body text-content-secondary">
            <li className="flex items-center gap-2">
              <CalendarDays size={17} aria-hidden />
              <span>{dateCarte(atelier)}</span>
            </li>
            <li className="flex items-center gap-2">
              <CalendarRange size={17} aria-hidden />
              <span>{formatPlageHoraire(atelier.dateHeure, atelier.fin)} · {atelier.duree} min</span>
            </li>
            <li className="flex items-center gap-2">
              <Globe size={17} aria-hidden />
              <span>{atelier.salle}</span>
            </li>
            <li className="flex min-w-0 items-center gap-2">
              <Avatar prenom={atelier.formateur.prenom} nom={atelier.formateur.nom} size={18} />
              <span className="truncate">{nomPersonne(atelier.formateur)}</span>
            </li>
          </ul>

          <div className="mt-auto pt-5">
            {atelier.statut === "OUVERT" ? (
              <>
                <p className="mb-2 flex items-center justify-between text-small text-content-secondary">
                  <span>{atelier.inscrits}/{atelier.capaciteMax} places</span>
                  <span>{pluriel(atelier.placesRestantes, "restante")}</span>
                </p>
                <div
                  role="meter"
                  aria-label="Places occupées"
                  aria-valuemin={0}
                  aria-valuemax={atelier.capaciteMax}
                  aria-valuenow={atelier.inscrits}
                  className="mb-3 h-1.5 overflow-hidden rounded-full bg-border"
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(atelier.inscrits / atelier.capaciteMax) * 100}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="mb-3 min-h-4" />
            )}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => onVoir(atelier)} className="btn-secondary px-3">
                Détails
              </button>
              <button
                type="button"
                onClick={() => onVoir(atelier)}
                disabled={atelier.statut !== "OUVERT"}
                aria-label={atelier.statut === "OUVERT" ? `Voir et réserver ${atelier.titre}` : `Voir le détail ${atelier.titre}`}
                className="btn-primary px-3 disabled:bg-content-secondary"
              >
                {atelier.statut === "OUVERT" ? "Réserver" : atelier.statut === "COMPLET" ? "Complet" : "Annulé"}
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
