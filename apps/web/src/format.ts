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
