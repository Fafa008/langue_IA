"use client";

import { useState } from "react";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import { useMonAbonnement } from "@/hooks/useFacturation";
import type { ResultatInscription } from "@/hooks/useAuth";
import { ErreurInscription, messageErreurInscription } from "@/lib/inscription";
import type { CodeLangue } from "@/types/langue";
import EtapePaiement from "./EtapePaiement";
import EtapeProgression from "./EtapeProgression";
import RecapitulatifAbonnement from "./RecapitulatifAbonnement";
import RegisterForm from "./RegisterForm";

type Etape = 1 | 2 | 3;

/** Parcours d'inscription en trois étapes : compte et formule, récapitulatif, paiement. */
export default function ParcoursInscription({ langueInitiale }: { langueInitiale?: CodeLangue }) {
  const [etape, setEtape] = useState<Etape>(1);
  const [inscription, setInscription] = useState<ResultatInscription | null>(null);

  const abonnement = useMonAbonnement({
    enabled: inscription !== null && etape >= 2,
    idFormule: inscription?.idFormule,
  });

  function apresInscription(resultat: ResultatInscription) {
    setInscription(resultat);
    setEtape(2);
  }

  return (
    <div>
      <EtapeProgression etape={etape} />

      <div hidden={etape !== 1}>
        <RegisterForm
          langueInitiale={langueInitiale}
          onInscrit={apresInscription}
          compteDejaCree={inscription !== null}
          onRetourRecapitulatif={() => setEtape(2)}
        />
      </div>

      {etape === 2 && inscription && (
        <>
          {abonnement.isPending ? (
            <p role="status" className="rounded-btn border border-border bg-surface px-4 py-3 text-content-secondary">
              Préparation de votre récapitulatif…
            </p>
          ) : abonnement.isError ? (
            <div>
              <Alert className="mb-4">
                {messageErreurInscription(new ErreurInscription("abonnement", abonnement.error))}
              </Alert>
              <div className="flex flex-col gap-3">
                <Button type="button" onClick={() => abonnement.refetch()} fullWidth>
                  Réessayer
                </Button>
                <Button type="button" variant="secondary" onClick={() => setEtape(1)} fullWidth>
                  Retour au formulaire
                </Button>
              </div>
            </div>
          ) : abonnement.data ? (
            <RecapitulatifAbonnement
              abonnement={abonnement.data}
              onRetour={() => setEtape(1)}
              onContinuer={() => setEtape(3)}
            />
          ) : null}
        </>
      )}

      {etape === 3 && abonnement.data && (
        <EtapePaiement abonnement={abonnement.data} onRetour={() => setEtape(2)} />
      )}
    </div>
  );
}
