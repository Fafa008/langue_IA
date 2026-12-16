"use client";
import { useState } from "react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import FormField from "@/components/ui/FormField";
import { useAnnulerAtelier } from "@/hooks/useAteliers";
import { getErrorMessage } from "@/lib/api-client";
import { formatJourAtelier } from "@/lib/atelier";
import type { Atelier } from "@/types/atelier";

/** Bornes appliquées par le backend (422 au-delà). */
const MOTIF_MIN = 5;
const MOTIF_MAX = 500;

interface AnnulerAtelierDialogProps {
  atelier: Atelier;
  onClose: () => void;
  onAnnule: (atelier: Atelier) => void;
}

/** Confirmation de l'annulation d'un atelier, avec la raison transmise aux inscrits (US60). */
export default function AnnulerAtelierDialog({ atelier, onClose, onAnnule }: AnnulerAtelierDialogProps) {
  const annuler = useAnnulerAtelier();
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string>();

  function confirmer() {
    const saisi = motif.trim();
    if (saisi.length < MOTIF_MIN) {
      setErreur(`Indiquez la raison de l'annulation (${MOTIF_MIN} caractères au moins).`);
      return;
    }
    annuler.mutate({ idAtelier: atelier.idAtelier, motif: saisi }, { onSuccess: onAnnule });
  }

  return (
    <ConfirmDialog
      title="Annuler l'atelier ?"
      description={
        <>
          <strong className="text-content">{atelier.titre}</strong> ({formatJourAtelier(atelier.dateHeure)}) sera annulé
          définitivement. {messageInscrits(atelier.inscrits)}
        </>
      }
      confirmLabel="Annuler l'atelier"
      pending={annuler.isPending}
      error={annuler.isError ? getErrorMessage(annuler.error) : null}
      onClose={onClose}
      onConfirm={confirmer}
    >
      <FormField id="motif-annulation" label="Motif de l'annulation *" error={erreur} hint="Visible par les apprenants inscrits.">
        {({ invalid, ...controle }) => (
          <textarea
            {...controle}
            aria-invalid={invalid}
            rows={3}
            maxLength={MOTIF_MAX}
            value={motif}
            disabled={annuler.isPending}
            onChange={(e) => {
              setMotif(e.target.value);
              setErreur(undefined);
            }}
            className={`input resize-y ${invalid ? "input-error" : ""}`}
          />
        )}
      </FormField>
    </ConfirmDialog>
  );
}

/** Conséquence de l'annulation pour les inscrits. */
function messageInscrits(inscrits: number): string {
  if (inscrits === 0) return "Aucun apprenant n'est inscrit.";
  if (inscrits === 1) return "La réservation confirmée sera annulée et l'apprenant prévenu par e-mail.";
  return `Les ${inscrits} réservations confirmées seront annulées et les apprenants prévenus par e-mail.`;
}
