"use client";

import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useDesactiverFormule, useReactiverFormule } from "@/hooks/useAdminFormules";
import { messageErreurFormule } from "@/lib/formule";
import type { FormuleAdmin } from "@/types/formule";
import type { ActionFormule } from "./FormuleCarte";

interface FormuleStatutDialogProps {
  formule: FormuleAdmin;
  action: ActionFormule;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Confirmation de désactivation ou de réactivation d'une formule, avec gestion du chargement et des erreurs. */
export default function FormuleStatutDialog({ formule, action, onClose, onDone }: FormuleStatutDialogProps) {
  const desactiver = useDesactiverFormule();
  const reactiver = useReactiverFormule();
  const mutation = action === "desactiver" ? desactiver : reactiver;
  const desactivation = action === "desactiver";

  function confirmer() {
    if (desactivation) {
      desactiver.mutate(formule.idFormule, {
        onSuccess: (f) => onDone(`La formule « ${f.libelle} » a été désactivée.`),
      });
    } else {
      reactiver.mutate(formule.idFormule, {
        onSuccess: (f) => onDone(`La formule « ${f.libelle} » a été réactivée.`),
      });
    }
  }

  return (
    <ConfirmDialog
      title={desactivation ? "Désactiver la formule ?" : "Réactiver la formule ?"}
      description={
        desactivation ? (
          <>
            <strong className="text-content">{formule.libelle}</strong> ne sera plus proposée au catalogue ni acceptée à
            l&apos;inscription. Les abonnements déjà souscrits conservent leurs quotas et leur formule, et la formule
            pourra être réactivée à tout moment.
          </>
        ) : (
          <>
            <strong className="text-content">{formule.libelle}</strong> redeviendra proposée au catalogue et pourra de
            nouveau être choisie à l&apos;inscription.
          </>
        )
      }
      confirmLabel={desactivation ? "Désactiver la formule" : "Réactiver la formule"}
      onConfirm={confirmer}
      onClose={onClose}
      pending={mutation.isPending}
      error={mutation.isError ? messageErreurFormule(mutation.error) : null}
    />
  );
}
