"use client";

import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Smartphone,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import FieldGroup from "@/components/ui/FieldGroup";
import { useFinaliserPaiement, useModesPaiement, usePayerAbonnement } from "@/hooks/useFacturation";
import { formatAriary } from "@/lib/format";
import {
  MESSAGE_PAIEMENT_REFUSE,
  creerCleIdempotence,
  estErreurTechniquePaiement,
  estPaiementConfirme,
  messageErreurModesPaiement,
  messageErreurPaiement,
} from "@/lib/paiement";
import type { Abonnement } from "@/types/abonnement";
import type { ModePaiement } from "@/types/facturation";
import AuthHeading from "./AuthHeading";

interface EtapePaiementProps {
  abonnement: Abonnement;
  onRetour: () => void;
}

/** Icône indicative par mode ; le backend ne fournit que le libellé, un portefeuille sert de repli. */
function iconeMode(libelle: string): LucideIcon {
  switch (libelle) {
    case "Espèces":
      return Banknote;
    case "Carte bancaire":
      return CreditCard;
    case "MVola":
    case "Orange Money":
    case "Airtel Money":
      return Smartphone;
    default:
      return Wallet;
  }
}

/** Étape 3 : choix d'un mode de paiement actif et paiement simulé de l'abonnement EN_ATTENTE. */
export default function EtapePaiement({ abonnement, onRetour }: EtapePaiementProps) {
  const {
    data: modes = [],
    isPending: chargementModes,
    isError: erreurModes,
    error: erreurChargementModes,
    refetch: rechargerModes,
  } = useModesPaiement();
  const payer = usePayerAbonnement();
  const finaliser = useFinaliserPaiement();

  const [modeSelectionne, setModeSelectionne] = useState<string | null>(null);
  const [erreurSelection, setErreurSelection] = useState<string | null>(null);
  const [erreurPaiement, setErreurPaiement] = useState<string | null>(null);
  const [paiementConfirme, setPaiementConfirme] = useState(false);

  // La clé est conservée tant qu'une erreur technique laisse l'issue incertaine ;
  // elle est renouvelée après un échec confirmé ou un changement de mode.
  const cleIdempotence = useRef<string | null>(null);
  const enCours = useRef(false);

  const enAttente = payer.isPending || paiementConfirme;
  const abonnementPayable = abonnement.statut === "EN_ATTENTE";
  const total = abonnement.formule.prixMensuel * abonnement.formule.dureeMois;

  function choisirMode(mode: ModePaiement) {
    if (enAttente) return;
    if (modeSelectionne && mode.libelle !== modeSelectionne) cleIdempotence.current = null;
    setModeSelectionne(mode.libelle);
    setErreurSelection(null);
    setErreurPaiement(null);
  }

  function payerAbonnement() {
    if (enCours.current || enAttente) return;
    if (!abonnementPayable) {
      setErreurPaiement("Votre abonnement n'est plus en attente de paiement.");
      return;
    }
    if (!modeSelectionne) {
      setErreurSelection("Choisissez un mode de paiement pour continuer.");
      return;
    }
    if (!cleIdempotence.current) cleIdempotence.current = creerCleIdempotence();
    const cle = cleIdempotence.current;

    setErreurSelection(null);
    setErreurPaiement(null);
    enCours.current = true;

    payer.mutate(
      {
        idAbonnement: abonnement.idAbonnement,
        idFormule: abonnement.formule.idFormule,
        cleIdempotence: cle,
        modePaiement: modeSelectionne,
      },
      {
        onSuccess: (resultat) => {
          if (estPaiementConfirme(resultat)) {
            // Succès confirmé par le backend : on garde le bouton inactif jusqu'à la redirection.
            cleIdempotence.current = null;
            setPaiementConfirme(true);
            finaliser(resultat);
            return;
          }
          // Échec métier confirmé (paiement ECHOUE) : l'abonnement reste EN_ATTENTE, nouvelle clé au prochain essai.
          enCours.current = false;
          cleIdempotence.current = null;
          setErreurPaiement(MESSAGE_PAIEMENT_REFUSE);
        },
        onError: (error) => {
          enCours.current = false;
          // Panne réseau ou 5xx : l'issue est incertaine, on rejoue la même clé pour éviter un doublon.
          if (!estErreurTechniquePaiement(error)) cleIdempotence.current = null;
          setErreurPaiement(messageErreurPaiement(error));
        },
      },
    );
  }

  return (
    <section aria-labelledby="titre-etape-paiement">
      <AuthHeading
        title="Choisissez votre mode de paiement"
        subtitle="Sélectionnez un mode pour régler votre abonnement. Aucune donnée bancaire ne vous est demandée."
      />
      <h2 id="titre-etape-paiement" className="sr-only">
        Paiement de l&apos;abonnement
      </h2>

      <p className="mb-4 rounded-card border border-border bg-surface px-4 py-3 text-small text-content-secondary">
        Montant à régler pour votre abonnement {abonnement.formule.libelle} :{" "}
        <strong className="text-content">{formatAriary(total)}</strong>
      </p>

      {!abonnementPayable && (
        <Alert className="mb-4">
          Cet abonnement n&apos;est plus en attente de paiement : il a déjà été réglé ou n&apos;est plus payable.
        </Alert>
      )}

      {erreurPaiement && (
        <Alert className="mb-4">
          <p>{erreurPaiement}</p>
        </Alert>
      )}

      {chargementModes ? (
        <p role="status" className="rounded-btn border border-border bg-surface px-4 py-3 text-content-secondary">
          Chargement des modes de paiement…
        </p>
      ) : erreurModes ? (
        <Alert>
          {messageErreurModesPaiement(erreurChargementModes)}{" "}
          <button type="button" onClick={() => rechargerModes()} className="underline">
            Réessayer
          </button>
        </Alert>
      ) : modes.length === 0 ? (
        <Alert>Aucun mode de paiement n&apos;est disponible pour le moment. Réessayez plus tard.</Alert>
      ) : (
        <FieldGroup id="modePaiement" legend="Mode de paiement" error={erreurSelection ?? undefined}>
          <div className="grid gap-3">
            {modes.map((mode) => {
              const selectionne = mode.libelle === modeSelectionne;
              const Icone = iconeMode(mode.libelle);
              return (
                <label
                  key={mode.idModePaiement}
                  className={`relative flex cursor-pointer items-center gap-3 rounded-card border p-4 transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${
                    selectionne
                      ? "border-primary bg-primary/5 ring-2 ring-primary"
                      : "border-border bg-surface hover:border-primary/50"
                  } ${enAttente ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="radio"
                    name="modePaiement"
                    value={mode.libelle}
                    checked={selectionne}
                    disabled={enAttente}
                    onChange={() => choisirMode(mode)}
                    className="sr-only"
                  />
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-btn bg-primary/10 text-primary">
                    <Icone size={20} aria-hidden />
                  </span>
                  <span className="flex-1 font-semibold text-content">{mode.libelle}</span>
                  {selectionne && <CheckCircle2 size={20} className="shrink-0 text-primary" aria-hidden />}
                </label>
              );
            })}
          </div>
        </FieldGroup>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <Button
          type="button"
          onClick={payerAbonnement}
          loading={enAttente}
          disabled={!abonnementPayable || chargementModes || erreurModes || modes.length === 0}
          fullWidth
        >
          Payer
        </Button>
        <Button type="button" variant="secondary" onClick={onRetour} disabled={enAttente} fullWidth>
          Retour au récapitulatif
        </Button>
      </div>
    </section>
  );
}
