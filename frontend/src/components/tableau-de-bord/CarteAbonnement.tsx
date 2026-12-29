"use client";

import { BadgeCheck } from "lucide-react";
import { useMonAbonnement } from "@/hooks/useFacturation";
import { formatDateCourte } from "@/lib/date";
import { formatAriary, pluriel } from "@/lib/format";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import type { StatutAbonnement } from "@/types/abonnement";

const TONS_STATUT: Record<StatutAbonnement, string> = {
  ACTIF: "bg-success/10 text-success-dark",
  EN_ATTENTE: "bg-warning/10 text-warning-dark",
  SUSPENDU: "bg-error/10 text-error-dark",
  EXPIRE: "bg-background text-content-secondary",
};

/** Abonnement courant de l'apprenant : formule, période, quotas et statut lisible. */
export default function CarteAbonnement() {
  const { data: abonnement } = useMonAbonnement();
  if (!abonnement) return null;

  const { formule } = abonnement;

  return (
    <section aria-labelledby="titre-mon-abonnement" className="card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <BadgeCheck size={22} className="text-primary" aria-hidden />
          <h2 id="titre-mon-abonnement" className="text-h3 text-primary">
            Mon abonnement
          </h2>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-small font-semibold ${
            TONS_STATUT[abonnement.statut]
          }`}
        >
          {STATUT_ABONNEMENT_LABELS[abonnement.statut]}
        </span>
      </div>
      <p className="mt-3 font-semibold text-content">Formule {formule.libelle}</p>
      <p className="mt-1 text-small text-content-secondary">
        Du {formatDateCourte(abonnement.dateDebut)} au {formatDateCourte(abonnement.dateFin)} ·{" "}
        {formatAriary(formule.prixMensuel)} / mois
      </p>
      <p className="mt-2 text-small text-content-secondary">
        {abonnement.quotaHeures} h de cours incluses · {pluriel(abonnement.quotaAteliers, "atelier")}
      </p>
    </section>
  );
}
