"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { TAILLES_PAGE } from "@/lib/pagination";
import type { AbonnementsAdminFiltres, StatutAbonnement } from "@/types/abonnement";
import type { FacturesAdminFiltres, StatutFacture } from "@/types/facturation";
import type { FormulesAdminFiltres } from "@/types/formule";

/* Filtres des listes d'administration de la facturation, gardés dans l'URL (page, taille et critères). */

const STATUTS_ABONNEMENT: readonly StatutAbonnement[] = ["ACTIF", "EXPIRE", "SUSPENDU", "EN_ATTENTE"];
const STATUTS_FACTURE: readonly StatutFacture[] = ["EN_ATTENTE", "PARTIELLEMENT_PAYEE", "PAYEE", "ANNULEE"];
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function entierPositif(valeur: string | null): number | null {
  if (!valeur || !/^\d+$/.test(valeur)) return null;
  const n = Number(valeur);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function pageValide(valeur: string | null): number {
  return entierPositif(valeur) ?? 1;
}

function tailleValide(valeur: string | null): number {
  const n = Number(valeur);
  return (TAILLES_PAGE as readonly number[]).includes(n) ? n : TAILLES_PAGE[0];
}

function dateValide(valeur: string | null): string | null {
  if (!valeur || !DATE_ISO.test(valeur)) return null;
  const [annee, mois, jour] = valeur.split("-").map(Number);
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  return date.getUTCFullYear() === annee && date.getUTCMonth() === mois - 1 && date.getUTCDate() === jour ? valeur : null;
}

function statutValide<S extends string>(valeur: string | null, acceptes: readonly S[]): S | null {
  return valeur !== null && (acceptes as readonly string[]).includes(valeur) ? (valeur as S) : null;
}

/** Filtres de la liste des abonnements : `?statut=&id_apprenant=&id_formule=&date_debut=&date_fin=&page=&taille=`. */
export function useAdminAbonnementsFiltres() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const filtres = useMemo<AbonnementsAdminFiltres>(
    () => ({
      statut: statutValide(params.get("statut"), STATUTS_ABONNEMENT),
      idApprenant: entierPositif(params.get("id_apprenant")),
      idFormule: entierPositif(params.get("id_formule")),
      dateDebut: dateValide(params.get("date_debut")),
      dateFin: dateValide(params.get("date_fin")),
      page: pageValide(params.get("page")),
      taille: tailleValide(params.get("taille")),
    }),
    [params],
  );
  const filtresRef = useRef(filtres);
  useEffect(() => {
    filtresRef.current = filtres;
  }, [filtres]);

  const setFiltres = useCallback(
    (changes: Partial<AbonnementsAdminFiltres>) => {
      const next: AbonnementsAdminFiltres = { ...filtresRef.current, page: 1, ...changes };
      filtresRef.current = next;
      const query = new URLSearchParams();
      if (next.statut) query.set("statut", next.statut);
      if (next.idApprenant !== null) query.set("id_apprenant", String(next.idApprenant));
      if (next.idFormule !== null) query.set("id_formule", String(next.idFormule));
      if (next.dateDebut) query.set("date_debut", next.dateDebut);
      if (next.dateFin) query.set("date_fin", next.dateFin);
      if (next.page > 1) query.set("page", String(next.page));
      if (next.taille !== TAILLES_PAGE[0]) query.set("taille", String(next.taille));
      const search = query.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  return { filtres, setFiltres };
}

/** Filtres de la liste des factures : `?statut=&date_debut=&date_fin=&page=&taille=`. */
export function useAdminFacturesFiltres() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const filtres = useMemo<FacturesAdminFiltres>(
    () => ({
      statut: statutValide(params.get("statut"), STATUTS_FACTURE),
      dateDebut: dateValide(params.get("date_debut")),
      dateFin: dateValide(params.get("date_fin")),
      page: pageValide(params.get("page")),
      taille: tailleValide(params.get("taille")),
    }),
    [params],
  );
  const filtresRef = useRef(filtres);
  useEffect(() => {
    filtresRef.current = filtres;
  }, [filtres]);

  const setFiltres = useCallback(
    (changes: Partial<FacturesAdminFiltres>) => {
      const next: FacturesAdminFiltres = { ...filtresRef.current, page: 1, ...changes };
      filtresRef.current = next;
      const query = new URLSearchParams();
      if (next.statut) query.set("statut", next.statut);
      if (next.dateDebut) query.set("date_debut", next.dateDebut);
      if (next.dateFin) query.set("date_fin", next.dateFin);
      if (next.page > 1) query.set("page", String(next.page));
      if (next.taille !== TAILLES_PAGE[0]) query.set("taille", String(next.taille));
      const search = query.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  return { filtres, setFiltres };
}

/** Filtres de la liste des formules (section de la page Abonnements) : `?formule_recherche=&formule_actif=&formule_page=&formule_taille=`. */
export function useAdminFormulesFiltres() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const filtres = useMemo<FormulesAdminFiltres>(() => {
    const actif = params.get("formule_actif");
    return {
      recherche: params.get("formule_recherche") ?? "",
      estActif: actif === "oui" ? true : actif === "non" ? false : null,
      page: pageValide(params.get("formule_page")),
      taille: tailleValide(params.get("formule_taille")),
    };
  }, [params]);
  const filtresRef = useRef(filtres);
  useEffect(() => {
    filtresRef.current = filtres;
  }, [filtres]);

  const setFiltres = useCallback(
    (changes: Partial<FormulesAdminFiltres>) => {
      const next: FormulesAdminFiltres = { ...filtresRef.current, page: 1, ...changes };
      filtresRef.current = next;
      // On repart des paramètres présents pour ne pas perdre les filtres des abonnements
      const query = new URLSearchParams(params.toString());
      for (const cle of ["formule_recherche", "formule_actif", "formule_page", "formule_taille"]) query.delete(cle);
      if (next.recherche) query.set("formule_recherche", next.recherche);
      if (next.estActif !== null) query.set("formule_actif", next.estActif ? "oui" : "non");
      if (next.page > 1) query.set("formule_page", String(next.page));
      if (next.taille !== TAILLES_PAGE[0]) query.set("formule_taille", String(next.taille));
      const search = query.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  return { filtres, setFiltres };
}
