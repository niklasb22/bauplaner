// Die Druckfassung des Projekts als HTML. Seitenumbruch und Inhaltsverzeichnis erledigt Paged.js.
import {
  type CostSummary,
  type DiaryDay,
  type ExportOptions,
  type ExportSection,
  internalUrl,
  mailAddresses,
  mailHref,
  type NoteInfo,
  type PositionNode,
  parseReference,
  type ReferenceKind,
  splitQuote,
  statusLabels,
  telHref,
  weatherSymbol,
} from "@bauplaner/core";
import { createContext, type ReactNode, useContext } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import type { Attachment, ExportData } from "./data.ts";
import { Gantt } from "./Gantt.tsx";
import { printableMail } from "./mailHtml.ts";
import { WeatherSign } from "./WeatherSymbol.tsx";

const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const money = (value: number | null) => (value === null ? "–" : euro.format(value));
const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("de-DE", {
        timeZone: "Europe/Berlin",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "–";
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("de-DE", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const monthName = (month: string) =>
  new Date(`${month}-01`).toLocaleDateString("de-DE", { timeZone: "UTC", month: "long", year: "numeric" });

const flatten = (nodes: PositionNode[], depth = 0): (PositionNode & { tiefe: number })[] =>
  nodes.flatMap((n) => [{ ...n, tiefe: depth }, ...flatten(n.kinder, depth + 1)]);

interface Props {
  data: ExportData;
  options: ExportOptions;
  attachments: Attachment[];
  today: string;
  /** Inhalt je E-Mail nach Prüfsumme. */
  mailBodies: Map<string, MailBody>;
}

export interface MailBody {
  text: string;
  /** Nur, wenn formatiert gedruckt werden soll und die E-Mail HTML enthält. */
  html: string | null;
}

/** Zitate fallen weg, wenn die zitierten Mails ohnehin davor stehen. */
function MailContent({ body, follows }: { body: MailBody | undefined; follows: boolean }) {
  if (!body) return null;
  const html = body.html && printableMail(body.html, { withoutQuotes: follows });
  // Bleibt vom HTML nichts Sichtbares übrig, hilft der reine Text.
  if (html && (html.includes("<img") || html.replace(/<[^>]*>/g, "").trim())) {
    return <div className="mailhtml" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <p className="mailtext">{follows ? splitQuote(body.text).neu : body.text}</p>;
}

/** Überschriften in Texten sind nur Schriftauszeichnung, sonst gerieten sie in die Gliederung des PDFs. */
const headings = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((level) => [
    `h${level}`,
    ({ children }: { children?: ReactNode }) => <div className={`heading heading-${level}`}>{children}</div>,
  ]),
);

/** Wohin eine Erwähnung springt: nur Ziele, die selbst im PDF stehen. */
type Target = (art: ReferenceKind | "kontakt", id: string) => string | null;

const Targets = createContext<Target>(() => null);

function Ref({ art, id, children }: { art: Parameters<Target>[0]; id: string; children: ReactNode }) {
  const href = useContext(Targets)(art, id);
  return href ? (
    <a className="jump" href={href}>
      {children}
    </a>
  ) : (
    children
  );
}

/** Aufzählung von Positionen oder Kontakten, jeder Eintrag springt für sich. */
const Refs = ({ art, items }: { art: Parameters<Target>[0]; items: { id: string; name: string }[] }) =>
  items.map((item, index) => (
    <span key={item.id}>
      {index > 0 && ", "}
      <Ref art={art} id={item.id}>
        {item.name}
      </Ref>
    </span>
  ));

/** Markdown wie in der App. Eingebettetes HTML wird nicht übernommen. */
function Text({ text, names }: { text: string; names: Map<string, string> }) {
  const target = useContext(Targets);
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        urlTransform={(url) => (internalUrl.test(url) ? url : defaultUrlTransform(url))}
        components={{
          ...headings,
          a({ href, children }) {
            const reference = href ? parseReference(href) : null;
            if (reference) {
              // Positionen tragen ihren aktuellen Namen, alles andere den Text des Verweises.
              const name = reference.art === "pos" ? names.get(reference.id) : undefined;
              const jump = target(reference.art, reference.id);
              return jump ? (
                <a className="jump reference" href={jump}>
                  {name ?? children}
                </a>
              ) : (
                <span className="reference">{name ?? children}</span>
              );
            }
            return href?.startsWith("file:") ? <span>{children}</span> : <a href={href}>{children}</a>;
          },
          img({ src, alt }) {
            const url = typeof src === "string" ? src : "";
            if (!url.startsWith("file:")) return <a href={url}>{alt || url}</a>;
            return <img src={`/img/${url.slice(5)}`} alt={alt ?? ""} />;
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Weather({ day }: { day: DiaryDay }) {
  const weather = day.wetter;
  if (!weather) return null;
  const number = (value: number) => value.toLocaleString("de-DE");
  const parts = [
    weather.condition,
    (weather.tMin !== null || weather.tMax !== null) &&
      `${weather.tMin === null ? "?" : number(weather.tMin)} bis ${weather.tMax === null ? "?" : number(weather.tMax)} °C`,
    weather.precipitationMm !== null && `${number(weather.precipitationMm)} mm Niederschlag`,
    weather.windMaxKmh !== null && `${number(weather.windMaxKmh)} km/h Wind`,
  ];
  // Wo es kein passendes Symbol gibt, sagt das Wort, worum es geht.
  const symbol = weatherSymbol(weather.condition);
  return (
    <p className="meta">
      {symbol ? <WeatherSign symbol={symbol} /> : "Wetter: "}
      {parts.filter(Boolean).join(", ")}
    </p>
  );
}

function Note({ note, names }: { note: NoteInfo; names: Map<string, string> }) {
  return (
    <div className="note">
      <h4>Gesprächsnotiz: {note.titel}</h4>
      {note.teilnehmer.length > 0 && (
        <p className="meta">
          Teilnehmer: <Refs art="kontakt" items={note.teilnehmer} />
        </p>
      )}
      <Text text={note.text} names={names} />
    </div>
  );
}

function Table({ head, rows, right = 0 }: { head: string[]; rows: ReactNode[]; right?: number }) {
  return (
    <table className={right ? `right-${right}` : undefined}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    dateStyle: "medium",
    timeStyle: "short",
  });

const Linked = ({ text, href }: { text: string; href: string | null }) =>
  href ? <a href={href}>{text}</a> : text;

const Empty = ({ text }: { text: string }) => <p className="meta">{text}</p>;

export function ExportDocument({ data, options, attachments, today, mailBodies }: Props) {
  const { projekt, kosten } = data;
  const has = (section: ExportSection) => options.abschnitte.includes(section);
  const positions = flatten(data.positionen);
  const names = new Map(positions.map((p) => [p.id, p.name]));
  const costs = new Map(kosten.positionen.map((row) => [row.id, row]));
  const dates = new Map(data.terminplan.zeilen.map((row) => [row.id, row]));
  const annex = new Map(attachments.flatMap((a) => a.ids.map((id) => [id, a.nummer] as const)));
  const annexLink = (id: string) =>
    annex.has(id) && (
      <a className="jump" href={`#anlage-${annex.get(id)}`}>
        Anlage {annex.get(id)}
      </a>
    );
  const months = [...new Set(data.tage.map((d) => d.datum.slice(0, 7)))];

  const anchors = new Set(
    [
      has("positionen") && positions.map((p) => `pos-${p.id}`),
      has("aufgaben") && data.aufgaben.map((t) => `aufgabe-${t.id}`),
      has("rechnungen") && data.rechnungen.map((r) => `rechnung-${r.id}`),
      has("angebote") && data.angebote.map((o) => `angebot-${o.id}`),
      // Jedes Dokument steht entweder bei den Dokumenten oder als Mail bei den Verläufen.
      has("dokumente") && data.dokumente.map((d) => `doc-${d.id}`),
      has("emails") && data.verlaeufe.flatMap((t) => t.mails.map((m) => `doc-${m.dokumentId}`)),
      has("wissen") && data.wissen.map((p) => `wiki-${p.id}`),
      has("kontakte") && data.kontakte.map((c) => `kontakt-${c.id}`),
    ].flatMap((list) => list || []),
  );
  const target: Target = (art, id) => (anchors.has(`${art}-${id}`) ? `#${art}-${id}` : null);
  const anchorId = (art: ReferenceKind | "kontakt", id: string) => `${art}-${id}`;

  /** Absender und Empfänger führen zum Kontakt mit dieser Adresse. */
  const byAddress = new Map(
    data.kontakte
      .filter((c) => !c.bauherr)
      .flatMap((c) =>
        [...mailAddresses({ from: c.email, to: [], cc: [] })].map((address) => [address, c.id] as const),
      ),
  );
  const addresses = (entries: string[]) =>
    entries.map((entry, index) => {
      const [address] = mailAddresses({ from: entry, to: [], cc: [] });
      const contact = address && byAddress.get(address);
      return (
        <span key={entry}>
          {index > 0 && ", "}
          {contact ? (
            <Ref art="kontakt" id={contact}>
              {entry}
            </Ref>
          ) : (
            entry
          )}
        </span>
      );
    });

  const sections = [
    has("positionen") && { id: "positionen", titel: "Positionen" },
    has("terminplan") && { id: "terminplan", titel: "Terminplan" },
    has("kosten") && { id: "kosten", titel: "Kostenübersicht" },
    has("tagebuch") && {
      id: "tagebuch",
      titel: "Bautagebuch",
      unter: months.map((m) => ({ id: `monat-${m}`, titel: monthName(m) })),
    },
    has("aufgaben") && { id: "aufgaben", titel: "Aufgaben" },
    has("rechnungen") && { id: "rechnungen", titel: "Rechnungen" },
    has("angebote") && { id: "angebote", titel: "Angebote" },
    has("dokumente") && { id: "dokumente", titel: "Dokumente und Pläne" },
    has("emails") && { id: "emails", titel: "E-Mail-Verläufe" },
    has("wissen") && {
      id: "wissen",
      titel: "Wissensdatenbank",
      unter: data.wissen
        .filter((p) => p.pfad.length === 0)
        .map((p) => ({ id: anchorId("wiki", p.id), titel: p.titel })),
    },
    has("kontakte") && { id: "kontakte", titel: "Kontakte" },
    attachments.length > 0 && { id: "anlagen", titel: "Anlagen" },
  ].filter((s) => s !== false);

  const summary = (label: string, value: CostSummary[keyof CostSummary]) => (
    <tr>
      <th>{label}</th>
      <td>{money(value)}</td>
    </tr>
  );

  return (
    <Targets value={target}>
      {has("deckblatt") && (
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
      )}

      {has("inhalt") && (
        <section className="toc">
          <h2>Inhalt</h2>
          <ul>
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.titel}</a>
                {"unter" in s && s.unter && (
                  <ul>
                    {s.unter.map((u) => (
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
      )}

      {has("positionen") && (
        <section>
          <h2 id="positionen">Positionen</h2>
          {positions.length === 0 ? (
            <Empty text="Keine Positionen." />
          ) : (
            <Table
              right={2}
              head={["Position", "Status", "Fortschritt", "Termin", "Kontakt", "Schätzung", "Prognose"]}
              rows={positions.map((p) => {
                const plan = dates.get(p.id);
                return (
                  <tr
                    key={p.id}
                    id={anchorId("pos", p.id)}
                    className={p.kinder.length > 0 ? "group" : undefined}
                  >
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
          )}
        </section>
      )}

      {has("terminplan") && (
        <section>
          <h2 id="terminplan">Terminplan</h2>
          {data.terminplan.zeilen.some((r) => r.start) ? (
            <>
              <p className="meta">
                {date(data.terminplan.projektstart)} bis {date(data.terminplan.ende)}. Ausgefüllt: erledigter
                Anteil. Rot: überfällig. Rote Linie: heute.
              </p>
              <Gantt rows={data.terminplan.zeilen} today={today} />
            </>
          ) : (
            <Empty text="Ohne Projektstart und Positionen gibt es keinen Terminplan." />
          )}
        </section>
      )}

      {has("kosten") && (
        <section>
          <h2 id="kosten">Kostenübersicht</h2>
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
        </section>
      )}

      {has("tagebuch") && (
        <section>
          <h2 id="tagebuch">Bautagebuch</h2>
          {(options.von || options.bis) && (
            <p className="meta">
              Zeitraum: {options.von ? date(options.von) : "Beginn"} bis{" "}
              {options.bis ? date(options.bis) : "heute"}
            </p>
          )}
          {data.tage.length === 0 && <Empty text="Keine Einträge." />}
          {months.map((month) => (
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
                      {entry && <Text text={entry.text} names={names} />}
                      {day.notizen.map((note) => (
                        <Note key={note.id} note={note} names={names} />
                      ))}
                      {day.aufgaben.map((task) => (
                        <p key={task.id} className="meta">
                          <Ref art="aufgabe" id={task.id}>
                            {task.status === "erledigt"
                              ? "Erledigt"
                              : task.status === "offen"
                                ? "Offene Aufgabe"
                                : "Geplante Aufgabe"}
                            : {task.titel}
                          </Ref>
                          {task.status === "offen" &&
                            task.termin! < today &&
                            ` (fällig am ${date(task.termin)})`}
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
                    </article>
                  );
                })}
            </div>
          ))}
        </section>
      )}

      {has("aufgaben") && (
        <section>
          <h2 id="aufgaben">Aufgaben</h2>
          {data.aufgaben.length === 0 && <Empty text="Keine Aufgaben." />}
          {data.aufgaben.map((task) => (
            <article key={task.id}>
              <h4 id={anchorId("aufgabe", task.id)}>{task.titel}</h4>
              <p className="meta">
                {task.erledigtAm
                  ? `Erledigt am ${date(task.erledigtAm)}`
                  : task.termin
                    ? `Offen, Zieltermin ${date(task.termin)}`
                    : "Offen, ohne Zieltermin"}
              </p>
              {task.beschreibung && <Text text={task.beschreibung} names={names} />}
            </article>
          ))}
        </section>
      )}

      {has("rechnungen") && (
        <section>
          <h2 id="rechnungen">Rechnungen</h2>
          {data.rechnungen.length === 0 ? (
            <Empty text="Keine Rechnungen." />
          ) : (
            <Table
              head={["Rechnungssteller", "Nummer", "Datum", "Fällig", "Status", "Positionen", "Betrag"]}
              rows={data.rechnungen.map((r) => (
                <tr key={r.id} id={anchorId("rechnung", r.id)}>
                  <td>
                    <Ref art="kontakt" id={r.kontakt.id}>
                      {r.kontakt.name}
                    </Ref>
                    {annex.has(r.id) && <div className="meta">{annexLink(r.id)}</div>}
                  </td>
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
          )}
        </section>
      )}

      {has("angebote") && (
        <section>
          <h2 id="angebote">Angebote</h2>
          {data.angebote.length === 0 ? (
            <Empty text="Keine Angebote." />
          ) : (
            <Table
              head={["Anbieter", "Datum", "Position", "Notiz", "Betrag"]}
              rows={data.angebote.map((o) => (
                <tr key={o.id} id={anchorId("angebot", o.id)}>
                  <td>
                    <Ref art="kontakt" id={o.kontakt.id}>
                      {o.kontakt.name}
                    </Ref>
                    {annex.has(o.id) && <div className="meta">{annexLink(o.id)}</div>}
                  </td>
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
          )}
        </section>
      )}

      {has("dokumente") && (
        <section>
          <h2 id="dokumente">Dokumente und Pläne</h2>
          {data.dokumente.length === 0 && <Empty text="Keine Dokumente." />}
          {data.dokumente.map((d) => (
            <article key={d.id}>
              <h3 id={anchorId("doc", d.id)}>{d.titel}</h3>
              <p className="meta">
                {d.plan ? `Plan, Fassung ${d.fassungen.length}` : "Dokument"} vom {date(d.datum)} ·{" "}
                {d.datei.name}
                {annex.has(d.id) && <> · {annexLink(d.id)}</>}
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
          ))}
        </section>
      )}

      {has("emails") && (
        <section>
          <h2 id="emails">E-Mail-Verläufe</h2>
          {data.verlaeufe.length === 0 && <Empty text="Keine E-Mails." />}
          {[...data.verlaeufe].reverse().map((thread) => (
            <div key={thread.id}>
              <h3>{thread.betreff}</h3>
              {thread.mails.map((mail, index) => (
                <div key={mail.dokumentId} id={anchorId("doc", mail.dokumentId)} className="mail">
                  <p className="meta">
                    <b>{addresses([mail.von])}</b> an {addresses(mail.an)}
                    {mail.kopie.length > 0 && <>, Kopie: {addresses(mail.kopie)}</>}
                    <br />
                    {mail.gesendet ? dateTime(mail.gesendet) : date(mail.datum)} · {mail.betreff}
                  </p>
                  <MailContent body={mailBodies.get(mail.hash)} follows={index > 0} />
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {has("wissen") && (
        <section>
          <h2 id="wissen">Wissensdatenbank</h2>
          {data.wissen.length === 0 && <Empty text="Keine Einträge." />}
          {data.wissen.map((page) => {
            const Heading = page.pfad.length === 0 ? "h3" : "h4";
            return (
              <article key={page.id}>
                <Heading id={anchorId("wiki", page.id)}>{page.titel}</Heading>
                {page.pfad.length > 0 && <p className="meta">{page.pfad.join(" › ")}</p>}
                <Text text={page.text} names={names} />
              </article>
            );
          })}
        </section>
      )}

      {has("kontakte") && (
        <section>
          <h2 id="kontakte">Kontakte</h2>
          {data.kontakte.length === 0 ? (
            <Empty text="Keine Kontakte." />
          ) : (
            <Table
              head={["Name", "Ansprechpartner", "Telefon", "E-Mail", "Notiz"]}
              rows={data.kontakte.map((c) => (
                <tr key={c.id} id={anchorId("kontakt", c.id)}>
                  <td>{c.name}</td>
                  <td>{c.ansprechpartner}</td>
                  <td>
                    <Linked text={c.telefon} href={telHref(c.telefon)} />
                  </td>
                  <td>
                    <Linked text={c.email} href={mailHref(c.email)} />
                  </td>
                  <td>{c.notiz}</td>
                </tr>
              ))}
            />
          )}
        </section>
      )}

      {attachments.length > 0 && (
        <section>
          <h2 id="anlagen">Anlagen</h2>
          <p className="meta">Die Originaldokumente folgen auf den nächsten Seiten.</p>
          <ul>
            {attachments.map((a) => (
              <li key={a.nummer} id={`anlage-${a.nummer}`}>
                Anlage {a.nummer}: {a.titel}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Targets>
  );
}
