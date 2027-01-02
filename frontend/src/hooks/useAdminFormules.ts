"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { adminFormulesService } from "@/services/admin-formules.service";
import type { FormuleModification, FormulePayload, FormulesAdminFiltres } from "@/types/formule";
import { queryKeys } from "./queryKeys";

/** Liste paginée des formules (actives et inactives). */
export function useAdminFormules(filtres: FormulesAdminFiltres) {
  return useQuery({
    queryKey: queryKeys.adminFormules(filtres),
    queryFn: () => adminFormulesService.lister(filtres),
    placeholderData: keepPreviousData,
  });
}

/** Détail d'une formule pour le formulaire de modification ; aucune requête sans identifiant. */
export function useAdminFormule(idFormule: number | null) {
  return useQuery({
    queryKey: queryKeys.adminFormule(idFormule ?? 0),
    queryFn: () => adminFormulesService.detail(idFormule!),
    enabled: idFormule !== null,
    retry: false,
  });
}

/** Après toute modification : administration et catalogue public des formules sont relus. */
function invaliderFormules(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.adminFormulesTous }),
    queryClient.invalidateQueries({ queryKey: queryKeys.formules }),
  ]);
}

export function useCreerFormule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FormulePayload) => adminFormulesService.creer(payload),
    onSuccess: () => invaliderFormules(queryClient),
  });
}

export function useModifierFormule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ idFormule, payload }: { idFormule: number; payload: FormuleModification }) =>
      adminFormulesService.modifier(idFormule, payload),
    onSuccess: () => invaliderFormules(queryClient),
  });
}

export function useDesactiverFormule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (idFormule: number) => adminFormulesService.desactiver(idFormule),
    onSuccess: () => invaliderFormules(queryClient),
  });
}

export function useReactiverFormule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (idFormule: number) => adminFormulesService.reactiver(idFormule),
    onSuccess: () => invaliderFormules(queryClient),
  });
}
