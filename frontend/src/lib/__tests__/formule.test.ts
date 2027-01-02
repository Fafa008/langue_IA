import { ApiError } from "@/lib/api-client";
import {
  FORMULE_VIDE,
  messageErreurFormule,
  versModificationFormule,
  versPayloadFormule,
  versValeursFormule,
} from "@/lib/formule";
import { validateFormuleForm } from "@/lib/validation/formule";
import type { FormuleAdmin, FormuleFormValues } from "@/types/formule";

const FORMULE: FormuleAdmin = {
  idFormule: 2,
  libelle: "Premium",
  prixMensuel: 180000,
  dureeMois: 3,
  quotaHeures: 30,
  quotaAteliers: 8,
  langues: [
    { code: "fr", libelle: "Français" },
    { code: "en", libelle: "Anglais" },
  ],
  estActif: true,
};

const VALEURS_VALIDES: FormuleFormValues = {
  libelle: "  DELF   Pro ",
  prixMensuel: "150000",
  dureeMois: "3",
  quotaHeures: "20",
  quotaAteliers: "4",
  langues: ["fr"],
};

describe("formulaire d'administration des formules (US180)", () => {
  it("préremplit les valeurs d'une formule et repart vide pour une création", () => {
    expect(versValeursFormule(null)).toEqual(FORMULE_VIDE);
    expect(versValeursFormule(FORMULE)).toEqual({
      libelle: "Premium",
      prixMensuel: "180000",
      dureeMois: "3",
      quotaHeures: "30",
      quotaAteliers: "8",
      langues: ["fr", "en"],
    });
  });

  it("convertit les valeurs au format de l'API, avec normalisation et langues par code", () => {
    expect(versPayloadFormule({ ...VALEURS_VALIDES, prixMensuel: "1500,5" })).toEqual({
      libelle: "DELF Pro",
      prixMensuel: 1500.5,
      dureeMois: 3,
      quotaHeures: 20,
      quotaAteliers: 4,
      langues: ["fr"],
    });
  });

  it("PATCH : n'envoie que les champs modifiés", () => {
    const initiales = versValeursFormule(FORMULE);
    expect(versModificationFormule(initiales, FORMULE)).toEqual({});
    expect(versModificationFormule({ ...initiales, libelle: "Premium Plus" }, FORMULE)).toEqual({
      libelle: "Premium Plus",
    });
    expect(versModificationFormule({ ...initiales, prixMensuel: "200000", quotaHeures: "35" }, FORMULE)).toEqual({
      prixMensuel: 200000,
      quotaHeures: 35,
    });
    // L'ordre des langues importe peu : ce n'est pas une modification
    expect(
      versModificationFormule({ ...initiales, langues: ["en", "fr"] }, FORMULE),
    ).toEqual({});
    expect(versModificationFormule({ ...initiales, langues: ["fr"] }, FORMULE)).toEqual({ langues: ["fr"] });
  });

  it("PATCH : une formule sans langue (toutes langues) omet langues si rien n'est coché", () => {
    const formuleToutesLangues = { ...FORMULE, langues: [] };
    const valeurs = versValeursFormule(formuleToutesLangues);
    expect(versModificationFormule({ ...valeurs, libelle: "Tout public" }, formuleToutesLangues)).toEqual({
      libelle: "Tout public",
    });
  });

  it("valide les champs selon les règles du backend", () => {
    expect(validateFormuleForm({ ...VALEURS_VALIDES, libelle: "", langues: [] })).toEqual({
      libelle: "Le libellé est requis.",
      langues: "Choisissez au moins une langue.",
    });
    expect(validateFormuleForm({ ...VALEURS_VALIDES, libelle: "x".repeat(101) }).libelle).toContain("dépasser 100");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, prixMensuel: "-1" }).prixMensuel).toContain("négatif");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, prixMensuel: "12.345" }).prixMensuel).toContain("2 décimales");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, prixMensuel: "99999999999" }).prixMensuel).toContain("trop élevé");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, dureeMois: "0" }).dureeMois).toContain("supérieur ou égal à 1");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, quotaHeures: "-2" }).quotaHeures).toContain("entier");
    expect(validateFormuleForm({ ...VALEURS_VALIDES, quotaAteliers: "1.5" }).quotaAteliers).toContain("entier");
    expect(validateFormuleForm(VALEURS_VALIDES)).toEqual({});
  });

  it("en modification, une formule existante sans langue peut rester sans langue", () => {
    expect(validateFormuleForm({ ...VALEURS_VALIDES, langues: [] }, { languesInitiales: [] })).toEqual({});
    expect(validateFormuleForm({ ...VALEURS_VALIDES, langues: [] }, { languesInitiales: ["fr"] }).langues).toBeDefined();
    // En création, au moins une langue est obligatoire
    expect(validateFormuleForm({ ...VALEURS_VALIDES, langues: [] }).langues).toBeDefined();
  });

  it("traduit les codes métier des formules et retombe sur le message HTTP", () => {
    expect(messageErreurFormule(new ApiError(404, "x", "x", false, "FORMULE_INTROUVABLE"))).toContain("introuvable");
    expect(messageErreurFormule(new ApiError(409, "x", "x", false, "FORMULE_UTILISEE"))).toContain("utilisée");
    expect(messageErreurFormule(new ApiError(422, "x", "x", false, "FORMULE_INACTIVE"))).toContain("désactivée");
    expect(messageErreurFormule(new ApiError(422, "x", "x", false, "LANGUE_INCONNUE"))).toContain("langue");
    expect(messageErreurFormule(new ApiError(400, "Requête invalide", "Requête invalide"))).toBe("Requête invalide");
  });
});
