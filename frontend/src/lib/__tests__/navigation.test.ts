import { Crown, ReceiptText } from "lucide-react";
import { ACCUEIL_PAR_ROLE, estActif, NAVIGATION } from "@/lib/navigation";
import { ROLES } from "@/lib/roles";
import { ROUTES } from "@/lib/routes";

describe("navigation par rôle", () => {
  it.each(ROLES)("l'accueil du rôle %s est la première entrée, disponible, de son menu", (role) => {
    const [premier] = NAVIGATION[role];
    expect(premier.href).toBe(ACCUEIL_PAR_ROLE[role]);
    expect(premier.bientot).toBeUndefined();
  });

  it("chaque rôle a un accueil différent", () => {
    expect(new Set(Object.values(ACCUEIL_PAR_ROLE)).size).toBe(ROLES.length);
  });

  it("les espaces apprenant et formateur donnent accès au profil", () => {
    expect(NAVIGATION.APPRENANT.map((i) => i.href)).toContain(ROUTES.profil);
    expect(NAVIGATION.FORMATEUR.map((i) => i.href)).toContain(ROUTES.profil);
  });

  it("le test de positionnement est accessible dans l'espace apprenant", () => {
    expect(NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.testDiagnostic.demarrage)).toMatchObject({
      label: "Test de positionnement",
    });
  });

  it("le parcours personnalisé est accessible dans l'espace apprenant", () => {
    const parcours = NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.parcours.accueil);
    expect(parcours).toMatchObject({ label: "Mon parcours" });
    expect(parcours?.bientot).toBeUndefined();
  });

  it("le tuteur IA est accessible depuis le menu, avec sa page (US73-FE/US74)", () => {
    const chat = NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.chat);
    expect(chat).toMatchObject({ label: "Tuteur IA" });
    expect(chat?.bientot).toBeUndefined();
  });

  it("« Mon abonnement » et « Mes factures » sont accessibles avec les icônes Crown et ReceiptText", () => {
    const abonnement = NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.abonnement);
    const factures = NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.factures);
    expect(abonnement).toMatchObject({ label: "Mon abonnement", icon: Crown });
    expect(factures).toMatchObject({ label: "Mes factures", icon: ReceiptText });
    expect(abonnement?.bientot).toBeUndefined();
    expect(factures?.bientot).toBeUndefined();
    expect(estActif(factures!, ROUTES.apprenant.facture(12))).toBe(true);
  });

  it("l'administration donne accès aux abonnements/formules et à la facturation, sans doublon Réservations/Formations", () => {
    const abonnements = NAVIGATION.ADMINISTRATEUR.find((item) => item.href === ROUTES.admin.abonnements);
    const factures = NAVIGATION.ADMINISTRATEUR.find((item) => item.href === ROUTES.admin.factures);
    expect(abonnements).toMatchObject({ label: "Abonnements et formules", icon: Crown });
    expect(factures).toMatchObject({ label: "Facturation et paiements", icon: ReceiptText });
    expect(abonnements?.bientot).toBeUndefined();
    expect(factures?.bientot).toBeUndefined();
    expect(estActif(abonnements!, ROUTES.admin.formules.nouvelle)).toBe(true);
    expect(estActif(abonnements!, ROUTES.admin.formules.modifier(2))).toBe(true);
    expect(estActif(factures!, ROUTES.admin.facture(15))).toBe(true);
    const labels = NAVIGATION.ADMINISTRATEUR.map((item) => item.label);
    expect(labels).not.toContain("Réservations");
    expect(labels).not.toContain("Formations");
  });

  it("« Mon parcours » reste en évidence sur les pages des modules et des leçons", () => {
    const parcours = NAVIGATION.APPRENANT.find((item) => item.href === ROUTES.apprenant.parcours.accueil)!;
    expect(estActif(parcours, ROUTES.apprenant.parcours.module(2))).toBe(true);
    expect(estActif(parcours, ROUTES.apprenant.parcours.lecon(12))).toBe(true);
    expect(estActif(parcours, "/espace/apprenant/parcours-autre")).toBe(false);
    // L'accueil de l'apprenant n'est pas mis en évidence sur les pages du parcours
    expect(estActif(NAVIGATION.APPRENANT[0], ROUTES.apprenant.parcours.accueil)).toBe(false);
  });

  it("chaque rôle arrive dans son dossier de l'espace connecté", () => {
    expect(ACCUEIL_PAR_ROLE).toEqual({
      APPRENANT: "/espace/apprenant",
      FORMATEUR: "/espace/formateur",
      ADMINISTRATEUR: "/espace/admin",
    });
  });

  it("toutes les pages d'un rôle sont rangées dans son dossier (sauf le profil, commun)", () => {
    const dossiers = { APPRENANT: "/espace/apprenant", FORMATEUR: "/espace/formateur", ADMINISTRATEUR: "/espace/admin" };
    for (const role of ROLES) {
      for (const { href } of NAVIGATION[role]) {
        if (href !== ROUTES.profil) expect(href.startsWith(dossiers[role])).toBe(true);
      }
    }
  });
});
