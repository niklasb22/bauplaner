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

/**
 * Link, der einen WhatsApp-Chat mit der Nummer öffnet, oder null. Deutsche Nummern nur, wenn es
 * Handynummern sind (015…, 016…, 017…); Festnetz hat selten WhatsApp. Ausländische Nummern immer.
 */
export function whatsappHref(phone: string): string | null {
  const text = phone.trim();
  let digits = (text.startsWith("+") ? text.replace(/\(0\)/g, "") : text).replace(/\D/g, "");
  if (text.startsWith("+")) {
    // schon international
  } else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `49${digits.slice(1)}`;
  else return null;
  if (digits.length < 8) return null;
  if (digits.startsWith("49") && !/^49(15|16|17)/.test(digits)) return null;
  return `https://wa.me/${digits}`;
}
