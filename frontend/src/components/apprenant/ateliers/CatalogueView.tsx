"use client";
import { ArrowLeft, CalendarDays, CalendarPlus, CalendarRange, Eye, Globe, GraduationCap, List, Loader2, SearchX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import ActionsLigne from "@/components/ui/ActionsLigne";
import Alert from "@/components/ui/Alert";
import Avatar from "@/components/ui/Avatar";
import FilterSelect from "@/components/ui/FilterSelect";
import PaginationFooter from "@/components/ui/PaginationFooter";
import Toast from "@/components/ui/Toast";
import { useCatalogueAteliers, useCatalogueFiltres } from "@/hooks/useReservations";
import { useLanguesDiagnostic } from "@/hooks/useTestDiagnostic";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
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

  // Langues de l'apprenant et leurs niveaux, pour les filtres
  const langues = useLanguesDiagnostic();
  const langueOptions = (langues.data ?? []).map((l) => ({ value: l.code, label: l.libelle }));
  const niveauOptions = (langues.data?.find((l) => l.code === filtres.codeLangue)?.niveaux ?? []).map((n) => ({ value: n, label: n }));

  const [idAtelier, setIdAtelier] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fermerToast = useCallback(() => setToast(null), []);
  const fermer = useCallback(() => setIdAtelier(null), []);

  return (
    <div className="mx-auto max-w-7xl">
      {toast && <Toast onClose={fermerToast}>{toast}</Toast>}

      <Link href={ROUTES.apprenant.ateliers} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
        <ArrowLeft size={18} aria-hidden />
        Mes ateliers
      </Link>
      <div className="mb-6 mt-4 flex items-start gap-4">
        <CalendarPlus size={36} className="mt-1 shrink-0 text-primary" aria-hidden />
        <div>
          <h1>Réserver un atelier</h1>
          <p className="mt-1 text-base text-content-secondary">
            Ateliers de conversation en petit groupe, en présentiel. Heures d&apos;Antananarivo.
          </p>
        </div>
      </div>

      <div className={idAtelier !== null ? "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-6" : ""}>
        <div className="min-w-0">
          <div role="search" className="card flex flex-col gap-3 p-4 sm:p-5 md:flex-row md:flex-wrap md:items-center">
            <FilterSelect
              icon={Globe}
              prefix="Langue :"
              label="Filtrer par langue"
              allLabel="Toutes"
              value={filtres.codeLangue}
              options={langueOptions}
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
            <div role="group" aria-label="Affichage des ateliers" className="flex rounded-btn border border-border p-1 2xl:ml-auto">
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

          {vue ? (
            <CalendrierAteliers
              vue={vue}
              jour={filtres.aPartirDu}
              codeLangue={filtres.codeLangue}
              codeNiveau={filtres.codeNiveau}
              onJour={(aPartirDu) => setFiltres({ aPartirDu })}
              onSemaine={(aPartirDu) => setFiltres({ vue: "semaine", aPartirDu })}
              onVoir={(a) => setIdAtelier(a.idAtelier)}
            />
          ) : (
            <ListeAteliers filtres={filtres} setFiltres={setFiltres} onVoir={(a) => setIdAtelier(a.idAtelier)} />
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
  setFiltres: (changements: Partial<CatalogueFiltres>) => void;
  onVoir: (atelier: Atelier) => void;
}

/** Vue « Liste » : ateliers à venir, paginés, du plus proche au plus lointain. */
function ListeAteliers({ filtres, setFiltres, onVoir }: ListeAteliersProps) {
  const liste = useCatalogueAteliers(filtres);
  const data = liste.data;
  const totalPages = data ? nombreDePages(data.total, data.taille) : 1;

  // Page demandée au-delà de la dernière (lien ancien, filtre…) : retour à la dernière page
  useEffect(() => {
    if (data && !liste.isPlaceholderData && filtres.page > totalPages) setFiltres({ page: totalPages });
  }, [data, liste.isPlaceholderData, filtres.page, totalPages, setFiltres]);

  return (
    <section aria-label="Ateliers proposés" aria-busy={liste.isFetching} className="card mt-6 p-0">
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
          <CatalogueTable ateliers={data.items} onVoir={onVoir} />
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

const COLONNES = ["Atelier", "Date et heure", "Formateur", "Disponibilité"];

function CatalogueTable({ ateliers, onVoir }: { ateliers: Atelier[]; onVoir: (atelier: Atelier) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[52rem] text-left">
        <thead>
          <tr className="border-b border-border">
            {COLONNES.map((c) => (
              <th key={c} scope="col" className="whitespace-nowrap px-4 py-4 font-semibold text-content">
                {c}
              </th>
            ))}
            <th scope="col" className="px-4 py-4 text-center font-semibold text-content">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {ateliers.map((a) => (
            <tr key={a.idAtelier} className="border-b border-border last:border-0 hover:bg-background/60">
              <td className="px-4 py-3">
                <p className="font-semibold text-content">{a.titre}</p>
                <p className="mt-0.5 flex items-center gap-2 text-small text-content-secondary">
                  {a.langue.libelle}
                  <span title={a.niveau.libelle} className="rounded-full bg-background px-2 py-0.5 font-medium text-content ring-1 ring-inset ring-border">
                    {a.niveau.code}
                  </span>
                </p>
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                <p className="text-content">{formatJourAtelier(a.dateHeure)}</p>
                <p className="text-small text-content-secondary">
                  {formatPlageHoraire(a.dateHeure, a.fin)} ({a.duree} min) · {a.salle}
                </p>
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Avatar prenom={a.formateur.prenom} nom={a.formateur.nom} size={32} />
                  <span className="whitespace-nowrap text-content">{nomPersonne(a.formateur)}</span>
                </div>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-content">
                <AtelierStatutBadge statut={a.statut} />
                {a.statut === "OUVERT" && (
                  <p className="mt-1 text-small text-content-secondary">
                    {pluriel(a.placesRestantes, "place")} sur {a.capaciteMax}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                <ActionsLigne
                  label={`Actions pour l'atelier ${a.titre}`}
                  actions={[{ label: a.statut === "OUVERT" ? "Voir et réserver" : "Voir le détail", icon: Eye, onSelect: () => onVoir(a) }]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
