// HTML-Fassung einer E-Mail für den Druck. Sie steht mitten im Dokument, deshalb bleibt nur, was
// weder etwas ausführt oder nachlädt noch den Satz der übrigen Seiten verändern kann.
import sanitizeHtml from "sanitize-html";

/** Farben, Schriften und Abstände ohne url(...) und ohne negative Werte. */
const color = [/^(?!.*url)[\w#(),.%\s]+$/i];
const plain = [/^[\w\s.,%'"]+$/];
const styles = {
  color,
  "background-color": color,
  border: color,
  "border-top": color,
  "border-bottom": color,
  "border-left": color,
  "border-right": color,
  "font-family": [/^[\w\s,'"-]+$/],
  "font-size": [/^(\d{1,2}(\.\d+)?(px|pt|em|rem)|1?\d\d%|small|medium|large)$/],
  "font-style": plain,
  "font-weight": plain,
  "text-align": plain,
  "text-decoration": plain,
  "vertical-align": plain,
  padding: plain,
  "padding-left": plain,
  margin: plain,
  "margin-left": plain,
};

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];

export function printableMail(html: string, { withoutQuotes = false } = {}): string {
  return sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags.filter((tag) => !HEADINGS.includes(tag)),
      "img",
      "font",
      "center",
    ],
    allowedAttributes: {
      "*": ["style", "align", "valign", "bgcolor"],
      a: ["href"],
      div: ["class", "style"],
      font: ["color", "face"],
      img: ["src", "alt", "width", "height"],
      td: ["colspan", "rowspan", "style", "align", "valign", "bgcolor"],
      th: ["colspan", "rowspan", "style", "align", "valign", "bgcolor"],
    },
    allowedClasses: { div: ["mailheading", "gmail_quote"] },
    allowedStyles: { "*": styles },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    // Bilder nur, wenn sie in der E-Mail selbst stecken.
    allowedSchemesByTag: { img: ["data"] },
    nonTextTags: ["script", "style", "textarea", "option", "head", "title", "noscript"],
    // Überschriften würden sonst in den Lesezeichen des PDFs auftauchen.
    transformTags: Object.fromEntries(
      HEADINGS.map((tag) => [tag, () => ({ tagName: "div", attribs: { class: "mailheading" } })]),
    ),
    exclusiveFilter: (frame) =>
      (frame.tag === "img" && !frame.attribs.src) ||
      (withoutQuotes && (frame.tag === "blockquote" || /gmail_quote/.test(frame.attribs.class ?? ""))),
  });
}
