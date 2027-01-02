"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminAbonnementsService } from "@/services/admin-abonnements.service";
import type { AbonnementsAdminFiltres } from "@/types/abonnement";
import { queryKeys } from "./queryKeys";

/** Liste paginée des abonnements ; la page précédente reste affichée pendant le chargement de la suivante. */
export function useAdminAbonnements(filtres: AbonnementsAdminFiltres) {
  return useQuery({
    queryKey: queryKeys.adminAbonnements(filtres),
    queryFn: () => adminAbonnementsService.lister(filtres),
    placeholderData: keepPreviousData,
  });
}

function useRechargerAbonnements() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.adminAbonnementsTous });
}

/** Suspend un abonnement actif ; la liste est relue après succès (aucune mise à jour optimiste). */
export function useSuspendreAbonnement() {
  const recharger = useRechargerAbonnements();
  return useMutation({
    mutationFn: (idAbonnement: number) => adminAbonnementsService.suspendre(idAbonnement),
    onSuccess: recharger,
  });
}

/** Réactive un abonnement suspendu ; la liste est relue après succès. */
export function useReactiverAbonnement() {
  const recharger = useRechargerAbonnements();
  return useMutation({
    mutationFn: (idAbonnement: number) => adminAbonnementsService.reactiver(idAbonnement),
    onSuccess: recharger,
  });
}
