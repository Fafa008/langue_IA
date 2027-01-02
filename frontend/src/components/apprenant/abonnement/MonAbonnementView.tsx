"use client";

import { Clock, Crown, Loader2, ReceiptText, UsersRound } from "lucide-react";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import { useMesFactures, useMonAbonnement } from "@/hooks/useFacturation";
import {
  CLASSES_STATUT_ABONNEMENT,
  formaterAteliers,
  formaterHeures,
  formaterHeuresIA,
} from "@/lib/abonnement";
import { ApiError, getErrorMessage } from "@/lib/api-client";
import { formatDateCourte } from "@/lib/date";
import { formaterMontant, resteAPayer } from "@/lib/facturation";
import { formatAriary } from "@/lib/format";
import { libelleLangue } from "@/lib/languages";
import { STATUT_ABONNEMENT_LABELS } from "@/lib/roles";
import { ROUTES } from "@/lib/routes";
import type { Abonnement, StatutAbonnement } from "@/types/abonnement";
import type { Facture } from "@/types/facturation";
import NavEspaceApprenant from "../facturation/NavEspaceApprenant";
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
  const factures = useMesFactures();

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      <NavEspaceApprenant actif="abonnement" />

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
      ) : requete.data && estAbonnementVide(requete.data) ? (
        <EtatAucunAbonnement />
      ) : requete.data ? (
        <ContenuAbonnement
          abonnement={requete.data}
          factures={factures.data}
          facturesEnCours={factures.isPending}
          facturesEnErreur={factures.isError}
        />
      ) : null}
    </div>
  );
}

/** GET /abonnements/me renvoie un abonnement à quotas nuls quand le compte n'a encore rien souscrit. */
function estAbonnementVide(abonnement: Abonnement): boolean {
  return (
    abonnement.idAbonnement === 0 ||
    (!abonnement.formule.libelle && abonnement.formule.idFormule === 0)
  );
}

function EtatAucunAbonnement() {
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

function EtatErreurAbonnement({ error, onReessayer }: { error: unknown; onReessayer: () => void }) {
  const introuvable = error instanceof ApiError && error.status === 404;
  if (introuvable) return <EtatAucunAbonnement />;

  return (
    <div className="card space-y-4">
      <Alert>{getErrorMessage(error)}</Alert>
      <button type="button" onClick={onReessayer} className="btn-secondary px-4 py-2">
        Réessayer
      </button>
    </div>
  );
}

interface ContenuAbonnementProps {
  abonnement: Abonnement;
  factures: Facture[] | undefined;
  facturesEnCours: boolean;
  facturesEnErreur: boolean;
}

function ContenuAbonnement({
  abonnement,
  factures,
  facturesEnCours,
  facturesEnErreur,
}: ContenuAbonnementProps) {
  const { formule, statut } = abonnement;
  const actif = statut === "ACTIF";
  const expire = statut === "EXPIRE";
  const langues =
    formule.langues.length > 0
      ? formule.langues.map(libelleLangue).join(" · ")
      : "Toutes les langues";

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="titre-formule" className="card flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="eyebrow">Votre formule</p>
            <span
              className={`rounded-full px-3 py-1 text-small font-semibold ${
                CLASSES_STATUT_ABONNEMENT[statut]
              }`}
            >
              {STATUT_ABONNEMENT_LABELS[statut]}
            </span>
          </div>

          <h2 id="titre-formule" className="text-[1.75rem] leading-tight font-bold text-content">
            {formule.libelle}
          </h2>
          <p className="text-2xl font-bold text-content">{formatAriary(formule.prixMensuel)} / mois</p>
          <p className="text-small text-content-secondary">
            Du {formatDateCourte(abonnement.dateDebut)} au {formatDateCourte(abonnement.dateFin)} · engagement de{" "}
            {formule.dureeMois} mois
          </p>
          <p className="text-small text-content-secondary">{langues}</p>

          {!actif && (
            <Alert variant={statut === "EN_ATTENTE" ? "warning" : "error"}>
              {MESSAGES_STATUT[statut]}
            </Alert>
          )}

          <div className="mt-1 flex flex-wrap gap-3">
            <Link href={ROUTES.apprenant.factures} className="btn-primary px-4 py-2">
              <ReceiptText size={18} aria-hidden />
              Voir mes factures
            </Link>
            <Link href={ROUTES.apprenant.ateliers} className="btn-secondary px-4 py-2">
              <UsersRound size={18} aria-hidden />
              Voir les ateliers
            </Link>
            {expire && (
              <Link href={ROUTES.register} className="btn-primary px-4 py-2">
                <Crown size={18} aria-hidden />
                Souscrire un nouvel abonnement
              </Link>
            )}
          </div>
        </section>

        <section aria-labelledby="titre-quotas" className="card flex flex-col gap-5">
          <h2 id="titre-quotas" className="text-h3 text-primary">
            {actif ? "Mes quotas restants" : "Quotas de la formule"}
          </h2>

          {actif ? (
            <>
              <JaugeQuota
                libelle="Ateliers en présentiel"
                quota={abonnement.quotaAteliers}
                consomme={abonnement.ateliersConsommes}
                restant={abonnement.quotaAtelierRestant}
                formater={formaterAteliers}
                legendeConsomme={(n) => `${formaterAteliers(n)} décompté${n > 1 ? "s" : ""}`}
                icone={UsersRound}
              />
              <JaugeQuota
                libelle="Heures IA"
                quota={abonnement.quotaHeures}
                consomme={abonnement.heuresConsommees}
                restant={abonnement.quotaHeuresRestant}
                formater={formaterHeures}
                legendeConsomme={(n) =>
                  `${formaterHeuresIA(n)} consommée${n > 1 ? "s" : ""}, calculée${n > 1 ? "s" : ""} automatiquement`
                }
                icone={Clock}
              />
              <p className="text-small text-content-secondary">
                Ateliers : annulation à 24 h ou plus : atelier restitué. À moins de 24 h : décompté. Annulé par le
                centre : jamais décompté.
              </p>
            </>
          ) : (
            <>
              <p className="text-small text-content-secondary">
                Les quotas ci-dessous sont ceux prévus par votre abonnement ; ils ne sont pas disponibles tant que
                celui-ci n&apos;est pas actif.
              </p>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-card border border-border bg-surface p-4">
                  <dt className="flex items-center gap-2 text-small text-content-secondary">
                    <Clock size={17} aria-hidden />
                    Heures IA incluses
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
                    {abonnement.quotaAteliers > 0
                      ? formaterAteliers(abonnement.quotaAteliers)
                      : "Aucun atelier inclus"}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>
      </div>

      <section aria-labelledby="titre-prochaine-echeance" className="space-y-3">
        <h2 id="titre-prochaine-echeance" className="text-h3 text-primary">
          Prochaine échéance
        </h2>
        <div className="card">
          <ProchaineEcheance
            factures={factures}
            enCours={facturesEnCours}
            enErreur={facturesEnErreur}
          />
        </div>
      </section>

      <section aria-labelledby="titre-historique-abonnements" className="space-y-3">
        <h2 id="titre-historique-abonnements" className="text-h3 text-primary">
          Historique des abonnements
        </h2>
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[36rem] text-left">
            <caption className="sr-only">Historique de vos abonnements</caption>
            <thead>
              <tr className="border-b border-border bg-background/60">
                {["Formule", "Période", "Statut"].map((colonne) => (
                  <th
                    key={colonne}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-small font-semibold text-content-secondary"
                  >
                    {colonne}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="last:border-0">
                <td className="px-4 py-3 text-content">{formule.libelle}</td>
                <td className="whitespace-nowrap px-4 py-3 text-content">
                  {formatDateCourte(abonnement.dateDebut)} – {formatDateCourte(abonnement.dateFin)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-small font-semibold ${
                      CLASSES_STATUT_ABONNEMENT[statut]
                    }`}
                  >
                    {STATUT_ABONNEMENT_LABELS[statut]}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function ProchaineEcheance({
  factures,
  enCours,
  enErreur,
}: {
  factures: Facture[] | undefined;
  enCours: boolean;
  enErreur: boolean;
}) {
  if (enCours) {
    return <p className="text-body text-content-secondary">Chargement des échéances…</p>;
  }
  if (enErreur) {
    return <p className="text-body text-content-secondary">Échéances indisponibles pour le moment.</p>;
  }

  const prochaine = (factures ?? [])
    .filter((facture) => facture.statut !== "ANNULEE" && resteAPayer(facture) > 0)
    .sort(
      (a, b) => a.dateEcheance.localeCompare(b.dateEcheance) || a.idFacture - b.idFacture,
    )[0];

  if (!prochaine) {
    return <p className="text-body text-content-secondary">Aucune échéance en attente.</p>;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-xl font-bold text-content">
        {formaterMontant(resteAPayer(prochaine), prochaine.devise)}
      </p>
      <p className="text-small text-content-secondary">
        à régler le {formatDateCourte(prochaine.dateEcheance)}
      </p>
      <Link
        href={ROUTES.apprenant.facture(prochaine.idFacture)}
        className="btn-secondary px-4 py-2"
      >
        Consulter la facture
      </Link>
    </div>
  );
}
