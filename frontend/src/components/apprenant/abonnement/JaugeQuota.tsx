import type { LucideIcon } from "lucide-react";
import {
  consommationConnue,
  formaterNombre,
  pourcentageRestant,
  quotaRestant,
} from "@/lib/abonnement";

interface JaugeQuotaProps {
  libelle: string;
  quota: number;
  /** Consommation réelle ; undefined si le backend ne l'expose pas encore. */
  consomme?: number;
  /** Restant calculé par le backend ; à défaut, calculé depuis le quota et la consommation. */
  restant?: number;
  /** Mise en forme d'une quantité avec son unité (« 3,5 h », « 2 ateliers »). */
  formater: (valeur: number) => string;
  /** Phrase sous la jauge décrivant la consommation (« 3 ateliers décomptés »). */
  legendeConsomme?: (consomme: number) => string;
  icone: LucideIcon;
}

/**
 * Jauge d'un quota d'abonnement : restant jamais négatif, pourcentage borné à 100 %,
 * quota nul ou épuisé clairement signalé. Une consommation inconnue n'est jamais remplacée par une valeur inventée.
 */
export default function JaugeQuota({
  libelle,
  quota,
  consomme,
  restant,
  formater,
  legendeConsomme,
  icone: Icone,
}: JaugeQuotaProps) {
  const total = Math.max(0, quota);
  const aucunQuota = total === 0;
  const reel = consommationConnue(consomme);
  const restantBackend =
    typeof restant === "number" && Number.isFinite(restant) ? Math.max(0, restant) : null;
  const restantConnu = restantBackend ?? quotaRestant(total, consomme);
  const inconnu = restantConnu === null;
  const pourcentage = pourcentageRestant(total, restantConnu);
  const epuise = !aucunQuota && !inconnu && restantConnu === 0;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-btn bg-primary/10 text-primary">
            <Icone size={17} aria-hidden />
          </span>
          <h3 className="text-body font-medium text-content">{libelle}</h3>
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
        {!aucunQuota && !inconnu && !epuise && (
          <p className="font-semibold text-content">
            {formaterNombre(restantConnu!)} {restantConnu! > 1 ? "restants" : "restant"} / {formaterNombre(total)}
          </p>
        )}
      </div>

      {aucunQuota ? (
        <p className="text-body text-content-secondary">Aucun quota n&apos;est inclus dans cette formule.</p>
      ) : inconnu || pourcentage === null || restantConnu === null ? (
        <>
          <p className="text-small text-content-secondary">
            Quota inclus : <strong className="font-semibold text-content">{formater(total)}</strong>
          </p>
          <p className="text-body text-content">Consommation non disponible pour le moment.</p>
          <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden>
            <div className="h-full w-0 rounded-full bg-primary" />
          </div>
        </>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label={`Quota restant : ${libelle}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pourcentage)}
            className="h-2 overflow-hidden rounded-full bg-border"
          >
            <div
              className={`h-full rounded-full transition-[width] ${epuise ? "bg-error" : "bg-primary"}`}
              style={{ width: `${pourcentage}%` }}
            />
          </div>
          {epuise && (
            <p className="text-small font-semibold text-error-dark">
              {formaterNombre(0)} restant / {formaterNombre(total)}
            </p>
          )}
          {reel !== null && (
            <p className="text-small text-content-secondary">
              {legendeConsomme ? legendeConsomme(reel) : `${formater(reel)} consommé${reel > 1 ? "s" : ""}`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
