import type { ChatMessageInfo } from "@bauplaner/core";
import { IconFileText, IconMicrophone, IconPaperclip, IconPhoto, IconVideo } from "@tabler/icons-react";
import { Fragment, useLayoutEffect, useRef } from "react";
import { longDate } from "../format.ts";
import "./chat.css";

/** Anker eines Tages im Verlauf, z. B. für Links aus dem Tagebuch. */
export const chatDayAnchor = (datum: string) => `chat-${datum}`;

const attachmentIcons: Record<string, typeof IconPaperclip> = {
  Dokument: IconFileText,
  Datei: IconFileText,
  Bild: IconPhoto,
  Foto: IconPhoto,
  Video: IconVideo,
  Audio: IconMicrophone,
  Sprachnachricht: IconMicrophone,
};

/** Ein Anhang mit einem Dateinamen als Text zeigt den Namen; sonst ist der Text die Beschriftung. */
function Attachment({ message }: { message: ChatMessageInfo }) {
  const Icon = attachmentIcons[message.anhang!] ?? IconPaperclip;
  const fileName = /^[^\n]{1,200}\.[a-z0-9]{2,5}$/i.test(message.text);
  return (
    <>
      <div className="chat-attachment">
        <Icon size={18} aria-hidden style={{ flexShrink: 0 }} />
        <span className="chat-text">{fileName ? message.text : message.anhang}</span>
      </div>
      {!fileName && message.text && <span className="chat-text">{message.text}</span>}
    </>
  );
}

function Bubble({ message, first, names }: { message: ChatMessageInfo; first: boolean; names: boolean }) {
  const classes = ["chat-bubble", message.ich && "chat-me", first && "chat-first"].filter(Boolean);
  return (
    <div className={classes.join(" ")}>
      {first && names && !message.ich && <div className="chat-from">{message.von}</div>}
      {message.zitat && (
        <div className="chat-quote">
          {message.zitat.von && <div className="chat-from">{message.zitat.von}</div>}
          <div className="chat-text">{message.zitat.text}</div>
        </div>
      )}
      {message.anhang ? <Attachment message={message} /> : <span className="chat-text">{message.text}</span>}
      <span className="chat-time">{message.zeit}</span>
    </div>
  );
}

/**
 * Nachrichten als Sprechblasen: eigene rechts, andere links, Hinweise von WhatsApp mittig. Mit `scroll`
 * in einem eigenen Bereich, der beim Öffnen am angesprungenen Tag oder ganz unten steht.
 */
export function ChatView({
  messages,
  days = true,
  scroll = false,
}: {
  messages: ChatMessageInfo[];
  days?: boolean;
  scroll?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Namen nur, wenn mehr als eine andere Person schreibt.
  const names = new Set(messages.flatMap((m) => (m.von && !m.ich ? [m.von] : []))).size > 1;

  useLayoutEffect(() => {
    const box = ref.current;
    if (!scroll || !box) return;
    const target = decodeURIComponent(window.location.hash.slice(1));
    const day = target ? box.querySelector<HTMLElement>(`[id="${CSS.escape(target)}"]`) : null;
    box.scrollTop = day ? day.offsetTop - box.offsetTop : box.scrollHeight;
  }, [scroll]);

  return (
    <div
      ref={ref}
      className={scroll ? "chat chat-scroll" : "chat"}
      role="log"
      aria-label="Chatverlauf"
      tabIndex={scroll ? 0 : undefined}
    >
      {messages.map((message, index) => {
        const previous = messages[index - 1];
        const newDay = days && message.datum !== previous?.datum;
        const first = newDay || !previous || previous.von !== message.von || previous.datum !== message.datum;
        return (
          <Fragment key={index}>
            {newDay && (
              <div className="chat-day" id={chatDayAnchor(message.datum)}>
                {longDate(message.datum)}
              </div>
            )}
            {message.von === null ? (
              <div className="chat-system">{message.text}</div>
            ) : (
              <Bubble message={message} first={first} names={names} />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
