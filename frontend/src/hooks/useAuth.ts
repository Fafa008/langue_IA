"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { ACCUEIL_PAR_ROLE } from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { ErreurInscription } from "@/lib/inscription";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/store/auth.store";
import { useTestDiagnosticStore } from "@/store/test-diagnostic.store";
import type { LoginFormValues, RegisterPayload } from "@/types/auth";
import type { Apprenant } from "@/types/utilisateur";

/*
 * Hooks d'authentification : relient le service (appels HTTP), le store (session)
 * et la navigation. Les composants n'utilisent que ces hooks.
 */

/**
 * Connexion : en cas de succès, le JWT est enregistré (localStorage si « Se souvenir de moi »,
 * sinon sessionStorage) puis l'utilisateur est redirigé vers l'accueil de son espace, selon son rôle.
 * Le cache est vidé avant : aucune donnée d'un compte précédent ne doit s'afficher.
 */
export function useLogin() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);

  return useMutation({
    mutationFn: ({ email, motDePasse }: LoginFormValues) => authService.login({ email, motDePasse }),
    onSuccess: (session, { seSouvenir }) => {
      queryClient.removeQueries();
      setSession(session, seSouvenir);
      router.push(ACCUEIL_PAR_ROLE[session.utilisateur.role]);
    },
  });
}

/** Crée le compte puis établit la session (connexion automatique) pour poursuivre vers le paiement. */
export interface ResultatInscription {
  apprenant: Apprenant;
  idFormule: number;
}

export function useInscription() {
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);

  return useMutation({
    mutationFn: async (payload: RegisterPayload): Promise<ResultatInscription> => {
      let apprenant: Apprenant;
      try {
        apprenant = await authService.register(payload);
      } catch (erreur) {
        throw new ErreurInscription("creation", erreur);
      }

      let session;
      try {
        session = await authService.login({ email: payload.email, motDePasse: payload.motDePasse });
      } catch (erreur) {
        throw new ErreurInscription("connexion", erreur);
      }

      // Le JWT doit être disponible dans le store avant de charger l'abonnement (requête authentifiée).
      queryClient.removeQueries();
      setSession(session, false);
      return { apprenant, idFormule: payload.idFormule };
    },
  });
}

export function useForgotPassword() {
  return useMutation({ mutationFn: authService.forgotPassword });
}

export function useResetPassword() {
  const router = useRouter();

  return useMutation({
    mutationFn: authService.resetPassword,
    onSuccess: () => router.push(`${ROUTES.login}?reset=success`),
  });
}

/** Déconnexion : la session et les données en cache (profil, listes…) sont effacées. */
export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);

  return useCallback(() => {
    clearSession();
    useTestDiagnosticStore.getState().reinitialiser();
    queryClient.removeQueries();
    router.push(ROUTES.login);
  }, [clearSession, queryClient, router]);
}
