// Zahlen und Daten in der Druckfassung, deutsch und in der Zeitzone der Baustelle.

export const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export const money = (value: number | null) => (value === null ? "–" : euro.format(value));

export const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("de-DE", {
        timeZone: "Europe/Berlin",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "–";

/** Ein Kalendertag wie „Dienstag, 2. März 2027“. */
export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** `2027-03` als „März 2027“. */
export const monthName = (month: string) =>
  new Date(`${month}-01`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" });

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    dateStyle: "medium",
    timeStyle: "short",
  });
