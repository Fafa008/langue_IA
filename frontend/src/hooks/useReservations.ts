"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { isRetryable } from "@/lib/api-client";
import { estJour, VUES_CALENDRIER, type VueCalendrier } from "@/lib/calendrier";
import { reservationsService } from "@/services/reservations.service";
import type { CalendrierFiltres, CatalogueFiltres } from "@/types/atelier";
import { queryKeys } from "./queryKeys";
import { useFiltresUrl } from "./useFiltresUrl";

/* Ateliers côté apprenant : « Mes ateliers », catalogue, détail, réservation et annulation. */

/** Le backend renvoie au plus 50 réservations par appel. */
const LIMITE = 50;

/** aVenir : réservations confirmées à venir ; sinon toutes (l'historique en est déduit, voir lib/reservation). */
export function useMesReservations(aVenir: boolean) {
  return useQuery({
    queryKey: queryKeys.mesReservations(aVenir),
    queryFn: () => reservationsService.mesReservations({ aVenir, limite: LIMITE }),
  });
}

export function useCatalogueAteliers(filtres: CatalogueFiltres) {
  return useQuery({
    queryKey: queryKeys.catalogueAteliers(filtres),
    queryFn: () => reservationsService.catalogue(filtres),
    placeholderData: keepPreviousData,
  });
}

/** Séances à venir de la semaine ou du mois affiché. */
export function useCalendrierAteliers(filtres: CalendrierFiltres) {
  return useQuery({
    queryKey: queryKeys.calendrierAteliers(filtres),
    queryFn: () => reservationsService.calendrier(filtres),
  });
}

// Langue et niveau sont des codes gérés par l'administrateur (critères libres)
const CRITERES = { langue: null, niveau: null, vue: VUES_CALENDRIER, date: null };

interface ChangementsCatalogue extends Partial<CatalogueFiltres> {
  vue?: VueCalendrier | null;
}

/**
 * Filtres du catalogue, gardés dans l'URL (?langue=&niveau=&vue=&date=&page=&taille=). Sans vue : la liste.
 * La date est partagée : premier jour de la liste, ou jour contenu dans la semaine ou le mois affiché.
 */
export function useCatalogueFiltres() {
  const { filtres, setFiltres } = useFiltresUrl(CRITERES);
  const catalogueFiltres = useMemo<CatalogueFiltres>(
    () => ({ codeLangue: filtres.langue, codeNiveau: filtres.niveau, aPartirDu: estJour(filtres.date) ? filtres.date : null, page: filtres.page, taille: filtres.taille }),
    [filtres],
  );
  const setCatalogueFiltres = useCallback(
    ({ codeLangue, codeNiveau, aPartirDu, ...autres }: ChangementsCatalogue) =>
      setFiltres({
        ...autres,
        ...(codeLangue !== undefined && { langue: codeLangue }),
        ...(codeNiveau !== undefined && { niveau: codeNiveau }),
        ...(aPartirDu !== undefined && { date: aPartirDu }),
      }),
    [setFiltres],
  );
  return { filtres: catalogueFiltres, vue: filtres.vue as VueCalendrier | null, setFiltres: setCatalogueFiltres };
}

/** Détail d'un atelier pour l'apprenant ; aucune requête tant qu'aucun atelier n'est choisi. */
export function useDetailAtelier(idAtelier: number | null) {
  return useQuery({
    queryKey: queryKeys.detailAtelier(idAtelier ?? 0),
    queryFn: () => reservationsService.detail(idAtelier!),
    enabled: idAtelier !== null,
  });
}

/** Après une réservation ou une annulation : mes réservations, et les places des ateliers (catalogue, détail). */
function useRechargerReservations() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.reservationsToutes }),
      queryClient.invalidateQueries({ queryKey: queryKeys.ateliersTous }),
    ]);
}

export function useReserverAtelier() {
  const recharger = useRechargerReservations();
  return useMutation({
    mutationFn: reservationsService.reserver,
    onSuccess: recharger,
    // Refus (4xx) : l'atelier a changé depuis l'affichage (complet, annulé, déjà réservé dans un autre onglet…).
    // La fiche, la liste et le calendrier sont relus pour montrer l'état réel sous le message d'erreur.
    onError: (erreur) => (isRetryable(erreur) ? undefined : recharger()),
  });
}

export function useAnnulerReservation() {
  const recharger = useRechargerReservations();
  return useMutation({
    mutationFn: reservationsService.annuler,
    onSuccess: recharger,
    onError: (erreur) => (isRetryable(erreur) ? undefined : recharger()),
  });
}
