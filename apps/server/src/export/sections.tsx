// Die Abschnitte der Druckfassung in der Reihenfolge des PDFs. Jeder nennt die Sprungziele, die er enthält.
import {
  type CostSummary,
  type ExportOptions,
  type ExportSection,
  mailHref,
  type PositionNode,
  statusLabels,
  telHref,
} from "@bauplaner/core";
import { Fragment, type ReactNode } from "react";
import type { Attachment, ExportData } from "./data.ts";
import { date, dateTime, longDate, money, monthName } from "./format.ts";
import { Gantt } from "./Gantt.tsx";
import {
  Addresses,
  AnnexLink,
  anchorId,
  ChatMessages,
  chatDayId,
  Empty,
  Linked,
  type MailBody,
  MailContent,
  Note,
  Ref,
  Refs,
  Table,
  Text,
  Weather,
} from "./parts.tsx";

export interface Props {
  data: ExportData;
  options: ExportOptions;
  attachments: Attachment[];
  today: string;
  /** Inhalt je E-Mail nach Prüfsumme. */
  mailBodies: Map<string, MailBody>;
}

interface Section {
  id: ExportSection | "anlagen";
  titel: string;
  Body(props: Props): ReactNode;
  /** IDs der Elemente, zu denen Erwähnungen springen können. */
  anker?(data: ExportData): string[];
  /** Unterpunkte im Inhaltsverzeichnis. */
  unter?(data: ExportData): { id: string; titel: string }[];
}

export const flatten = (nodes: PositionNode[], depth = 0): (PositionNode & { tiefe: number })[] =>
  nodes.flatMap((n) => [{ ...n, tiefe: depth }, ...flatten(n.kinder, depth + 1)]);

const months = (data: ExportData) => [...new Set(data.tage.map((d) => d.datum.slice(0, 7)))];

export const SECTIONS: Section[] = [
  {
    id: "positionen",
    titel: "Positionen",
    Body: Positions,
    anker: (data) => flatten(data.positionen).map((p) => anchorId("pos", p.id)),
  },
  { id: "terminplan", titel: "Terminplan", Body: Schedule },
  { id: "kosten", titel: "Kostenübersicht", Body: Costs },
  {
    id: "tagebuch",
    titel: "Bautagebuch",
    Body: Diary,
    unter: (data) => months(data).map((m) => ({ id: `monat-${m}`, titel: monthName(m) })),
  },
  {
    id: "aufgaben",
    titel: "Aufgaben",
    Body: Tasks,
    anker: (data) => data.aufgaben.map((t) => anchorId("aufgabe", t.id)),
  },
  {
    id: "rechnungen",
    titel: "Rechnungen",
    Body: Invoices,
    anker: (data) => data.rechnungen.map((r) => anchorId("rechnung", r.id)),
  },
  {
    id: "angebote",
    titel: "Angebote",
    Body: Offers,
    anker: (data) => data.angebote.map((o) => anchorId("angebot", o.id)),
  },
  // Jedes Dokument steht entweder hier oder als Mail bei den Verläufen.
  {
    id: "dokumente",
    titel: "Dokumente und Pläne",
    Body: Documents,
    anker: (data) => data.dokumente.map((d) => anchorId("doc", d.id)),
  },
  {
    id: "emails",
    titel: "E-Mail-Verläufe",
    Body: Mails,
    anker: (data) => data.verlaeufe.flatMap((t) => t.mails.map((m) => anchorId("doc", m.dokumentId))),
  },
  {
    id: "chats",
    titel: "WhatsApp-Chats",
    Body: Chats,
    anker: (data) =>
      data.chats.flatMap((c) => [
        anchorId("doc", c.id),
        ...new Set(c.nachrichten.map((m) => anchorId("doc", chatDayId(c.id, m.datum)))),
      ]),
  },
  {
    id: "wissen",
    titel: "Wissensdatenbank",
    Body: Wiki,
    anker: (data) => data.wissen.map((p) => anchorId("wiki", p.id)),
    unter: (data) =>
      data.wissen
        .filter((p) => p.pfad.length === 0)
        .map((p) => ({ id: anchorId("wiki", p.id), titel: p.titel })),
  },
  {
    id: "kontakte",
    titel: "Kontakte",
    Body: Contacts,
    anker: (data) => data.kontakte.map((c) => anchorId("kontakt", c.id)),
  },
  { id: "anlagen", titel: "Anlagen", Body: Annexes },
];

export function Cover({ data, today }: Props) {
  const { projekt } = data;
  return (
    <section className="cover">
      <h1>{projekt.name}</h1>
      <p className="subtitle">Baudokumentation</p>
      <p>
        {projekt.ort && (
          <>
            {projekt.ort.name}
            <br />
          </>
        )}
        {projekt.projektstart && (
          <>
            Projektstart {date(projekt.projektstart)}
            <br />
          </>
        )}
        Stand {date(today)}
      </p>
    </section>
  );
}

export function Contents({ sections, data }: { sections: Section[]; data: ExportData }) {
  return (
    <section className="toc">
      <h2>Inhalt</h2>
      <ul>
        {sections.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`}>{s.titel}</a>
            {s.unter && (
              <ul>
                {s.unter(data).map((u) => (
                  <li key={u.id}>
                    <a href={`#${u.id}`}>{u.titel}</a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Positions({ data }: Props) {
  const positions = flatten(data.positionen);
  const costs = new Map(data.kosten.positionen.map((row) => [row.id, row]));
  const dates = new Map(data.terminplan.zeilen.map((row) => [row.id, row]));
  if (positions.length === 0) return <Empty text="Keine Positionen." />;
  return (
    <Table
      right={2}
      head={["Position", "Status", "Fortschritt", "Termin", "Kontakt", "Schätzung", "Prognose"]}
      rows={positions.map((p) => {
        const plan = dates.get(p.id);
        return (
          <tr key={p.id} id={anchorId("pos", p.id)} className={p.kinder.length > 0 ? "group" : undefined}>
            <td style={{ paddingLeft: 3 + p.tiefe * 10 }}>{p.name}</td>
            <td>{statusLabels[p.status]}</td>
            <td>{p.fortschritt} %</td>
            <td>{plan?.start ? `${date(plan.start)} – ${date(plan.ende)}` : "–"}</td>
            <td>
              {p.eigenleistung
                ? "Eigenleistung"
                : p.kontakt && (
                    <Ref art="kontakt" id={p.kontakt.id}>
                      {p.kontakt.name}
                    </Ref>
                  )}
            </td>
            <td>{money(costs.get(p.id)?.schaetzung ?? null)}</td>
            <td>{money(costs.get(p.id)?.prognose ?? null)}</td>
          </tr>
        );
      })}
    />
  );
}

function Schedule({ data, today }: Props) {
  const { terminplan } = data;
  if (!terminplan.zeilen.some((r) => r.start)) {
    return <Empty text="Ohne Projektstart und Positionen gibt es keinen Terminplan." />;
  }
  return (
    <>
      <p className="meta">
        {date(terminplan.projektstart)} bis {date(terminplan.ende)}. Ausgefüllt: erledigter Anteil. Rot:
        überfällig. Rote Linie: heute.
      </p>
      <Gantt rows={terminplan.zeilen} today={today} />
    </>
  );
}

function Costs({ data }: Props) {
  const { kosten } = data;
  const summary = (label: string, value: CostSummary[keyof CostSummary]) => (
    <tr>
      <th>{label}</th>
      <td>{money(value)}</td>
    </tr>
  );
  return (
    <>
      <table className="summary">
        <tbody>
          {summary("Ursprüngliche Schätzung", kosten.gesamt.urspruenglich)}
          {summary("Aktuelle Schätzung", kosten.gesamt.schaetzung)}
          {summary("Bezahlt", kosten.gesamt.bezahlt)}
          {summary("Offen", kosten.gesamt.offen)}
          {summary("Erwartet", kosten.gesamt.erwartet)}
          {summary("Prognose gesamt", kosten.gesamt.prognose)}
          {kosten.ohnePosition > 0 && summary("davon Rechnungen ohne Position", kosten.ohnePosition)}
          {kosten.ueberfaellig.anzahl > 0 &&
            summary(`Überfällig (${kosten.ueberfaellig.anzahl} Rechnungen)`, kosten.ueberfaellig.betrag)}
        </tbody>
      </table>
      {kosten.positionen.length > 0 && (
        <>
          <h3>Je Position</h3>
          <Table
            right={3}
            head={["Position", "Schätzung", "Rechnungen", "Prognose"]}
            rows={kosten.positionen.map((row) => (
              <tr key={row.id} className={row.hatKinder ? "group" : undefined}>
                <td style={{ paddingLeft: 3 + row.tiefe * 10 }}>
                  <Ref art="pos" id={row.id}>
                    {row.name}
                  </Ref>
                </td>
                <td>{money(row.schaetzung)}</td>
                <td>{money(row.rechnungen)}</td>
                <td>{money(row.prognose)}</td>
              </tr>
            ))}
          />
        </>
      )}
    </>
  );
}

const taskLabel = { erledigt: "Erledigt", offen: "Offene Aufgabe", geplant: "Geplante Aufgabe" };

function Diary({ data, options, today }: Props) {
  const printedChats = new Set(data.chats.map((c) => c.id));
  return (
    <>
      {(options.von || options.bis) && (
        <p className="meta">
          Zeitraum: {options.von ? date(options.von) : "Beginn"} bis{" "}
          {options.bis ? date(options.bis) : "heute"}
        </p>
      )}
      {data.tage.length === 0 && <Empty text="Keine Einträge." />}
      {months(data).map((month) => (
        <div key={month}>
          <h3 id={`monat-${month}`}>{monthName(month)}</h3>
          {data.tage
            .filter((d) => d.datum.startsWith(month))
            .map((day) => {
              const entry = day.eintrag?.archiviert ? null : day.eintrag;
              return (
                <article key={day.datum}>
                  <h4 className="day">{longDate(day.datum)}</h4>
                  <Weather day={day} />
                  {entry && entry.felder.length > 0 && (
                    <p className="meta">
                      {entry.felder.map((f) => `${f.bezeichnung}: ${f.anzeige}`).join(" · ")}
                    </p>
                  )}
                  {entry && <Text text={entry.text} />}
                  {day.notizen.map((note) => (
                    <Note key={note.id} note={note} />
                  ))}
                  {day.aufgaben.map((task) => (
                    <p key={task.id} className="meta">
                      <Ref art="aufgabe" id={task.id}>
                        {taskLabel[task.status]}: {task.titel}
                      </Ref>
                      {task.status === "offen" && task.termin! < today && ` (fällig am ${date(task.termin)})`}
                    </p>
                  ))}
                  {day.plaene.map((plan) => (
                    <p key={`${plan.dokumentId}-${plan.nummer}`} className="meta">
                      <Ref art="doc" id={plan.dokumentId}>
                        Plan „{plan.titel}“, Fassung {plan.nummer}
                      </Ref>
                      {plan.aenderung && `: ${plan.aenderung}`}
                    </p>
                  ))}
                  {day.mails.map((mail) => (
                    <p key={mail.dokumentId} className="meta">
                      <Ref art="doc" id={mail.dokumentId}>
                        E-Mail von {mail.von}: {mail.betreff}
                      </Ref>
                    </p>
                  ))}
                  {day.chats.map((chat) =>
                    // Steht der Chat in seinem Abschnitt, genügt der Sprung dorthin.
                    printedChats.has(chat.dokumentId) ? (
                      <p key={chat.dokumentId} className="meta">
                        <Ref art="doc" id={chatDayId(chat.dokumentId, day.datum)}>
                          {chat.titel}
                        </Ref>
                        : {count(chat.nachrichten.filter((m) => m.von).length, "Nachricht", "Nachrichten")}
                      </p>
                    ) : (
                      <div key={chat.dokumentId}>
                        <p className="meta">{chat.titel}</p>
                        <ChatMessages messages={chat.nachrichten} />
                      </div>
                    ),
                  )}
                </article>
              );
            })}
        </div>
      ))}
    </>
  );
}

function Tasks({ data }: Props) {
  if (data.aufgaben.length === 0) return <Empty text="Keine Aufgaben." />;
  return data.aufgaben.map((task) => (
    <article key={task.id}>
      <h4 id={anchorId("aufgabe", task.id)}>{task.titel}</h4>
      <p className="meta">
        {task.erledigtAm
          ? `Erledigt am ${date(task.erledigtAm)}`
          : task.termin
            ? `Offen, Zieltermin ${date(task.termin)}`
            : "Offen, ohne Zieltermin"}
        {task.position && (
          <>
            {" · "}
            <Ref art="pos" id={task.position.id}>
              {task.position.pfad}
            </Ref>
          </>
        )}
        {task.kontakt && (
          <>
            {" · "}
            <Ref art="kontakt" id={task.kontakt.id}>
              {task.kontakt.name}
            </Ref>
          </>
        )}
      </p>
      {task.beschreibung && <Text text={task.beschreibung} />}
    </article>
  ));
}

/** Rechnungssteller oder Anbieter, darunter die Anlage mit dem Original. */
const Issuer = ({ id, kontakt }: { id: string; kontakt: { id: string; name: string } }) => (
  <td>
    <Ref art="kontakt" id={kontakt.id}>
      {kontakt.name}
    </Ref>
    <AnnexLink id={id} line />
  </td>
);

function Invoices({ data }: Props) {
  if (data.rechnungen.length === 0) return <Empty text="Keine Rechnungen." />;
  return (
    <Table
      head={["Rechnungssteller", "Nummer", "Datum", "Fällig", "Status", "Positionen", "Betrag"]}
      rows={data.rechnungen.map((r) => (
        <tr key={r.id} id={anchorId("rechnung", r.id)}>
          <Issuer id={r.id} kontakt={r.kontakt} />
          <td>{r.nummer}</td>
          <td>{date(r.datum)}</td>
          <td>{date(r.faellig)}</td>
          <td>
            {r.status}
            {r.ueberfaellig && " (überfällig)"}
          </td>
          <td>
            {r.aufteilung.map((a, index) => (
              <span key={a.positionId}>
                {index > 0 && "; "}
                <Ref art="pos" id={a.positionId}>
                  {a.pfad}
                </Ref>
                : {money(a.betrag)}
              </span>
            ))}
          </td>
          <td className="amount">{money(r.betrag)}</td>
        </tr>
      ))}
    />
  );
}

function Offers({ data }: Props) {
  if (data.angebote.length === 0) return <Empty text="Keine Angebote." />;
  return (
    <Table
      head={["Anbieter", "Datum", "Position", "Notiz", "Betrag"]}
      rows={data.angebote.map((o) => (
        <tr key={o.id} id={anchorId("angebot", o.id)}>
          <Issuer id={o.id} kontakt={o.kontakt} />
          <td>{date(o.datum)}</td>
          <td>
            <Ref art="pos" id={o.positionId}>
              {o.pfad}
            </Ref>
          </td>
          <td>{o.notiz}</td>
          <td className="amount">{money(o.betrag)}</td>
        </tr>
      ))}
    />
  );
}

function Documents({ data }: Props) {
  if (data.dokumente.length === 0) return <Empty text="Keine Dokumente." />;
  return data.dokumente.map((d) => (
    <article key={d.id}>
      <h3 id={anchorId("doc", d.id)}>{d.titel}</h3>
      <p className="meta">
        {d.plan ? `Plan, Fassung ${d.fassungen.length}` : "Dokument"} vom {date(d.datum)} · {d.datei.name}
        <AnnexLink id={d.id} prefix=" · " />
      </p>
      {d.positionen.length > 0 && (
        <p className="meta">
          Positionen: <Refs art="pos" items={d.positionen.map((p) => ({ id: p.id, name: p.pfad }))} />
        </p>
      )}
      {d.beschreibung && <p>{d.beschreibung}</p>}
      {d.plan &&
        d.fassungen
          .filter((f) => f.aenderung)
          .map((f) => (
            <p key={f.nummer} className="meta">
              Fassung {f.nummer} vom {date(f.datum)}: {f.aenderung}
            </p>
          ))}
      {d.datei.mimeType.startsWith("image/") && (
        <div className="markdown">
          <img src={`/img/${d.datei.hash}`} alt={d.titel} />
        </div>
      )}
    </article>
  ));
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Chats({ data }: Props) {
  if (data.chats.length === 0) return <Empty text="Keine WhatsApp-Nachrichten." />;
  return data.chats.map((chat) => (
    <article key={chat.id}>
      <h3 id={anchorId("doc", chat.id)}>{chat.titel}</h3>
      <p className="meta">
        {[
          count(chat.nachrichten.filter((m) => m.von).length, "Nachricht", "Nachrichten"),
          `${date(chat.nachrichten[0]!.datum)} – ${date(chat.nachrichten.at(-1)!.datum)}`,
          chat.chat?.exportiert && `exportiert am ${date(chat.chat.exportiert.slice(0, 10))}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        {chat.chat && chat.chat.kontakte.length > 0 && (
          <>
            {" · "}
            <Refs art="kontakt" items={chat.chat.kontakte} />
          </>
        )}
        <br />
        Eigene Nachrichten stehen rechts.
      </p>
      <ChatMessages messages={chat.nachrichten} days={{ dokumentId: chat.id, label: longDate }} />
    </article>
  ));
}

function Mails({ data, mailBodies }: Props) {
  if (data.verlaeufe.length === 0) return <Empty text="Keine E-Mails." />;
  return [...data.verlaeufe].reverse().map((thread) => (
    <div key={thread.id}>
      <h3>{thread.betreff}</h3>
      {thread.mails.map((mail, index) => (
        <div key={mail.dokumentId} id={anchorId("doc", mail.dokumentId)} className="mail">
          <p className="meta">
            <b>
              <Addresses entries={[mail.von]} />
            </b>{" "}
            an <Addresses entries={mail.an} />
            {mail.kopie.length > 0 && (
              <>
                , Kopie: <Addresses entries={mail.kopie} />
              </>
            )}
            <br />
            {mail.gesendet ? dateTime(mail.gesendet) : date(mail.datum)} · {mail.betreff}
          </p>
          <MailContent body={mailBodies.get(mail.hash)} follows={index > 0} />
        </div>
      ))}
    </div>
  ));
}

function Wiki({ data }: Props) {
  if (data.wissen.length === 0) return <Empty text="Keine Einträge." />;
  return data.wissen.map((page) => {
    const Heading = page.pfad.length === 0 ? "h3" : "h4";
    return (
      <article key={page.id}>
        <Heading id={anchorId("wiki", page.id)}>{page.titel}</Heading>
        {page.pfad.length > 0 && <p className="meta">{page.pfad.join(" › ")}</p>}
        <Text text={page.text} />
      </article>
    );
  });
}

/** Mehrere Nummern oder Adressen, jede in eigener Zeile und anklickbar. */
const Entries = ({ items, href }: { items: string[]; href: (text: string) => string | null }) =>
  items.map((item, i) => (
    <Fragment key={item}>
      {i > 0 && <br />}
      <Linked text={item} href={href(item)} />
    </Fragment>
  ));

function Contacts({ data }: Props) {
  if (data.kontakte.length === 0) return <Empty text="Keine Kontakte." />;
  return (
    <Table
      head={["Name", "Ansprechpartner", "Telefon", "E-Mail", "Notiz"]}
      rows={data.kontakte.map((c) => (
        <tr key={c.id} id={anchorId("kontakt", c.id)}>
          <td>{c.name}</td>
          <td>{c.ansprechpartner}</td>
          <td>
            <Entries items={c.telefon} href={telHref} />
          </td>
          <td>
            <Entries items={c.email} href={mailHref} />
          </td>
          <td>{c.notiz}</td>
        </tr>
      ))}
    />
  );
}

function Annexes({ attachments }: Props) {
  return (
    <>
      <p className="meta">Die Originaldokumente folgen auf den nächsten Seiten.</p>
      <ul>
        {attachments.map((a) => (
          <li key={a.nummer} id={`anlage-${a.nummer}`}>
            Anlage {a.nummer}: {a.titel}
          </li>
        ))}
      </ul>
    </>
  );
}
