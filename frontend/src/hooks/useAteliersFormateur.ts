"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ateliersFormateurService } from "@/services/ateliers-formateur.service";
import type { PresenceParticipant, StatutPresenceSaisi } from "@/types/atelier";
import { queryKeys } from "./queryKeys";

/** Ateliers du formateur connecté, à venir et passés (ses inscrits : useInscritsAtelier). */
export function useMesAteliersFormateur() {
  return useQuery({
    queryKey: queryKeys.ateliersFormateur,
    queryFn: () => ateliersFormateurService.mesAteliers(),
  });
}

/** Participants confirmés et leur présence ; lecture seule pour l'administrateur. */
export function usePresencesAtelier(idAtelier: number | null) {
  return useQuery({
    queryKey: queryKeys.presencesAtelier(idAtelier ?? 0),
    queryFn: () => ateliersFormateurService.presences(idAtelier!),
    enabled: idAtelier !== null,
  });
}

interface VariablesPresence {
  idAtelier: number;
  idReservation: number;
  statutPresence: StatutPresenceSaisi;
}

/** Enregistre ou modifie une présence : la ligne mise à jour remplace aussitôt celle du cache. */
export function useEnregistrerPresence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ idAtelier, idReservation, statutPresence }: VariablesPresence) =>
      ateliersFormateurService.enregistrerPresence(idAtelier, idReservation, statutPresence),
    onSuccess: (participant, { idAtelier }) => {
      queryClient.setQueryData<PresenceParticipant[]>(queryKeys.presencesAtelier(idAtelier), (actuels) =>
        actuels?.map((p) => (p.idReservation === participant.idReservation ? participant : p)) ?? [participant],
      );
    },
  });
}
