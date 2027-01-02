"use client";

import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useReactiverAbonnement, useSuspendreAbonnement } from "@/hooks/useAdminAbonnements";
import { messageErreurAbonnement } from "@/lib/abonnement";
import { formatDateCourte } from "@/lib/date";
import type { AbonnementAdmin } from "@/types/abonnement";
import type { ActionAbonnement } from "./AdminAbonnementsTable";

interface AbonnementActionDialogProps {
  abonnement: AbonnementAdmin;
  action: ActionAbonnement;
  nomApprenant: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Confirmation de suspension ou de réactivation d'un abonnement, avec gestion du chargement et des refus serveur. */
export default function AbonnementActionDialog({
  abonnement,
  action,
  nomApprenant,
  onClose,
  onDone,
}: AbonnementActionDialogProps) {
  const suspendre = useSuspendreAbonnement();
  const reactiver = useReactiverAbonnement();
  const mutation = action === "suspendre" ? suspendre : reactiver;
  const suspend = action === "suspendre";

  function confirmer() {
    if (suspend) {
      suspendre.mutate(abonnement.idAbonnement, {
        onSuccess: () => onDone(`L'abonnement de ${nomApprenant} a été suspendu.`),
      });
    } else {
      reactiver.mutate(abonnement.idAbonnement, {
        onSuccess: () => onDone(`L'abonnement de ${nomApprenant} a été réactivé.`),
      });
    }
  }

  return (
    <ConfirmDialog
      title={suspend ? "Suspendre l'abonnement ?" : "Réactiver l'abonnement ?"}
      description={
        <>
          <strong className="text-content">{nomApprenant}</strong> — formule {abonnement.formule.libelle}, du{" "}
          {formatDateCourte(abonnement.dateDebut)} au {formatDateCourte(abonnement.dateFin)}.
          {suspend
            ? " Les quotas sont gelés pendant la suspension ; les réservations existantes restent inchangées et l'abonnement pourra être réactivé."
            : " Les quotas redeviennent disponibles immédiatement. La date de fin reste inchangée (aucune prolongation)."}
        </>
      }
      confirmLabel={suspend ? "Suspendre l'abonnement" : "Réactiver l'abonnement"}
      onConfirm={confirmer}
      onClose={onClose}
      pending={mutation.isPending}
      error={mutation.isError ? messageErreurAbonnement(mutation.error) : null}
    />
  );
}
