"use client";
import { CalendarX, Loader2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import Alert from "@/components/ui/Alert";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Toast from "@/components/ui/Toast";
import { useAnnulerReservation, useMesReservations } from "@/hooks/useReservations";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier, formatPlageHoraire } from "@/lib/atelier";
import { historique } from "@/lib/reservation";
import { ROUTES } from "@/lib/routes";
import type { Reservation } from "@/types/atelier";
import AtelierDetailPanel from "./AtelierDetailPanel";
import ReservationsTable, { type ActionReservation } from "./ReservationsTable";

type Onglet = "a-venir" | "historique";
type ActionEnCours = { type: ActionReservation; reservation: Reservation } | null;

const ONGLETS: { id: Onglet; libelle: string }[] = [
  { id: "a-venir", libelle: "À venir" },
  { id: "historique", libelle: "Historique" },
];

/** « Mes ateliers » : réservations à venir et historique (ateliers passés, réservations annulées). */
export default function MesAteliersView() {
  const [onglet, setOnglet] = useState<Onglet>("a-venir");
  const aVenir = useMesReservations(true);
  const toutes = useMesReservations(false);
  const listes = { "a-venir": aVenir.data, historique: toutes.data && historique(toutes.data) };
  const requete = onglet === "a-venir" ? aVenir : toutes;
  const reservations = listes[onglet];

  const [action, setAction] = useState<ActionEnCours>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fermerToast = useCallback(() => setToast(null), []);
  const fermer = useCallback(() => setAction(null), []);
  const annuler = useAnnulerReservation();

  function ouvrir(type: ActionReservation, reservation: Reservation) {
    annuler.reset();
    setAction({ type, reservation });
  }

  return (
    <div className="mx-auto max-w-7xl">
      {toast && <Toast onClose={fermerToast}>{toast}</Toast>}

      <div className="mb-6 inline-flex rounded-btn border border-border bg-surface p-1 shadow-sm" role="tablist" aria-label="Ateliers">
        <Link
          href={ROUTES.apprenant.reserverAtelier}
          role="tab"
          aria-selected="false"
          className="rounded-lg px-5 py-3 font-semibold text-content-secondary hover:bg-background hover:text-content"
        >
          Catalogue des ateliers
        </Link>
        <Link
          href={ROUTES.apprenant.ateliers}
          role="tab"
          aria-selected="true"
          className="rounded-lg bg-primary px-5 py-3 font-semibold text-white"
        >
          Mes réservations{reservations !== undefined ? ` (${reservations.length})` : ""}
        </Link>
      </div>

      <div role="tablist" aria-label="Mes réservations" className="sr-only focus-within:not-sr-only">
        {ONGLETS.map(({ id, libelle }) => {
          const actif = onglet === id;
          const nombre = listes[id]?.length;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`onglet-${id}`}
              aria-selected={actif}
              aria-controls="panneau-reservations"
              onClick={() => setOnglet(id)}
              className={`-mb-px border-b-2 px-1 pb-3 font-semibold transition-colors ${
                actif ? "border-primary text-primary" : "border-transparent text-content-secondary hover:text-content"
              }`}
            >
              {libelle}
              {nombre !== undefined && ` (${nombre})`}
            </button>
          );
        })}
      </div>

      <div className={action?.type === "detail" ? "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-6" : ""}>
        <section
          id="panneau-reservations"
          role="tabpanel"
          aria-labelledby={`onglet-${onglet}`}
          aria-busy={requete.isFetching}
          className="card mt-6 min-w-0 p-0"
        >
          {requete.isError ? (
            <div className="p-6">
              <Alert>{getErrorMessage(requete.error)}</Alert>
            </div>
          ) : !reservations ? (
            <div className="flex justify-center py-20 text-content-secondary">
              <Loader2 className="animate-spin" aria-label="Chargement de vos réservations" />
            </div>
          ) : reservations.length === 0 ? (
            <ListeVide onglet={onglet} />
          ) : (
            <ReservationsTable reservations={reservations} onAction={ouvrir} />
          )}
        </section>

        {action?.type === "detail" && (
          <div className="mt-6">
            <AtelierDetailPanel key={action.reservation.idAtelier} idAtelier={action.reservation.idAtelier} onClose={fermer} />
          </div>
        )}
      </div>

      {action?.type === "annuler" && (
        <ConfirmDialog
          title="Annuler la réservation ?"
          description={<DescriptionAnnulation reservation={action.reservation} />}
          confirmLabel="Annuler la réservation"
          pending={annuler.isPending}
          error={annuler.isError ? getErrorMessage(annuler.error) : null}
          onClose={fermer}
          onConfirm={() =>
            annuler.mutate(action.reservation.idReservation, {
              onSuccess: ({ quotaRestitue }) => {
                setAction(null);
                let message = "Réservation annulée.";
                if (quotaRestitue === true) {
                  message = "Réservation annulée. L'atelier vous est recrédité sur votre abonnement.";
                } else if (quotaRestitue === false) {
                  message = "Réservation annulée. L'atelier reste décompté de votre abonnement (annulation à moins de 24 h).";
                }
                setToast(message);
              },
            })
          }
        />
      )}
    </div>
  );
}

function ListeVide({ onglet }: { onglet: Onglet }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center text-content-secondary">
      <CalendarX size={36} className="text-primary" aria-hidden />
      <p className="mt-3 font-medium text-content">
        {onglet === "a-venir" ? "Vous n'avez aucun atelier à venir." : "Aucun atelier passé ou annulé."}
      </p>
      {onglet === "a-venir" && (
        <Link href={ROUTES.apprenant.reserverAtelier} className="mt-2 font-semibold text-primary hover:underline">
          Voir les ateliers proposés
        </Link>
      )}
    </div>
  );
}

/** Affiche le récapitulatif avant confirmation, sans présumer du rattachement à un abonnement. */
function DescriptionAnnulation({ reservation }: { reservation: Reservation }) {
  const { atelier } = reservation;
  return (
    <>
      <strong className="text-content">{atelier.titre}</strong>, {formatJourAtelier(atelier.dateHeure)} (
      {formatPlageHoraire(atelier.dateHeure, atelier.fin)}). Confirmez-vous l&apos;annulation ?
    </>
  );
}
