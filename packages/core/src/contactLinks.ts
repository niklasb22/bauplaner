/** `tel:`-Adresse zum Anklicken, oder null, wenn keine Rufnummer erkennbar ist. */
export function telHref(phone: string): string | null {
  const international = phone.trim().startsWith("+");
  // In „+49 (0) 30 …“ wird die Null nur ohne Ländervorwahl mitgewählt.
  const digits = (international ? phone.replace(/\(0\)/g, "") : phone).replace(/\D/g, "");
  return digits.length < 3 ? null : `tel:${international ? "+" : ""}${digits}`;
}

/** `mailto:`-Adresse zum Anklicken, oder null, wenn es keine E-Mail-Adresse ist. */
export function mailHref(email: string): string | null {
  const address = email.trim();
  return /^[^\s@<>,;?&]+@[^\s@<>,;?&]+$/.test(address) ? `mailto:${address}` : null;
}
