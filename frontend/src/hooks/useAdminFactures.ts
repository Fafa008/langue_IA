"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { adminFacturesService } from "@/services/admin-factures.service";
import type { FacturesAdminFiltres } from "@/types/facturation";
import { queryKeys } from "./queryKeys";

/** Liste paginée des factures ; la page précédente reste affichée pendant le chargement de la suivante. */
export function useAdminFactures(filtres: FacturesAdminFiltres) {
  return useQuery({
    queryKey: queryKeys.adminFactures(filtres),
    queryFn: () => adminFacturesService.lister(filtres),
    placeholderData: keepPreviousData,
  });
}

/** Détail d'une facture ; aucune requête tant qu'aucun identifiant n'est fourni. */
export function useAdminFacture(idFacture: number | null) {
  return useQuery({
    queryKey: queryKeys.adminFacture(idFacture ?? 0),
    queryFn: () => adminFacturesService.detail(idFacture!),
    enabled: idFacture !== null,
    retry: false,
  });
}
