/** Valeurs acceptées par les formateurs de date : ISO, horodatage en millisecondes ou objet Date. */
export type ValeurDate = string | number | Date;

const OPTIONS_DATE: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" };
const OPTIONS_DATE_HEURE: Intl.DateTimeFormatOptions = {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};
const OPTIONS_HEURE: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};

/** Parties numériques d'une date dans le fuseau demandé (celui du navigateur si absent), ou null si invalide. */
function parties(
  valeur: ValeurDate,
  options: Intl.DateTimeFormatOptions,
  timeZone?: string,
): Record<string, string> | null {
  const date = valeur instanceof Date ? valeur : new Date(valeur);
  if (Number.isNaN(date.getTime())) return null;
  const formateur = new Intl.DateTimeFormat("fr-FR", timeZone ? { ...options, timeZone } : options);
  return Object.fromEntries(formateur.formatToParts(date).map((p) => [p.type, p.value]));
}

/** Date du jour au format AAAA-MM-JJ (valeur d'un <input type="date">), en heure locale. */
export function dateDuJourIso(): string {
  const now = new Date();
  // toISOString() renvoie la date UTC : on la décale du fuseau horaire local
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

/** « 2025-01-12T08:30:00Z » → « 12/01/2025 ». */
export function formatDateCourte(valeur: ValeurDate, timeZone?: string): string {
  const p = parties(valeur, OPTIONS_DATE, timeZone);
  return p ? `${p.day}/${p.month}/${p.year}` : "—";
}

/** « 2025-01-12T08:30:45Z » → « 12/01/2025 08:30:45 ». */
export function formatDateHeure(valeur: ValeurDate, timeZone?: string): string {
  const p = parties(valeur, OPTIONS_DATE_HEURE, timeZone);
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}` : "—";
}

/** « 2025-01-12T08:30:45Z » → « 08:30:45 ». */
export function formatHeure(valeur: ValeurDate, timeZone?: string): string {
  const p = parties(valeur, OPTIONS_HEURE, timeZone);
  return p ? `${p.hour}:${p.minute}:${p.second}` : "—";
}
