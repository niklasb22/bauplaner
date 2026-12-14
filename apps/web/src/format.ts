import dayjs from "dayjs";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

/** Beträge kommen in Euro vom Server. */
export const formatMoney = (value: number | null) => (value === null ? "–" : euro.format(value));

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export const formatRange = (start: string, end: string) =>
  start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;

/** Props für alle Betragsfelder. */
export const moneyInput = {
  decimalSeparator: ",",
  thousandSeparator: ".",
  decimalScale: 2,
  suffix: " €",
  min: 0,
  hideControls: true,
  inputMode: "decimal",
} as const;

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;

/** „Freitag, 5. Dezember 2026“ */
export const longDate = (date: string) => dayjs(date).locale("de").format("dddd, D. MMMM YYYY");
