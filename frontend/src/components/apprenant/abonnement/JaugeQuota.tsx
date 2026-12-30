import type { LucideIcon } from "lucide-react";
import { consommationConnue, pourcentageConsomme, quotaRestant } from "@/lib/abonnement";

interface JaugeQuotaProps {
  libelle: string;
  quota: number;
  /** Consommation réelle ; undefined si le backend ne l'expose pas encore. */
  consomme?: number;
  /** Mise en forme d'une quantité avec son unité (« 3,5 h », « 2 ateliers »). */
  formater: (valeur: number) => string;
  icone: LucideIcon;
}

/**
 * Jauge d'un quota d'abonnement : restant jamais négatif, pourcentage borné à 100 %,
 * quota nul ou épuisé clairement signalé. Une consommation inconnue n'est jamais remplacée par une valeur inventée.
 */
export default function JaugeQuota({ libelle, quota, consomme, formater, icone: Icone }: JaugeQuotaProps) {
  const total = Math.max(0, quota);
  const aucunQuota = total === 0;
  const reel = consommationConnue(consomme);
  const inconnu = reel === null;
  const pourcentage = pourcentageConsomme(total, consomme);
  const restant = quotaRestant(total, consomme);
  const epuise = !aucunQuota && !inconnu && restant === 0;

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-btn bg-primary/10 text-primary">
            <Icone size={19} aria-hidden />
          </span>
          <h3 className="text-h4 font-semibold text-content">{libelle}</h3>
        </div>
        {(aucunQuota || epuise) && (
          <span
            className={`rounded-full px-2.5 py-1 text-small font-semibold ${
              aucunQuota ? "bg-background text-content-secondary" : "bg-error/10 text-error-dark"
            }`}
          >
            {aucunQuota ? "Aucun quota inclus" : "Quota épuisé"}
          </span>
        )}
      </div>

      {aucunQuota ? (
        <p className="mt-3 text-content-secondary">Aucun quota n&apos;est inclus dans cette formule.</p>
      ) : inconnu || pourcentage === null || restant === null || reel === null ? (
        <>
          <p className="mt-3 text-small text-content-secondary">
            Quota inclus : <strong className="font-semibold text-content">{formater(total)}</strong>
          </p>
          <p className="mt-1 text-content">Consommation non disponible pour le moment.</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-border" aria-hidden>
            <div className="h-full w-0 rounded-full bg-primary" />
          </div>
        </>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label={`Consommation : ${libelle}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pourcentage)}
            className="mt-4 h-2 overflow-hidden rounded-full bg-border"
          >
            <div
              className={`h-full rounded-full transition-[width] ${epuise ? "bg-error" : "bg-primary"}`}
              style={{ width: `${pourcentage}%` }}
            />
          </div>
          <dl className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-small">
            <div>
              <dt className="inline text-content-secondary">Restant : </dt>
              <dd className="inline font-semibold text-content">
                {formater(restant)} sur {formater(total)}
              </dd>
            </div>
            <div>
              <dt className="inline text-content-secondary">Consommé : </dt>
              <dd className="inline font-medium text-content">{formater(reel)}</dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
