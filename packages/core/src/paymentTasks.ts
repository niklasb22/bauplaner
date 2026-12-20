import { formatCents } from "./money.ts";
import { referenceLink } from "./references.ts";
import type { Invoice, State, Task } from "./state.ts";

/** Die Rechnung ist die einzige Quelle für Zahlung, Fälligkeit und Archivstatus.
 * Aufgabe und Rechnung nutzen dieselbe UUID in ihren jeweiligen Verweisarten. */
export function paymentTask(state: State, invoice: Invoice): Task {
  const contact = state.contacts.get(invoice.contactId)?.name ?? "?";
  const title = [
    invoice.status === "bezahlt" ? "Rechnung bezahlt" : "Rechnung bezahlen",
    contact,
    invoice.number,
    formatCents(invoice.amountCents),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: invoice.id,
    invoiceId: invoice.id,
    title,
    description: referenceLink("rechnung", invoice.id, "Rechnung öffnen"),
    dueDate: invoice.dueDate,
    doneDate: invoice.status === "bezahlt" ? invoice.paidDate : null,
    contactId: invoice.contactId,
    positionId: invoice.shares.length === 1 ? invoice.shares[0]!.positionId : null,
    archived: invoice.archived,
  };
}

export function* allTasks(state: State): IterableIterator<Task> {
  yield* state.tasks.values();
  for (const invoice of state.invoices.values()) {
    if (invoice.status !== "erwartet") yield paymentTask(state, invoice);
  }
}
