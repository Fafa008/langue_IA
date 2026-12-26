import {
  ajouterJours,
  ateliersParJour,
  bornesPeriode,
  debutDuJour,
  decalerPeriode,
  estJour,
  estPeriodeCourante,
  joursAffiches,
  jourDuCentre,
  libellePeriode,
} from "@/lib/calendrier";
import { detail } from "@/test/reservations";

describe("calendrier des ateliers", () => {
  it("jour du centre : 22 h UTC est déjà le lendemain à Antananarivo", () => {
    expect(jourDuCentre("2026-12-14T20:59:00Z")).toBe("2026-12-14");
    expect(jourDuCentre("2026-12-14T21:00:00Z")).toBe("2026-12-15");
    expect(new Date(debutDuJour("2026-12-15")).toISOString()).toBe("2026-12-14T21:00:00.000Z");
  });

  it("refuse une date inexistante ou mal formée", () => {
    expect(estJour("2028-02-29")).toBe(true);
    for (const valeur of [null, "", "2026-02-31", "2026-13-01", "14/12/2026"]) expect(estJour(valeur)).toBe(false);
  });

  it("semaine : du lundi au dimanche, même à cheval sur deux années", () => {
    const jours = joursAffiches("semaine", "2027-01-03"); // un dimanche
    expect([jours[0], jours[6], jours.length]).toEqual(["2026-12-28", "2027-01-03", 7]);
  });

  it("mois : semaines entières qui couvrent le mois", () => {
    const decembre = joursAffiches("mois", "2026-12-15");
    expect([decembre[0], decembre[decembre.length - 1], decembre.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    // Février 2027 commence un lundi et finit un dimanche : 4 semaines exactement
    expect(joursAffiches("mois", "2027-02-10")).toHaveLength(28);
    // Mai 2027 déborde sur 6 semaines
    expect(joursAffiches("mois", "2027-05-31")).toHaveLength(42);
  });

  it("bornes exactes pour les cartes d'une semaine ou d'un mois", () => {
    expect(bornesPeriode("semaine", "2027-01-03")).toEqual({
      premierJour: "2026-12-28",
      dernierJour: "2027-01-03",
    });
    expect(bornesPeriode("mois", "2026-12-15")).toEqual({
      premierJour: "2026-12-01",
      dernierJour: "2026-12-31",
    });
  });

  it("navigation : semaine et mois suivants, sans sauter un mois court", () => {
    expect(decalerPeriode("semaine", "2026-12-31", 1)).toBe("2027-01-04");
    expect(decalerPeriode("mois", "2027-01-31", 1)).toBe("2027-02-01");
    expect(decalerPeriode("mois", "2027-01-31", -1)).toBe("2026-12-01");
    expect(ajouterJours("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("période courante : pas de retour avant aujourd'hui", () => {
    expect(estPeriodeCourante("semaine", "2026-12-20", "2026-12-15")).toBe(true);
    expect(estPeriodeCourante("semaine", "2026-12-21", "2026-12-15")).toBe(false);
    expect(estPeriodeCourante("mois", "2026-12-31", "2026-12-15")).toBe(true);
    expect(estPeriodeCourante("mois", "2027-01-01", "2026-12-15")).toBe(false);
  });

  it("libellés et regroupement par jour du centre", () => {
    expect(libellePeriode("mois", "2026-12-15")).toBe("01/12/2026 – 31/12/2026");
    expect(libellePeriode("semaine", "2026-12-15")).toBe("14/12/2026 – 20/12/2026");
    const tard = detail({ idAtelier: 1, dateHeure: "2026-12-14T22:00:00Z" });
    const matin = detail({ idAtelier: 2, dateHeure: "2026-12-15T06:00:00Z" });
    expect(ateliersParJour([tard, matin]).get("2026-12-15")).toEqual([tard, matin]);
  });
});
