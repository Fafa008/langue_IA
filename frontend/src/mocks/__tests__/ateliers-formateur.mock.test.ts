import { ateliersFormateurMock } from "@/mocks/ateliers-formateur.mock";

describe("ateliersFormateurMock", () => {
  it("seulement les ateliers du formateur de démonstration (id 2), à venir puis passés, bien triés", async () => {
    const { aVenir, passes } = await ateliersFormateurMock.mesAteliers();
    const tous = [...aVenir, ...passes];
    expect(tous.length).toBeGreaterThan(0);
    expect(tous.every((a) => a.formateur.idUser === 2)).toBe(true);
    const debuts = aVenir.map((a) => Date.parse(a.dateHeure));
    expect(debuts).toEqual([...debuts].sort((a, b) => a - b));
    expect(aVenir.every((a) => Date.parse(a.dateHeure) > Date.now())).toBe(true);
  });

  it("liste les participants avec présence non renseignée, puis enregistre et relit un statut", async () => {
    const participants = await ateliersFormateurMock.presences(1);
    expect(participants.length).toBeGreaterThan(0);
    expect(participants[0]).toMatchObject({ statutPresence: "NON_RENSEIGNE", dateSaisiePresence: null });

    const idReservation = participants[0].idReservation;
    const enregistre = await ateliersFormateurMock.enregistrerPresence(1, idReservation, "ABSENT");
    expect(enregistre).toMatchObject({ idReservation, statutPresence: "ABSENT" });
    expect(enregistre.dateSaisiePresence).not.toBeNull();
    expect((await ateliersFormateurMock.presences(1))[0]).toMatchObject({
      idReservation,
      statutPresence: "ABSENT",
      dateSaisiePresence: enregistre.dateSaisiePresence,
    });
  });

  it("refuse une réservation inconnue (404)", async () => {
    await expect(ateliersFormateurMock.enregistrerPresence(1, 999999, "PRESENT")).rejects.toMatchObject({ status: 404 });
  });
});
