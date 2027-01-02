"use client";

import { Crown, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useMonAbonnement } from "@/hooks/useFacturation";
import { CLASSES_STATUT_ABONNEMENT } from "@/lib/abonnement";
import { formatDateCourte } from "@/lib/date";
import { formatAriary, pluriel } from "@/lib/format";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import { ROUTES } from "@/lib/routes";

/** Abonnement courant de l'apprenant : formule, période, quotas et statut lisible. */
export default function CarteAbonnement() {
  const { data: abonnement } = useMonAbonnement();
  if (!abonnement) return null;

  const { formule } = abonnement;

  return (
    <section aria-labelledby="titre-mon-abonnement" className="card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Crown size={22} className="text-primary" aria-hidden />
          <h2 id="titre-mon-abonnement" className="text-h3 text-primary">
            Mon abonnement
          </h2>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-small font-semibold ${
            CLASSES_STATUT_ABONNEMENT[abonnement.statut]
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
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={ROUTES.apprenant.abonnement} className="btn-secondary px-4 py-2">
          <Crown size={17} aria-hidden />
          Détail et quotas
        </Link>
        <Link href={ROUTES.apprenant.factures} className="btn-secondary px-4 py-2">
          <ReceiptText size={17} aria-hidden />
          Mes factures
        </Link>
      </div>
    </section>
  );
}
