import { Ban, FileText } from "lucide-react";
import LangueFlag from "@/components/admin/langues/LangueFlag";
import { formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import { annulationHorsDelai, peutAnnuler } from "@/lib/reservation";
import type { Reservation } from "@/types/atelier";
import ReservationStatutBadge from "./ReservationStatutBadge";

export type ActionReservation = "detail" | "annuler";

const COLONNES = ["Atelier", "Date", "Salle", "Statut"];

interface ReservationsTableProps {
  reservations: Reservation[];
  onAction: (action: ActionReservation, reservation: Reservation) => void;
}

/** Réservations de l'apprenant ; l'annulation n'est proposée que pour un atelier à venir. */
export default function ReservationsTable({ reservations, onAction }: ReservationsTableProps) {
  return (
    // Défilement horizontal du tableau seul sur petit écran
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border">
            {COLONNES.map((c) => (
              <th key={c} scope="col" className="whitespace-nowrap px-4 py-4 text-small font-semibold uppercase tracking-wide text-content-secondary">
                {c}
              </th>
            ))}
            <th scope="col" className="px-4 py-4 text-center text-small font-semibold uppercase tracking-wide text-content-secondary">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {reservations.map((r) => {
            const { atelier } = r;
            return (
              <tr key={r.idReservation} className="border-b border-border last:border-0 hover:bg-background/60">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <LangueFlag code={atelier.langue.code} size={20} />
                    <p className="font-semibold text-content">{atelier.titre}</p>
                  </div>
                  <p className="mt-1 flex items-center gap-2 pl-7 text-small text-content-secondary">
                    {nomPersonne(atelier.formateur)}
                    <span title={atelier.niveau.libelle} className="rounded-full bg-background px-2 py-0.5 font-medium text-content ring-1 ring-inset ring-border">
                      {atelier.niveau.code}
                    </span>
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="text-content">{formatJourAtelier(atelier.dateHeure).replace(/\s+\d{4}$/u, "")}</p>
                  <p className="text-small text-content-secondary">
                    {formatPlageHoraire(atelier.dateHeure, atelier.fin)}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <span className="text-content">{atelier.salle}</span>
                </td>
                <td className="px-4 py-3">
                  <ReservationStatutBadge statut={r.statut} />
                  {atelier.statut === "ANNULE" && (
                    <p className="mt-1 max-w-xs text-small text-content-secondary">
                      Atelier annulé par le centre
                      {atelier.motifAnnulation && ` : ${atelier.motifAnnulation}`}
                    </p>
                  )}
                  {annulationHorsDelai(r) && (
                    <p className="mt-1 text-small text-content-secondary">Annulation impossible à moins de 24 h</p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAction("detail", r)}
                      className="sr-only rounded-btn border border-border bg-surface px-4 py-2 text-primary focus:not-sr-only"
                      aria-label={`Détail ${atelier.titre}`}
                    >
                      <FileText size={16} aria-hidden />
                      Détail
                    </button>
                    {peutAnnuler(r) && (
                      <button
                        type="button"
                        onClick={() => onAction("annuler", r)}
                        className="rounded-btn border border-border bg-surface px-5 py-2.5 text-body font-semibold text-primary hover:bg-background"
                      >
                        <Ban size={16} className="mr-1.5 inline" aria-hidden />
                        Annuler
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
