// Bausteine der Druckfassung: Texte, Verweise, die im PDF anklickbar sind, Tabellen.
import {
  type ChatMessageInfo,
  type DiaryDay,
  internalUrl,
  mailAddresses,
  type NoteInfo,
  parseReference,
  type ReferenceKind,
  splitQuote,
  weatherSymbol,
} from "@bauplaner/core";
import { createContext, type ReactNode, useContext } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { printableMail } from "./mailHtml.ts";
import { WeatherSign } from "./WeatherSymbol.tsx";

export type AnchorKind = ReferenceKind | "kontakt";

/** ID des Elements, zu dem eine Erwähnung springt. */
export const anchorId = (art: AnchorKind, id: string) => `${art}-${id}`;

export interface Links {
  /** Nur Ziele, die selbst im PDF stehen. */
  anchors: Set<string>;
  /** Aktuelle Namen der Positionen. */
  names: Map<string, string>;
  /** Nummer der Anlage je Rechnung, Angebot oder Dokument. */
  annex: Map<string, number>;
  /** Kontakt je E-Mail-Adresse. */
  contacts: Map<string, string>;
}

export const LinkContext = createContext<Links>({
  anchors: new Set(),
  names: new Map(),
  annex: new Map(),
  contacts: new Map(),
});

function useTarget() {
  const { anchors } = useContext(LinkContext);
  return (art: AnchorKind, id: string) => (anchors.has(anchorId(art, id)) ? `#${anchorId(art, id)}` : null);
}

/** Springt zum Erwähnten, wenn es im PDF steht, sonst bleibt es Text. */
export function Ref({ art, id, children }: { art: AnchorKind; id: string; children: ReactNode }) {
  const href = useTarget()(art, id);
  return href ? (
    <a className="jump" href={href}>
      {children}
    </a>
  ) : (
    children
  );
}

/** Aufzählung von Positionen oder Kontakten, jeder Eintrag springt für sich. */
export const Refs = ({ art, items }: { art: AnchorKind; items: { id: string; name: string }[] }) =>
  items.map((item, index) => (
    <span key={item.id}>
      {index > 0 && ", "}
      <Ref art={art} id={item.id}>
        {item.name}
      </Ref>
    </span>
  ));

/** „Anlage N“, im fertigen PDF ein Sprung zum Trennblatt. Nichts, wenn nichts angehängt ist. */
export function AnnexLink({ id, prefix, line }: { id: string; prefix?: string; line?: boolean }) {
  const number = useContext(LinkContext).annex.get(id);
  if (number === undefined) return null;
  const link = (
    <>
      {prefix}
      <a className="jump" href={`#anlage-${number}`}>
        Anlage {number}
      </a>
    </>
  );
  return line ? <div className="meta">{link}</div> : link;
}

/** Absender und Empfänger einer E-Mail, mit Sprung zum Kontakt der Adresse. */
export function Addresses({ entries }: { entries: string[] }) {
  const { contacts } = useContext(LinkContext);
  return entries.map((entry, index) => {
    const [address] = mailAddresses({ from: entry, to: [], cc: [] });
    const contact = address && contacts.get(address);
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
}

/** Überschriften in Texten sind nur Schriftauszeichnung, sonst gerieten sie in die Gliederung des PDFs. */
const headings = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((level) => [
    `h${level}`,
    ({ children }: { children?: ReactNode }) => <div className={`heading heading-${level}`}>{children}</div>,
  ]),
);

/** Markdown wie in der App. Eingebettetes HTML wird nicht übernommen. */
export function Text({ text }: { text: string }) {
  const { names } = useContext(LinkContext);
  const target = useTarget();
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
              const name = (reference.art === "pos" && names.get(reference.id)) || children;
              const jump = target(reference.art, reference.id);
              return jump ? (
                <a className="jump reference" href={jump}>
                  {name}
                </a>
              ) : (
                <span className="reference">{name}</span>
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

export interface MailBody {
  text: string;
  /** Nur, wenn formatiert gedruckt werden soll und die E-Mail HTML enthält. */
  html: string | null;
}

/** Zitate fallen weg, wenn die zitierten Mails ohnehin davor stehen. */
export function MailContent({ body, follows }: { body: MailBody | undefined; follows: boolean }) {
  if (!body) return null;
  const html = body.html && printableMail(body.html, { withoutQuotes: follows });
  // Bleibt vom HTML nichts Sichtbares übrig, hilft der reine Text.
  if (html && (html.includes("<img") || html.replace(/<[^>]*>/g, "").trim())) {
    return <div className="mailhtml" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <p className="mailtext">{follows ? splitQuote(body.text).neu : body.text}</p>;
}

export function Weather({ day }: { day: DiaryDay }) {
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

export function Note({ note }: { note: NoteInfo }) {
  return (
    <div className="note">
      <h4>Gesprächsnotiz: {note.titel}</h4>
      {note.teilnehmer.length > 0 && (
        <p className="meta">
          Teilnehmer: <Refs art="kontakt" items={note.teilnehmer} />
        </p>
      )}
      <Text text={note.text} />
    </div>
  );
}

export function Table({ head, rows, right = 0 }: { head: string[]; rows: ReactNode[]; right?: number }) {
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

export const Linked = ({ text, href }: { text: string; href: string | null }) =>
  href ? <a href={href}>{text}</a> : text;

export const Empty = ({ text }: { text: string }) => <p className="meta">{text}</p>;

/** Sprungziel eines Tages in einem Chat. */
export const chatDayId = (dokumentId: string, datum: string) => `${dokumentId}-${datum}`;

/**
 * WhatsApp-Nachrichten als Sprechblasen für den Druck: eigene rechts, andere links mit Namen, Hinweise
 * mittig. Mit `days` steht vor jedem Tag dessen Datum als Sprungziel.
 */
export function ChatMessages({
  messages,
  days,
}: {
  messages: ChatMessageInfo[];
  days?: { dokumentId: string; label(datum: string): string };
}) {
  return (
    <div className="chat">
      {messages.map((m, index) => {
        const previous = messages[index - 1];
        const newDay = days && m.datum !== previous?.datum;
        const first = newDay || previous?.von !== m.von || previous?.datum !== m.datum;
        const fileName = m.anhang && /^[^\n]{1,200}\.[a-z0-9]{2,5}$/i.test(m.text);
        return (
          <div key={index}>
            {newDay && (
              <p className="chatday" id={anchorId("doc", chatDayId(days.dokumentId, m.datum))}>
                {days.label(m.datum)}
              </p>
            )}
            {m.von === null ? (
              <p className="chatsystem">{m.text}</p>
            ) : (
              <div className={m.ich ? "bubble me" : "bubble"}>
                {first && !m.ich && <div className="from">{m.von}</div>}
                {m.zitat && (
                  <div className="quote">
                    {m.zitat.von && <b>{m.zitat.von}: </b>}
                    {m.zitat.text}
                  </div>
                )}
                {m.anhang && (
                  <div className="attachment">
                    {m.anhang}
                    {fileName && `: ${m.text}`}
                  </div>
                )}
                {!fileName && m.text && <span className="text">{m.text}</span>}
                <span className="time">{m.zeit}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
