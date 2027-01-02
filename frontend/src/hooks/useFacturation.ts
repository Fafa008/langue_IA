"use client";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { ACCUEIL_PAR_ROLE } from "@/lib/navigation";
import { abonnementService } from "@/services/abonnement.service";
import { facturationService } from "@/services/facturation.service";
import type { Facture, ResultatPaiementSimule } from "@/types/facturation";
import { queryKeys } from "./queryKeys";

/** Abonnement de l'apprenant connecté ; le cache est renseigné après un paiement réussi. */
export function useMonAbonnement({
  enabled = true,
  idFormule,
}: {
  enabled?: boolean;
  /** Uniquement utilisé par le mock de démonstration pour reconstituer l'abonnement créé. */
  idFormule?: number;
} = {}) {
  return useQuery({
    queryKey: queryKeys.abonnement,
    queryFn: () => abonnementService.monAbonnement(idFormule),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** Factures de l'apprenant connecté (ou simulées en mode démo). */
export function useMesFactures() {
  return useQuery({
    queryKey: queryKeys.factures,
    queryFn: () => facturationService.listerFactures(),
    retry: false,
    staleTime: 60_000,
  });
}

/** Détail d'une facture ; aucune requête tant qu'aucune facture n'est choisie. */
export function useDetailFacture(idFacture: number | null) {
  return useQuery({
    queryKey: queryKeys.facture(idFacture ?? 0),
    queryFn: () => facturationService.detailFacture(idFacture!),
    enabled: idFacture !== null,
    retry: false,
  });
}

/**
 * Détails de toutes les factures de la liste, pour reconstituer l'historique des paiements
 * (le backend n'expose pas de route globale des paiements). Le cache est partagé avec le détail.
 */
export function useDetailsFactures(factures: Facture[] | undefined) {
  return useQueries({
    queries: (factures ?? []).map((facture) => ({
      queryKey: queryKeys.facture(facture.idFacture),
      queryFn: () => facturationService.detailFacture(facture.idFacture),
      retry: false,
      staleTime: 60_000,
    })),
  });
}

/** Modes de paiement actifs chargés depuis le backend (ou les mocks en mode démo). */
export function useModesPaiement() {
  return useQuery({
    queryKey: queryKeys.modesPaiement,
    queryFn: () => facturationService.listerModesPaiement(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/** Paiement simulé d'un abonnement en attente ; aucune nouvelle tentative automatique (l'écran gère la clé). */
export function usePayerAbonnement() {
  return useMutation({
    mutationFn: (payload: Parameters<typeof facturationService.payerSimule>[0]) =>
      facturationService.payerSimule(payload),
    retry: false,
  });
}

/**
 * Après un paiement confirmé : l'abonnement ACTIF et la facture sont placés dans le cache,
 * puis l'apprenant est redirigé vers son espace avec une confirmation visuelle.
 */
export function useFinaliserPaiement() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useCallback(
    (resultat: ResultatPaiementSimule) => {
      queryClient.setQueryData(queryKeys.abonnement, resultat.abonnement);
      queryClient.setQueryData(queryKeys.derniereFacture, resultat.facture);
      void queryClient.invalidateQueries({ queryKey: queryKeys.factures });
      router.push(`${ACCUEIL_PAR_ROLE.APPRENANT}?paiement=confirme`);
    },
    [queryClient, router],
  );
}
