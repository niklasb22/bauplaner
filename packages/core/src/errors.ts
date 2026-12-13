export type DomainErrorCode = "ungueltig" | "konflikt" | "nicht_gefunden";

/** Fachlicher Fehler. Die Meldung ist deutsch, weil sie auch Nutzer und LLM lesen. */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
