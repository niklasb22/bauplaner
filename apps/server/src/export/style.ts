// Druckgestaltung. @page und target-counter wertet Paged.js aus.
export const STYLE = `
@page {
  size: A4;
  margin: 18mm 15mm 20mm;
  @bottom-center {
    content: "Seite " counter(page) " von " counter(pages);
    font: 9px system-ui, "DejaVu Sans", sans-serif;
    color: #666;
  }
}
body { font: 10pt/1.45 system-ui, "Segoe UI", "DejaVu Sans", sans-serif; color: #1a1a1a; margin: 0; }
section { break-before: page; }
section:first-of-type { break-before: auto; }
h1, h2, h3, h4 { line-height: 1.25; break-after: avoid; }
h2 { font-size: 18pt; border-bottom: 2px solid #257de0; padding-bottom: 4px; margin: 0 0 12px; }
h3 { font-size: 13pt; margin: 18px 0 8px; }
h4 { font-size: 10.5pt; margin: 10px 0 4px; }
p { margin: 0 0 6px; orphans: 2; widows: 2; }
a { color: inherit; }
.meta { color: #555; font-size: 9pt; }
.mail { margin: 0 0 10px; padding-left: 8px; border-left: 2px solid #ddd; }
.mailtext { white-space: pre-wrap; overflow-wrap: anywhere; margin: 2px 0 0; }

.cover { text-align: center; padding-top: 80mm; }
.cover h1 { font-size: 26pt; margin: 0 0 8px; text-wrap: balance; }
.cover .subtitle { font-size: 14pt; color: #257de0; margin-bottom: 40px; }

.toc ul { list-style: none; padding: 0; }
.toc ul ul { padding-left: 14px; font-size: 9.5pt; }
.toc li a { display: flex; justify-content: space-between; text-decoration: none; border-bottom: 1px dotted #bbb; padding: 3px 0; }
.toc li a::after { content: target-counter(attr(href url), page); }

table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 10px; }
th, td { border-bottom: 1px solid #ddd; padding: 3px; text-align: left; vertical-align: top; }
thead th { border-bottom: 1px solid #555; }
tr { break-inside: avoid; }
tr.group td { font-weight: 700; }
.amount { text-align: right; white-space: nowrap; }
table.right-2 th:nth-last-child(-n+2), table.right-2 td:nth-last-child(-n+2),
table.right-3 th:nth-last-child(-n+3), table.right-3 td:nth-last-child(-n+3) { text-align: right; white-space: nowrap; }
table.summary { width: 60%; font-size: 10pt; }
table.summary td { text-align: right; }

article { border-top: 1px solid #ddd; padding-top: 4px; margin-bottom: 14px; }
h2 + article, h2 + .meta + article { border-top: 0; }
h4.day { font-size: 11pt; color: #1b5fae; }
.weathersymbol svg { width: 15px; height: 15px; vertical-align: -3px; margin-right: 4px; }
.note { border-left: 3px solid #bbb; padding-left: 8px; margin: 8px 0; }
.heading { font-weight: 700; margin: 8px 0 4px; break-after: avoid; }
.heading-1, .heading-2, .heading-3 { font-size: 11pt; }
.markdown img { display: block; max-width: 100%; max-height: 75mm; margin: 6px 0; break-inside: avoid; }
.markdown pre { white-space: pre-wrap; font-size: 8.5pt; }
.reference { font-weight: 600; }
a.jump { color: #1b5fae; text-decoration: none; }

.mailhtml { overflow-wrap: anywhere; }
.mailhtml * { max-width: 100% !important; }
.mailhtml img { height: auto; }
.mailhtml table { width: auto; font-size: inherit; margin: 0; }
.mailhtml th, .mailhtml td { border-bottom: 0; padding: 1px 3px; }
.mailhtml blockquote { margin: 4px 0; padding-left: 8px; border-left: 2px solid #ddd; color: #555; }
.mailheading { font-weight: 700; margin: 6px 0 3px; }

.gantt { display: block; margin-bottom: 14px; break-inside: avoid; }
`;

/** Keine Seitenzahl auf dem Deckblatt. Eine benannte Seite dafür erzeugte eine leere Seite davor. */
export const COVER_STYLE = "@page :first { @bottom-center { content: none; } }";
