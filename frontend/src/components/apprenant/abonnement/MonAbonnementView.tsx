"use client";

import { CalendarDays, Clock, Crown, Loader2, ReceiptText, UsersRound } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import { useMonAbonnement } from "@/hooks/useFacturation";
import { CLASSES_STATUT_ABONNEMENT, formaterAteliers, formaterHeures } from "@/lib/abonnement";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { formatDateCourte } from "@/lib/date";
import { formatAriary } from "@/lib/format";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import { ROUTES } from "@/lib/routes";
import type { Abonnement, StatutAbonnement } from "@/types/abonnement";
import JaugeQuota from "./JaugeQuota";

const MESSAGES_STATUT: Record<Exclude<StatutAbonnement, "ACTIF">, string> = {
  EN_ATTENTE:
    "Votre abonnement est en attente de paiement. Ses quotas seront disponibles une fois le paiement validé.",
  SUSPENDU:
    "Votre abonnement est suspendu. Les quotas sont gelés jusqu'à la régularisation de votre paiement.",
  EXPIRE: "Votre abonnement est expiré. Ses quotas ne sont plus disponibles.",
};

/** Page « Mon abonnement » (US178) : formule, statut réel, période, quotas et consommation. */
export default function MonAbonnementView() {
  const requete = useMonAbonnement();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center gap-2">
        <Crown size={26} className="text-primary" aria-hidden />
        <h1 id="titre-mon-abonnement-page">Mon abonnement</h1>
      </div>

      {requete.isPending ? (
        <div className="card flex justify-center py-16 text-content-secondary">
          <Loader2 className="animate-spin" aria-label="Chargement de votre abonnement" />
        </div>
      ) : requete.isError ? (
        <EtatErreurAbonnement
          error={requete.error}
          onReessayer={() => void requete.refetch()}
        />
      ) : requete.data ? (
        <ContenuAbonnement abonnement={requete.data} />
      ) : null}
    </div>
  );
}

function EtatErreurAbonnement({ error, onReessayer }: { error: unknown; onReessayer: () => void }) {
  const introuvable = error instanceof ApiError && error.status === 404;

  if (introuvable) {
    return (
      <section aria-labelledby="titre-aucun-abonnement" className="card flex flex-col items-center px-6 py-16 text-center">
        <Crown size={38} className="text-primary" aria-hidden />
        <h2 id="titre-aucun-abonnement" className="mt-3 text-h3 text-primary">
          Aucun abonnement
        </h2>
        <p className="mt-2 max-w-md text-content-secondary">
          Vous n&apos;avez pas encore d&apos;abonnement. Choisissez une formule pour accéder aux cours et aux ateliers.
        </p>
        <Link href={ROUTES.register} className="btn-primary mt-5">
          Souscrire un abonnement
        </Link>
      </section>
    );
  }

  return (
    <div className="card space-y-4">
      <Alert>{getErrorMessage(error)}</Alert>
      <button type="button" onClick={onReessayer} className="btn-secondary px-4 py-2">
        Réessayer
      </button>
    </div>
  );
}

function ContenuAbonnement({ abonnement }: { abonnement: Abonnement }) {
  const { formule, statut } = abonnement;
  const actif = statut === "ACTIF";
  const expire = statut === "EXPIRE";

  return (
    <>
      <section aria-labelledby="titre-formule" className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Votre formule</p>
            <h2 id="titre-formule" className="mt-1 text-h2 text-primary">
              Formule {formule.libelle}
            </h2>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-small font-semibold ${
              CLASSES_STATUT_ABONNEMENT[statut]
            }`}
          >
            {STATUT_ABONNEMENT_LABELS[statut]}
          </span>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-btn bg-background p-4">
            <dt className="flex items-center gap-1.5 text-small text-content-secondary">
              <CalendarDays size={16} aria-hidden />
              Période
            </dt>
            <dd className="mt-1 font-semibold text-content">
              Du {formatDateCourte(abonnement.dateDebut)} au {formatDateCourte(abonnement.dateFin)}
            </dd>
            <dd className="mt-0.5 text-small text-content-secondary">
              {formule.dureeMois} mois
            </dd>
          </div>
          <div className="rounded-btn bg-background p-4">
            <dt className="flex items-center gap-1.5 text-small text-content-secondary">
              <Clock size={16} aria-hidden />
              Tarif
            </dt>
            <dd className="mt-1 font-semibold text-content">{formatAriary(formule.prixMensuel)} / mois</dd>
          </div>
          <div className="rounded-btn bg-background p-4">
            <dt className="flex items-center gap-1.5 text-small text-content-secondary">
              <ReceiptText size={16} aria-hidden />
              Facturation
            </dt>
            <dd className="mt-1 font-semibold text-content">Ariary (MGA)</dd>
            <dd className="mt-0.5 text-small text-content-secondary">Paiement simulé</dd>
          </div>
        </dl>

        {!actif && (
          <div className="mt-5">
            <Alert variant={statut === "EN_ATTENTE" ? "warning" : "error"}>
              {MESSAGES_STATUT[statut]}
            </Alert>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={ROUTES.apprenant.factures}
            className="btn-secondary px-4 py-2"
          >
            <ReceiptText size={18} aria-hidden />
            Voir mes factures
          </Link>
          {expire && (
            <Link href={ROUTES.register} className="btn-primary px-4 py-2">
              <Crown size={18} aria-hidden />
              Souscrire un nouvel abonnement
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="titre-quotas" className="space-y-4">
        <div>
          <h2 id="titre-quotas" className="text-h3 text-primary">
            {actif ? "Quotas et consommation" : "Quotas de la formule"}
          </h2>
          {!actif && (
            <p className="mt-1 text-small text-content-secondary">
              Les quotas ci-dessous sont ceux prévus par votre abonnement ; ils ne sont pas disponibles tant que
              celui-ci n&apos;est pas actif.
            </p>
          )}
        </div>

        {actif ? (
          <div className="grid gap-4 md:grid-cols-2">
            <JaugeQuota
              libelle="Heures de cours"
              quota={abonnement.quotaHeures}
              consomme={abonnement.heuresConsommees}
              formater={formaterHeures}
              icone={Clock}
            />
            <JaugeQuota
              libelle="Ateliers"
              quota={abonnement.quotaAteliers}
              consomme={abonnement.ateliersConsommes}
              formater={formaterAteliers}
              icone={UsersRound}
            />
          </div>
        ) : (
          <dl className="grid gap-4 md:grid-cols-2">
            <div className="rounded-card border border-border bg-surface p-4">
              <dt className="flex items-center gap-2 text-small text-content-secondary">
                <Clock size={17} aria-hidden />
                Heures de cours incluses
              </dt>
              <dd className="mt-1 font-semibold text-content">
                {abonnement.quotaHeures > 0 ? formaterHeures(abonnement.quotaHeures) : "Aucune heure incluse"}
              </dd>
            </div>
            <div className="rounded-card border border-border bg-surface p-4">
              <dt className="flex items-center gap-2 text-small text-content-secondary">
                <UsersRound size={17} aria-hidden />
                Ateliers inclus
              </dt>
              <dd className="mt-1 font-semibold text-content">
                {abonnement.quotaAteliers > 0 ? formaterAteliers(abonnement.quotaAteliers) : "Aucun atelier inclus"}
              </dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
