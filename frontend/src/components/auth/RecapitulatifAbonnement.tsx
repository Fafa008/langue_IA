import Button from "@/components/ui/Button";
import { formatDateCourte } from "@/lib/date";
import { formatAriary, pluriel } from "@/lib/format";
import type { Abonnement } from "@/types/abonnement";
import AuthHeading from "./AuthHeading";

interface RecapitulatifAbonnementProps {
  abonnement: Abonnement;
  onRetour: () => void;
  onContinuer: () => void;
}

/** Étape 2 : récapitulatif de la formule, des quotas et du montant avant paiement. */
export default function RecapitulatifAbonnement({
  abonnement,
  onRetour,
  onContinuer,
}: RecapitulatifAbonnementProps) {
  const { formule } = abonnement;
  const total = formule.prixMensuel * formule.dureeMois;

  return (
    <section aria-labelledby="titre-recapitulatif">
      <AuthHeading
        id="titre-recapitulatif"
        title="Récapitulatif de votre abonnement"
        subtitle="Vérifiez votre formule et les montants avant de choisir votre paiement."
      />

      <div className="rounded-card border border-border bg-surface p-4">
        <h2 id="titre-recapitulatif" className="eyebrow">
          Votre formule
        </h2>
        <p className="mt-2 text-h3 text-primary">{formule.libelle}</p>
        <dl className="mt-4 grid gap-3 text-small">
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Durée</dt>
            <dd className="text-right font-medium text-content">{formule.dureeMois} mois</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Date de début</dt>
            <dd className="text-right font-medium text-content">{formatDateCourte(abonnement.dateDebut)}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Fin de validité</dt>
            <dd className="text-right font-medium text-content">{formatDateCourte(abonnement.dateFin)}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Heures de cours incluses</dt>
            <dd className="text-right font-medium text-content">{abonnement.quotaHeures} h</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Quota d&apos;ateliers</dt>
            <dd className="text-right font-medium text-content">
              {pluriel(abonnement.quotaAteliers, "atelier")}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-4 rounded-card border border-border bg-surface p-4">
        <h2 className="eyebrow">Montant</h2>
        <dl className="mt-3 grid gap-2 text-small">
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Désignation</dt>
            <dd className="text-right font-medium text-content">Abonnement {formule.libelle}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Prix mensuel</dt>
            <dd className="text-right font-medium text-content">{formatAriary(formule.prixMensuel)}</dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-content-secondary">Remise</dt>
            <dd className="text-right font-medium text-content">{formatAriary(0)}</dd>
          </div>
          <div className="mt-1 flex items-start justify-between gap-3 border-t border-border pt-3">
            <dt className="font-semibold text-content">Total</dt>
            <dd className="text-right text-h4 font-semibold text-primary">{formatAriary(total)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <Button type="button" onClick={onContinuer} fullWidth>
          Continuer vers le paiement
        </Button>
        <Button type="button" variant="secondary" onClick={onRetour} fullWidth>
          Retour pour modifier
        </Button>
      </div>
    </section>
  );
}
