"use client";
import { CalendarCheck, CalendarDays, Loader2 } from "lucide-react";
import Link from "next/link";
import AtelierStatutBadge from "@/components/ateliers/AtelierStatutBadge";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import SidePanel from "@/components/ui/SidePanel";
import { useDetailAtelier, useReserverAtelier } from "@/hooks/useReservations";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier, formatPlageHoraire, nomPersonne } from "@/lib/atelier";
import { raisonNonReservable } from "@/lib/reservation";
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

  return (
    <SidePanel title="Détail de l'atelier" icon={CalendarDays} onClose={onClose} locked={reserver.isPending}>
      {!detail.data ? (
        // Une relecture qui échoue ne fait pas disparaître une fiche déjà affichée
        detail.isError ? (
          <Alert>{getErrorMessage(detail.error)}</Alert>
        ) : (
          <div className="flex justify-center py-10 text-content-secondary">
            <Loader2 className="animate-spin" aria-label="Chargement de l'atelier" />
          </div>
        )
      ) : (
        <>
          <Informations atelier={detail.data} />
          {refus && <Alert className="mt-4">{refus}</Alert>}
          <Reservabilite
            atelier={detail.data}
            refus={refus}
            pending={reserver.isPending}
            onReserver={() => reserver.mutate(idAtelier, { onSuccess: onReserve })}
          />
        </>
      )}
    </SidePanel>
  );
}

function Informations({ atelier }: { atelier: AtelierDetail }) {
  const lignes: [string, string][] = [
    ["Date", formatJourAtelier(atelier.dateHeure)],
    ["Horaire", `${formatPlageHoraire(atelier.dateHeure, atelier.fin)} (heure d'Antananarivo)`],
    ["Durée", `${atelier.duree} min`],
    ["Lieu", atelier.salle],
    ["Langue", atelier.langue.libelle],
    ["Niveau requis", `${atelier.niveau.code} – ${atelier.niveau.libelle}`],
    ["Formateur", nomPersonne(atelier.formateur)],
  ];
  // Un atelier annulé n'a plus de places à proposer
  if (atelier.statut !== "ANNULE") {
    lignes.push(["Places restantes", `${atelier.placesRestantes} sur ${atelier.capaciteMax}`]);
  }
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-h4 font-semibold text-content">{atelier.titre}</h3>
        <AtelierStatutBadge statut={atelier.statut} />
      </div>
      <p className="mt-2 whitespace-pre-line text-content-secondary">{atelier.description}</p>
      <dl className="mt-4 divide-y divide-border rounded-btn border border-border">
        {lignes.map(([terme, valeur]) => (
          <div key={terme} className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="text-content-secondary">{terme}</dt>
            <dd className="text-right font-medium text-content">{valeur}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

interface ReservabiliteProps {
  atelier: AtelierDetail;
  /** Refus affiché juste au-dessus : la même raison n'est pas répétée. */
  refus: string | null;
  pending: boolean;
  onReserver: () => void;
}

/** Sa réservation, le bouton de réservation, ou la raison pour laquelle il ne peut pas réserver. */
function Reservabilite({ atelier, refus, pending, onReserver }: ReservabiliteProps) {
  if (atelier.maReservation) {
    return (
      <p className="mt-6 flex items-center gap-2 text-content">
        Votre réservation : <ReservationStatutBadge statut={atelier.maReservation.statut} />
      </p>
    );
  }
  if (atelier.reservable) {
    return (
      <Button type="button" className="mt-6 w-full" loading={pending} onClick={onReserver}>
        {!pending && <CalendarCheck size={18} aria-hidden />}
        Réserver ma place
      </Button>
    );
  }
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
