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

/**
 * Abonnements d'un apprenant, pour retrouver la formule et la période d'une facture (document A4).
 * Aucune requête tant que l'identifiant de l'apprenant n'est pas connu.
 */
export function useAdminAbonnementsApprenant(idApprenant: number | null) {
  const filtres: AbonnementsAdminFiltres = {
    statut: null,
    idApprenant,
    idFormule: null,
    dateDebut: null,
    dateFin: null,
    page: 1,
    taille: 50,
  };
  return useQuery({
    queryKey: queryKeys.adminAbonnements(filtres),
    queryFn: () => adminAbonnementsService.lister(filtres),
    enabled: idApprenant !== null,
    retry: false,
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
