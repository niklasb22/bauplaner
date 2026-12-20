# Bauplaner – Umsetzungsplan

Version 1.0 · Stand 13.12.2026 · Grundlage: [spezifikation.md](spezifikation.md)

---

## 1. Architektur im Überblick

```
 Browser (Desktop / Handy)          Claude Desktop / Claude Code
          │  HTTP + SSE                        │  MCP (Streamable HTTP)
          ▼                                    ▼
 ┌─────────────────────────── Docker-Container ───────────────────────────┐
 │  Fastify-Server                                                         │
 │   ├─ /api/*     REST-Routen ─┐                                          │
 │   ├─ /mcp       MCP-Server ──┼──► Befehlsschicht (Commands + Queries)   │
 │   ├─ /events    SSE-Updates  │        │ prüft, erzeugt Ereignisse       │
 │   └─ /          Web-App (statisch)    ▼                                 │
 │                               Ereignisspeicher (SQLite, nur Anhängen)   │
 │                                       │                                 │
 │                                       ▼                                 │
 │                               Projektionen (im Speicher, aus Ereignissen│
 │                               berechnet) → Abfragen, Zeitreise, Suche   │
 │                                                                         │
 │  Dateispeicher (nach SHA-256)   Hintergrundjobs: Wetter, Auto-Backup     │
 │  PDF-Export (Chromium)                                                  │
 └──────────────────────────────── Volume /data ──────────────────────────┘
```

**Kernidee:** Es gibt genau **eine** Stelle, an der Daten geändert werden: die Befehlsschicht. Jeder Befehl ist einmal definiert (Eingabeschema, deutsche Beschreibung, Prüfung, erzeugte Ereignisse). Daraus entstehen automatisch die REST-Route für die Oberfläche **und** das MCP-Werkzeug. So können Oberfläche und LLM nie auseinanderlaufen (MCP-03, MCP-04).

## 2. Tech-Stack

Durchgehend **TypeScript**, damit Datenmodell, Prüfungen und Berechnungen nur einmal existieren und von Server, Web-App und MCP gemeinsam genutzt werden.

| Bereich               | Wahl                                                            | Begründung                                                                                                                          |
| --------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Laufzeit              | **Node.js 26 LTS**                                              | Langzeitsupport, offizielles MCP-SDK ist TypeScript                                                                                 |
| Paketverwaltung       | **pnpm** (Workspaces)                                           | Monorepo mit gemeinsamem Kernpaket                                                                                                  |
| Server                | **Fastify 5**                                                   | schnell, ausgereift, gute Schema-Integration                                                                                        |
| Schemas / Validierung | **Zod**                                                         | eine Definition für REST, MCP-Werkzeuge und Formulare                                                                               |
| Datenbank             | **SQLite** über **better-sqlite3**                              | eine Datei, transaktional, WAL, kein separater DB-Dienst                                                                            |
| Ereignisspeicher      | **eigene, schlanke Implementierung** (ca. 300 Zeilen)           | Node-Bibliotheken für Event Sourcing sind unausgereift. Der kritischste Teil der App soll vollständig verstanden und getestet sein. |
| MCP                   | **@modelcontextprotocol/sdk**                                   | offizielles SDK, Streamable HTTP                                                                                                    |
| Bilder                | **sharp**                                                       | Verkleinern, Vorschaubilder, EXIF-Drehung                                                                                           |
| PDF lesen (MCP)       | **unpdf**                                                       | Textextraktion aus Rechnungen/Angeboten                                                                                             |
| PDF erzeugen          | **Playwright (Chromium)** + **Paged.js**                        | Druckansicht als HTML rendern, inkl. Gantt, Diagrammen und Markdown. Paged.js liefert Seitenzahlen und Inhaltsverzeichnis.          |
| PDF zusammenfügen     | **pdf-lib**                                                     | Rechnungs- und Angebots-PDFs anhängen                                                                                               |
| ZIP                   | **yazl** / **yauzl**                                            | Backup streamend schreiben und lesen                                                                                                |
| Zeitgesteuerte Jobs   | **croner**                                                      | tägliches Backup, Wetter nachladen                                                                                                  |
| Wetter                | **Open-Meteo** (Forecast-, Archiv- und Geocoding-API)           | kostenlos, ohne Schlüssel, auch vergangene Tage                                                                                     |
| Frontend              | **React 19 + Vite**                                             | Standard, große Auswahl an Bausteinen                                                                                               |
| UI-Bibliothek         | **Mantine 9**                                                   | responsives Layout, Formulare, Datumsauswahl, Dropzone, Suche (Spotlight), Diagramme (Mantine Charts auf Recharts)                  |
| Daten im Frontend     | **TanStack Query** + **TanStack Router**                        | Caching, Invalidierung bei SSE-Updates, typsichere Routen                                                                           |
| Markdown-Editor       | **CodeMirror 6** (@uiw/react-codemirror)                        | stabil auf Mobilgeräten, `@`-Autovervollständigung für Positionen                                                                   |
| Markdown-Anzeige      | **react-markdown + remark-gfm**                                 | dieselbe Darstellung in App und PDF                                                                                                 |
| PDF-Ansicht           | **react-pdf** (pdf.js)                                          | funktioniert auch in iOS Safari, wo eingebettete PDFs nur die erste Seite zeigen                                                    |
| Gantt                 | **SVAR React Gantt** (MIT), Ausweichlösung **Frappe Gantt**     | nur zur Darstellung. Die Terminberechnung macht die App selbst.                                                                     |
| Tests                 | **Vitest** (Einheit/Integration), **Playwright** (Ende-zu-Ende) | Playwright ist ohnehin für den PDF-Export nötig                                                                                     |
| Container             | Docker, Multi-Stage, Basis `node:26-bookworm-slim` + Chromium   | linux/amd64                                                                                                                         |

**Was du installieren musst:**

- Zum Entwickeln: Node.js 26 LTS, pnpm (Version aus `package.json`), Docker, Git.
- Auf dem Server: nur Docker.

## 3. Datenhaltung im Detail

Dieser Abschnitt setzt das oberste Leitprinzip um und ist deshalb am ausführlichsten.

### 3.1 Verzeichnis `/data`

```
/data
├─ store/
│  ├─ events.db           Ereignisspeicher (SQLite, WAL)
│  └─ blobs/sha256/ab/…   Dateien nach Prüfsumme (Originale, Varianten)
├─ backups/               tägliche Backups (ZIP), letzte 30
├─ pre-restore/           automatisches Backup vor jedem Einspielen
└─ tmp/                   Zwischendateien (beim Start geleert)
```

`store/` fasst zusammen, was bei einer Wiederherstellung als Ganzes ausgetauscht wird. Das Datenverzeichnis selbst ist im Container ein Volume und kann nicht umbenannt werden.

### 3.2 Ereignisspeicher

Tabelle `events`:

| Spalte                   | Inhalt                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `seq`                    | fortlaufende globale Nummer (Primärschlüssel)                                            |
| `id`                     | UUIDv7 des Ereignisses                                                                   |
| `stream_id`              | betroffenes Objekt, z. B. `position-<uuid>`                                              |
| `stream_version`         | Version des Objekts. Eindeutig zusammen mit `stream_id`, das sichert den Konfliktschutz. |
| `type`, `schema_version` | z. B. `EstimateChanged`, `1`                                                             |
| `data`                   | Nutzdaten als JSON                                                                       |
| `meta`                   | Quelle (`ui` / `mcp` / `system`), Client, Korrelations-ID                                |
| `recorded_at`            | Zeitstempel (UTC)                                                                        |

Schutzmaßnahmen:

- **SQLite-Trigger** verbieten `UPDATE` und `DELETE` auf `events`. Selbst ein Programmierfehler kann keine Historie verändern.
- `journal_mode=WAL`, `synchronous=FULL`: Ein bestätigter Schreibvorgang übersteht auch einen Stromausfall.
- Alle Ereignisse eines Befehls werden in **einer** Transaktion geschrieben.
- **Konfliktschutz:** Die Oberfläche schickt mit jeder Änderung die Version mit, die sie zuletzt gesehen hat. Passt sie nicht mehr, antwortet der Server mit „Konflikt“, und die Oberfläche zeigt beide Stände (DS-08).
- Geldbeträge werden als **ganze Cent** gespeichert, um Rundungsfehler auszuschließen.

### 3.3 Versionierung der Ereignisse (DS-07)

- Jeder Ereignistyp hat ein Zod-Schema pro `schema_version`.
- Ändert sich ein Ereignis, kommt eine neue Version mit einem **Upcaster** (alte → neue Form beim Lesen). Gespeicherte Ereignisse werden nie umgeschrieben.
- Im Repository liegen **eingefrorene Beispiel-Ereignisprotokolle** aus jeder Version. Ein Test spielt sie bei jedem Build ab. Bricht ein Update alte Daten, schlägt der Build fehl.

### 3.4 Projektionen, Zeitreise und Suche

- Der gesamte Zustand wird **im Arbeitsspeicher** aus den Ereignissen berechnet. Beim Start werden alle Ereignisse abgespielt, danach wird jedes neue Ereignis sofort eingearbeitet.
- Für ein einzelnes Bauprojekt (realistisch unter 50.000 Ereignisse) dauert das Abspielen deutlich unter einer Sekunde. Es gibt **keine Lesedatenbank**, die migriert werden müsste. Eine geänderte Projektion wird einfach beim nächsten Start neu berechnet.
- **Zeitreise (DS-05):** Dieselben Projektionsfunktionen werden bis zu einem gewählten Ereignis abgespielt. Das Ergebnis ist schreibgeschützt und wird zwischengespeichert. Die Oberfläche zeigt dann ein deutliches Banner „Stand vom …“.
- **Zeitachse (DS-04):** Jeder Ereignistyp hat eine Funktion, die ihn als deutschen Satz beschreibt, z. B. „Kostenschätzung _Mauerwerk_ von 10.000 € auf 12.000 € geändert“.
- **Volltextsuche (TB-08):** MiniSearch-Index im Speicher, wird mit den Projektionen aktualisiert.
- Sollte das Abspielen je zu langsam werden, lassen sich Snapshots ergänzen, ohne das Datenmodell zu ändern.

### 3.5 Dateien

1. Upload wird nach `/data/tmp` gestreamt, dabei wird SHA-256 berechnet.
2. `fsync`, dann atomares Umbenennen nach `blobs/sha256/<hash>`. Existiert die Datei schon, bleibt sie unverändert.
3. Erst danach wird das Ereignis `FileStored` (Hash, Name, Typ, Größe) geschrieben.

Bricht der Vorgang zwischen 2 und 3 ab, bleibt höchstens eine ungenutzte Datei zurück. Es entsteht nie ein Verweis auf eine fehlende Datei.

**Bilder (TB-09):** Bei „Original“ wird die Datei unverändert gespeichert. Bei „verkleinert“ wird sie auf maximal 2560 px (lange Kante) verkleinert und mit JPEG-Qualität 85 gespeichert. In beiden Fällen entstehen Vorschaubilder mit 400 px und 1200 px. iPhones liefern beim Hochladen im Browser in der Regel JPEG. Kommt doch einmal HEIC an, wird das Original gespeichert und eine Vorschau versucht.

### 3.6 Backup und Wiederherstellung (DS-09 bis DS-11)

**Inhalt des ZIP-Archivs:**

- `events.jsonl`: alle Ereignisse, eine Zeile pro Ereignis. Lesbar und unabhängig von SQLite.
- `blobs/…`: alle Dateien.
- `manifest.json`: App-Version, Anzahl der Ereignisse, letzte `seq` und SHA-256 jeder Datei.

**Wiederherstellung:**

1. Archiv nach `/data/tmp` entpacken.
2. Alle Prüfsummen kontrollieren und alle Ereignisse probeweise abspielen.
3. Aktuellen Stand als Backup nach `/data/pre-restore/` sichern.
4. Neuen Stand über ein atomares Umbenennen des Verzeichnisses aktivieren.

Schlägt ein Schritt fehl, bleibt der alte Stand unberührt.

**Automatisches Backup:** täglich um 03:00 Uhr (konfigurierbar) mit demselben Format, die ältesten Backups über der Grenze werden entfernt.

## 4. Befehlsschicht und MCP

### 4.1 Aufbau eines Befehls

```ts
defineCommand({
  name: "schaetzung_aendern",
  beschreibung: "Ändert die Kostenschätzung einer Position. Beispiel: Mauerwerk EG auf 12.000 €, Begründung 'Angebot Müller'.",
  input: z.object({ position: PositionRef, betragCent: z.number().int(), begruendung: z.string().optional(), angebotId: z.string().optional() }),
  handle: (state, input) => [{ type: "EstimateChanged", data: { … } }],
});
```

- `PositionRef` akzeptiert eine ID **oder** einen eindeutigen Namen bzw. Pfad wie „Rohbau › Mauerwerk EG“. Ist der Name mehrdeutig, gibt es eine Fehlermeldung mit den Kandidaten (MCP-07).
- Aus der Befehlsliste entstehen automatisch die REST-Routen und die MCP-Werkzeuge. Abfragen (Lesen) funktionieren genauso.
- Fehlermeldungen sind deutsch und verständlich, weil sie auch das LLM liest.

### 4.2 MCP-Werkzeuge (Auszug)

- **Lesen:**
  - `projekt_uebersicht`: Kennzahlen, nächste Termine, offene Rechnungen
  - `positionen_suchen`, `position_lesen`
  - `tagebuch_lesen`, `suchen`
  - `terminplan_lesen`, `kosten_dashboard`
  - `rechnungen_auflisten`
  - `zeitachse_lesen`
  - `stand_lesen`: mit Zeitpunkt, also Zeitreise
  - `datei_lesen`: PDF als Text, Bild als Bildinhalt
- **Schreiben:** alle Befehle der Oberfläche, z. B. `position_anlegen`, `tageseintrag_schreiben`, `gespraechsnotiz_anlegen`, `fortschritt_setzen`, `schaetzung_aendern`, `rechnung_erfassen`, `rechnung_als_bezahlt_markieren`.
- **Dateien hochladen (MCP-06):** `datei_hochladen` nimmt Base64 an und ist für einzelne Fotos und PDFs gedacht. Für Claude Code gibt es zusätzlich einen HTTP-Upload-Endpunkt, den Claude Code per `curl` nutzen kann. Das ist bei großen Dateien deutlich sparsamer.

### 4.3 Anbindung der Clients (MCP-08)

- **Claude Code:** `claude mcp add --transport http bauplaner http://<server>:<port>/mcp`
- **Claude Desktop:** Direkt eingetragene Remote-Connectors werden über die Cloud von Anthropic verbunden und erreichen einen Server im lokalen Netz nicht. Deshalb wird der lokale Server über die Brücke `mcp-remote` in `claude_desktop_config.json` eingebunden (`npx mcp-remote http://<server>:<port>/mcp`). Dafür braucht der Desktop-Rechner Node.js. Die genaue Konfiguration kommt in die README.

## 5. Fachliche Berechnungen

Alle Berechnungen sind reine Funktionen im Kernpaket, ohne Datenbank, und vollständig mit Tests abgedeckt.

- **Vorwärtsplanung (ZP-03):**
  - Positionen werden topologisch sortiert. Ein Zyklus führt zur Ablehnung des Befehls.
  - Start = Maximum aus Projektstart, „frühestens am“ und dem Ende jedes Vorgängers plus Wartezeit.
  - Ende = Start + Dauer.
  - Ist ein tatsächlicher Start oder ein tatsächliches Ende erfasst, ersetzt es den berechneten Wert. Nachfolger rechnen vom Ist-Wert weiter.
  - Gerechnet wird in Kalendertagen. Nur Blatt-Positionen werden geplant, übergeordnete Positionen umspannen ihre Kinder.
- **Fortschritt (POS-05):** Mittelwert der Kinder, gewichtet nach Dauer, rekursiv. Haben alle Kinder die Dauer 0, wird ungewichtet gemittelt.
- **Prognose (KO-04):** Summe aller Rechnungsanteile der Position (inkl. _erwartet_) + aktuelle Schätzung × (1 − Fortschritt). Bei übergeordneten Positionen ist die Prognose die Summe der Kinder.
- **Warnung (KO-05):** Rechnungen > Schätzung × Fortschritt × 1,2 und mindestens 500 € Differenz (Schwellen konfigurierbar).
- **Rechnungsaufteilung (RE-05):** Prozentangaben werden in Cent umgerechnet. Der Rundungsrest geht an den größten Anteil, damit die Summe exakt stimmt.

## 6. Projektstruktur

```
bauplaner/
├─ packages/
│  └─ core/            Ereignisse, Schemas, Befehle, Projektionen, Berechnungen (ohne I/O)
├─ apps/
│  ├─ server/          Fastify, Ereignisspeicher, Dateien, MCP, Jobs, PDF-Export
│  └─ web/             React-App inkl. Druckansicht für den PDF-Export
├─ fixtures/
│  └─ event-logs/      eingefrorene Ereignisprotokolle für Kompatibilitätstests
├─ Dockerfile
├─ docker-compose.example.yml
├─ spezifikation.md
└─ umsetzungsplan.md
```

## 7. Phasen

Jede Phase endet mit einer lauffähigen Version im Docker-Container. Zu jeder fachlichen Phase gehören Oberfläche, MCP-Werkzeuge und Tests. MCP wird also nicht am Ende nachgerüstet.

### Phase 0 – Grundgerüst

- Git-Repository, pnpm-Monorepo, TypeScript-, Lint- und Format-Konfiguration
- Fastify liefert die Web-App aus, `/health`-Endpunkt
- Dockerfile (Multi-Stage), `docker-compose.example.yml` mit Volume `/data`
- **Fertig, wenn:** `docker compose up` startet eine leere Seite unter `http://localhost:3000`.

### Phase 1 – Datenfundament

- Ereignisspeicher mit Triggern, WAL, Transaktionen und Konfliktschutz
- Versionierung und Upcaster-Mechanismus, Kompatibilitätstest mit `fixtures/`
- Befehls- und Abfrageregistry, automatische REST-Routen
- MCP-Server-Grundgerüst, das Werkzeuge aus der Registry erzeugt
- Projektionen im Speicher, SSE-Benachrichtigung bei Änderungen
- Dateispeicher
- Backup-Download, Wiederherstellung und tägliches Auto-Backup
- **Fertig, wenn:**
  - Ein Absturztest (Prozess während des Schreibens beenden) keinen inkonsistenten Zustand hinterlässt.
  - Backup → Wiederherstellung → Backup zwei inhaltlich gleiche Archive ergibt.
  - `UPDATE` und `DELETE` auf `events` nachweislich scheitern.

Das Backup steht bewusst so früh im Plan: Ab der ersten echten Eingabe sind die Daten gesichert.

### Phase 2 – Positionen, Kontakte, Grundoberfläche

- Responsives App-Layout (Navigation als Seitenleiste am Desktop, Leiste unten am Handy)
- Positionsbaum: anlegen, umbenennen, verschieben, sortieren, archivieren, Status, Fortschritt, Dauer, Eigenleistung
- Kontaktverzeichnis mit Auswahl und Schnellanlage
- Zeitachse mit Filtern, Zeitreise-Ansicht mit Banner „Stand vom …“
- Einstellungen: Projektname, Projektstart
- MCP: Positionen und Kontakte lesen und schreiben, Zeitachse, `stand_lesen`
- **Fertig, wenn:** Eine Baustruktur am Handy und am Desktop gepflegt werden kann, jede Änderung in der Zeitachse steht und ein früherer Stand ansehbar ist.

### Phase 3 – Bautagebuch

- Tageseinträge mit Lese- und Schreibmodus, lokaler Entwurfsspeicherung und Kalendernavigation
- Bilder: Upload, Kamera, Zwischenablage, Abfrage Original/verkleinert, Vorschaubilder, Galerie
- `@`-Verweise auf Positionen (gespeichert als `[Name](pos:<id>)`, angezeigt mit aktuellem Namen) und Rückverweise
- Gesprächsnotizen mit Teilnehmern
- Benutzerdefinierte Felder (Definition in den Einstellungen, Erfassung im Eintrag)
- Wetter: Ortssuche, Abruf, Kennzeichnung _vorläufig_, Nachladen am Folgetag, Wiederholung bei Ausfall
- Volltextsuche
- MCP: Tagebuch lesen und schreiben, Bilder hochladen, Suche
- **Fertig, wenn:** Ein Eintrag inklusive Foto am Handy auf der Baustelle in unter einer Minute angelegt werden kann und das Wetter automatisch erscheint.

### Phase 4 – Terminplan

- Planungsfunktion im Kernpaket (inkl. Zyklenerkennung) mit umfangreichen Tests
- Abhängigkeiten mit Wartezeit, „frühestens am“, Ist-Termine
- Gantt-Ansicht (Desktop) und Listenansicht (Handy)
- Kurzer Test von SVAR Gantt zu Beginn der Phase. Bei Problemen wird auf Frappe Gantt gewechselt.
- MCP: Terminplan lesen, Dauern, Abhängigkeiten und Ist-Termine setzen
- **Fertig, wenn:** Das Ändern einer Dauer alle Nachfolger korrekt verschiebt, sichtbar im Gantt.

### Phase 5 – Kosten und Rechnungen

- Schätzungen mit Verlauf und Angebotsverweis
- Angebote mit PDF
- Rechnungen: Status, PDF-Pflicht ab _offen_, Aufteilung auf mehrere Positionen mit Summenprüfung, Liste mit Filtern, Überfälligkeit
- Prognose und Warnhinweis
- Kosten-Dashboard mit Kennzahlen, Abweichungen und Prognoseverlauf
- PDF-Ansicht in der App
- MCP: Kostenwerkzeuge, `datei_lesen` (Rechnung auslesen), HTTP-Upload-Endpunkt
- **Fertig, wenn:** Das Beispiel aus KO-04 (10.000 € / 50 % / 6.000 € → 11.000 €) im Dashboard erscheint und Claude aus einem hochgeladenen Rechnungs-PDF eine vollständig erfasste Rechnung anlegen kann.

### Phase 6 – PDF-Export

- Druckansicht in der Web-App mit Paged.js: Deckblatt, Inhaltsverzeichnis, alle Abschnitte
- Optionsdialog mit gespeicherten letzten Optionen
- Chromium im Container rendert die Druckansicht, pdf-lib hängt Rechnungen und Angebote an
- Export läuft als Hintergrundauftrag mit Fortschrittsanzeige, damit große Exporte nicht abbrechen
- **Fertig, wenn:** Ein Export mit allen Abschnitten und angehängten Rechnungen ein sauber gesetztes, durchsuchbares PDF ergibt.

### Phase 7 – Feinschliff und Auslieferung

- Bedienbarkeit auf Handys (iOS Safari und Android Chrome) prüfen und verbessern
- Ende-zu-Ende-Tests der Hauptabläufe mit Playwright
- README: Installation, Docker-Compose-Beispiel, Konfiguration, Anbindung von Claude Desktop und Claude Code, Backup und Wiederherstellung
- Versioniertes Docker-Image (Tags pro Version, nie nur `latest`)
- **Fertig, wenn:** Die App auf deinem Server läuft und ein Backup erfolgreich auf einer frischen Installation wiederhergestellt wurde.

## 8. Teststrategie

| Ebene           | Was                                                                                                   | Werkzeug                |
| --------------- | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| Kern            | Planung, Fortschritt, Prognose, Rechnungsaufteilung, alle Befehle und Projektionen                    | Vitest                  |
| Kompatibilität  | Eingefrorene Ereignisprotokolle aller Versionen spielen fehlerfrei ab                                 | Vitest, bei jedem Build |
| Datensicherheit | Absturz beim Schreiben, Trigger gegen Änderungen, Backup-Rundlauf, beschädigtes Archiv wird abgelehnt | Vitest + Kindprozesse   |
| Determinismus   | Zweimaliges Abspielen ergibt identischen Zustand                                                      | Vitest                  |
| MCP             | Jedes Werkzeug mit echtem MCP-Client gegen Testserver                                                 | Vitest + MCP-SDK-Client |
| Oberfläche      | Hauptabläufe Desktop und Mobil-Ansicht                                                                | Playwright              |

## 9. Risiken

| Risiko                                              | Gegenmaßnahme                                                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gantt-Bibliothek passt nicht (Bedienung, Druck)     | Test zu Beginn von Phase 4, Ausweichlösung Frappe Gantt. Die Terminberechnung ist unabhängig von der Bibliothek.                                        |
| Docker-Image wird durch Chromium groß (ca. 500 MB)  | Für einen einzelnen Server unkritisch. Alternativ später ein separater Export-Dienst.                                                                   |
| Große Dateien über MCP belasten den Kontext des LLM | HTTP-Upload für Claude Code, Größenlimit für Base64-Uploads, PDFs werden als Text gelesen                                                               |
| Open-Meteo ändert Bedingungen oder fällt aus        | Wetter ist optional (TE-05), Abruf gekapselt und austauschbar. Open-Meteo ist für nicht-kommerzielle Nutzung kostenlos, das passt zur privaten Nutzung. |
| Ereignisschema muss sich ändern                     | Upcaster und Kompatibilitätstests. Gespeicherte Ereignisse werden nie umgeschrieben.                                                                    |
| Zeitreise wird bei vielen Ereignissen langsam       | Zwischenspeicher. Snapshots lassen sich nachrüsten, ohne das Datenmodell zu ändern.                                                                     |
