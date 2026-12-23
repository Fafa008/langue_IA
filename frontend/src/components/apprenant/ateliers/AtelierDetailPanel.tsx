"use client";
import { ArrowRight, CalendarDays, Clock3, Loader2, MapPin, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import LangueFlag from "@/components/admin/langues/LangueFlag";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import { useDetailAtelier, useReserverAtelier } from "@/hooks/useReservations";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import { raisonNonReservable } from "@/lib/reservation";
import { ROUTES } from "@/lib/routes";
import type { AtelierDetail, Reservation } from "@/types/atelier";
import ReservationStatutBadge from "./ReservationStatutBadge";

interface AtelierDetailPanelProps {
  idAtelier: number;
  onClose: () => void;
  /** Réservation confirmée depuis ce panneau. */
  onReserve?: (reservation: Reservation) => void;
}

/**
 * Détail d'un atelier pour l'apprenant. Le backend indique s'il peut le réserver ; sinon, la raison est expliquée
 * (avec un lien vers le test de positionnement quand son niveau dans la langue est inconnu).
 */
export default function AtelierDetailPanel({ idAtelier, onClose, onReserve }: AtelierDetailPanelProps) {
  const detail = useDetailAtelier(idAtelier);
  const reserver = useReserverAtelier();
  const refus = reserver.isError ? getErrorMessage(reserver.error) : null;
  const atelier = detail.data;

  return (
    <Dialog
      title={atelier?.titre ?? "Détail de l'atelier"}
      description={
        atelier && (
          <div className="flex items-center gap-2 font-medium text-content">
            <LangueFlag code={atelier.langue.code} size={22} />
            <span>
              {atelier.langue.libelle} · Niveau {atelier.niveau.code} requis
            </span>
            <AtelierStatutBadge statut={atelier.statut} />
          </div>
        )
      }
      onClose={onClose}
      locked={reserver.isPending}
    >
      {!atelier ? (
        // Une relecture qui échoue ne fait pas disparaître une fiche déjà affichée
        detail.isError ? (
          <Alert className="mt-4">{getErrorMessage(detail.error)}</Alert>
        ) : (
          <div className="flex justify-center py-10 text-content-secondary">
            <Loader2 className="animate-spin" aria-label="Chargement de l'atelier" />
          </div>
        )
      ) : (
        <>
          <p className="mt-3 whitespace-pre-line text-content-secondary">{atelier.description}</p>
          <Informations atelier={atelier} />
          {refus && <Alert className="mt-4">{refus}</Alert>}
          {!refus && !reserver.isSuccess && atelier.reservable && !atelier.maReservation && (
            <Alert variant="success" className="mt-4">
              Vous pouvez réserver cet atelier. Confirmez pour enregistrer votre place.
            </Alert>
          )}
          <Reservabilite atelier={atelier} refus={refus} />
          {(atelier.reservable || atelier.maReservation) && (
            <p className="mt-4 flex items-start gap-2 text-small text-content-secondary">
              <CalendarDays size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
              <span>
                Après réservation, l’annulation est possible jusqu’à 24 h avant l’atelier depuis{" "}
                <Link href={ROUTES.apprenant.ateliers} className="font-semibold text-primary hover:underline">
                  Mes réservations
                </Link>
                .
              </span>
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={onClose} disabled={reserver.isPending}>
              Fermer
            </Button>
            {atelier.reservable && !atelier.maReservation && !reserver.isSuccess && (
              <Button
                type="button"
                loading={reserver.isPending}
                onClick={() => reserver.mutate(idAtelier, { onSuccess: onReserve })}
              >
                {!reserver.isPending && <ArrowRight size={18} aria-hidden />}
                Confirmer la réservation
              </Button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}

function Informations({ atelier }: { atelier: AtelierDetail }) {
  const lignes = [
    { terme: "Date", valeur: formatJourAtelier(atelier.dateHeure), Icon: CalendarDays },
    { terme: "Horaire et durée", valeur: `${formatPlageHoraire(atelier.dateHeure, atelier.fin)} · ${atelier.duree} min`, Icon: Clock3 },
    { terme: "Lieu", valeur: atelier.salle, Icon: MapPin },
    { terme: "Formateur", valeur: nomPersonne(atelier.formateur), Icon: UserRound },
  ];
  return (
    <div className="mt-5 rounded-card bg-primary/5 p-4">
      <dl className="grid grid-cols-2 gap-3">
        {lignes.map(({ terme, valeur, Icon }) => (
          <div key={terme} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-small font-medium text-content">
              <Icon size={16} aria-hidden />
              {terme}
            </dt>
            <dd className="mt-1 break-words font-medium text-content">{valeur}</dd>
          </div>
        ))}
      </dl>
      {atelier.statut !== "ANNULE" && (
        <div className="mt-3 border-t border-border/70 pt-3">
          <dl>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-1.5 text-small font-medium text-content">
                <UsersRound size={16} aria-hidden />
                Places restantes
              </dt>
              <dd className="text-right font-semibold text-content">
                {atelier.placesRestantes} sur {atelier.capaciteMax}
              </dd>
            </div>
          </dl>
          <p className="mt-1 text-right text-small text-content">
            {atelier.inscrits}/{atelier.capaciteMax} inscrits
          </p>
          <div
            role="meter"
            aria-label="Places occupées"
            aria-valuemin={0}
            aria-valuemax={atelier.capaciteMax}
            aria-valuenow={atelier.inscrits}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${(atelier.inscrits / atelier.capaciteMax) * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface ReservabiliteProps {
  atelier: AtelierDetail;
  /** Refus affiché juste au-dessus : la même raison n'est pas répétée. */
  refus: string | null;
}

/** Sa réservation ou la raison pour laquelle il ne peut pas réserver. */
function Reservabilite({ atelier, refus }: ReservabiliteProps) {
  if (atelier.maReservation) {
    return (
      <p className="mt-6 flex items-center gap-2 text-content">
        Votre réservation : <ReservationStatutBadge statut={atelier.maReservation.statut} />
      </p>
    );
  }
  if (atelier.reservable) return null;
  const raison = raisonNonReservable(atelier.raisonNonReservable ?? "");
  if (raison.message === refus && !raison.action && !atelier.motifAnnulation) return null;
  return (
    <div className="mt-6 rounded-btn border border-border bg-background px-4 py-3 text-content">
      <p>{raison.message}</p>
      {atelier.motifAnnulation && <p className="mt-1 text-content-secondary">Motif : {atelier.motifAnnulation}</p>}
      {raison.action && (
        <Link href={raison.action.href} className="mt-2 inline-block font-semibold text-primary hover:underline">
          {raison.action.libelle}
        </Link>
      )}
    </div>
  );
}
