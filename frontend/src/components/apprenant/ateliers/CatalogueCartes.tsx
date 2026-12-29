"use client";
import { CalendarDays, CalendarRange, MapPin, SearchX, UserRound } from "lucide-react";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import Avatar from "@/components/ui/Avatar";
import LangueFlag from "@/components/admin/langues/LangueFlag";
import { correspondRechercheAtelier, formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import { pluriel } from "@/lib/format";
import type { Atelier } from "@/types/atelier";

interface CatalogueCartesProps {
  ateliers: Atelier[];
  recherche: string;
  idAteliersReserves: ReadonlySet<number>;
  onVoir: (atelier: Atelier) => void;
  messageVide?: string;
}

export default function CatalogueCartes({
  ateliers,
  recherche,
  idAteliersReserves,
  onVoir,
  messageVide = "Aucun atelier ne correspond à cette recherche.",
}: CatalogueCartesProps) {
  const dateCarte = (atelier: Atelier) => formatJourAtelier(atelier.dateHeure).replace(/\s+\d{4}$/u, "");
  const visibles = ateliers.filter((atelier) => correspondRechercheAtelier(atelier, recherche));

  if (visibles.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-card border border-border bg-surface px-6 py-16 text-center text-content-secondary">
        <SearchX size={36} className="text-primary" aria-hidden />
        <p className="mt-3 font-medium text-content">{messageVide}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {visibles.map((atelier) => {
        const dejaReserve = idAteliersReserves.has(atelier.idAtelier);
        const reserveLibelle = dejaReserve
          ? "Déjà réservé"
          : atelier.statut === "OUVERT"
            ? "Réserver"
            : atelier.statut === "COMPLET"
              ? "Complet"
              : "Annulé";

        return (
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
                <span>
                  {formatPlageHoraire(atelier.dateHeure, atelier.fin)} · {atelier.duree} min
                </span>
              </li>
              <li className="flex items-center gap-2">
                <MapPin size={17} aria-hidden />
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
                <button type="button" onClick={() => onVoir(atelier)} aria-label={`Détails ${atelier.titre}`} className="btn-secondary px-3">
                  Détails
                </button>
                <button
                  type="button"
                  onClick={() => onVoir(atelier)}
                  disabled={dejaReserve || atelier.statut !== "OUVERT"}
                  aria-label={`${reserveLibelle} ${atelier.titre}`}
                  className="btn-primary px-3 disabled:bg-content-secondary"
                >
                  {reserveLibelle}
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
