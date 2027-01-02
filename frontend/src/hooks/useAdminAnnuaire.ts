"use client";

import { useQuery } from "@tanstack/react-query";
import { utilisateursService } from "@/services/utilisateurs.service";
import type { Utilisateur } from "@/types/utilisateur";
import { queryKeys } from "./queryKeys";

/** Taille maximale acceptée par l'API pour une page d'utilisateurs. */
const TAILLE_PAGE = 50;

/**
 * Les routes d'administration des abonnements et factures n'exposent que `id_apprenant` : on charge
 * l'annuaire des apprenants (toutes pages) pour afficher leur nom, avec repli « Apprenant #id ».
 */
async function chargerAnnuaireApprenants(): Promise<Map<number, Utilisateur>> {
  const premiere = await utilisateursService.lister({ recherche: "", role: "APPRENANT", page: 1, taille: TAILLE_PAGE });
  const nombreDePages = Math.ceil(premiere.total / TAILLE_PAGE);
  const autres = await Promise.all(
    Array.from({ length: Math.max(0, nombreDePages - 1) }, (_, index) =>
      utilisateursService.lister({ recherche: "", role: "APPRENANT", page: index + 2, taille: TAILLE_PAGE }),
    ),
  );
  const utilisateurs = [premiere, ...autres].flatMap((page) => page.items);
  return new Map(utilisateurs.map((utilisateur) => [utilisateur.idUser, utilisateur]));
}

/** Annuaire des apprenants pour résoudre les identifiants des listes admin (cache 5 min). */
export function useAnnuaireApprenants() {
  return useQuery({
    queryKey: queryKeys.annuaireApprenants,
    queryFn: chargerAnnuaireApprenants,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

/** Nom complet d'un apprenant, ou identifiant lisible tant que l'annuaire n'est pas disponible. */
export function nomApprenant(annuaire: Map<number, Utilisateur> | undefined, idApprenant: number): string {
  const utilisateur = annuaire?.get(idApprenant);
  return utilisateur ? `${utilisateur.prenom} ${utilisateur.nom}` : `Apprenant #${idApprenant}`;
}
