# Bauplaner

Selbst gehostete App zur Planung eines Hausbaus. Anforderungen: [spezifikation.md](spezifikation.md),
Vorgehen: [umsetzungsplan.md](umsetzungsplan.md).

**Stand:** Phase 0 bis 6: Grundgerüst, Datenfundament, Positionen, Kontakte, Zeitachse mit früheren Ständen,
Bautagebuch mit Fotos, Wetter, eigenen Feldern, Gesprächsnotizen und Suche, Terminplan mit Abhängigkeiten und
Gantt-Diagramm, Kosten mit Schätzungen, Angeboten und Rechnungen, PDF-Export.

**Terminplan:** Gerechnet wird in Kalendertagen ab dem Projektstart. Jede Position beginnt so früh wie möglich:
nach ihren Vorgängern samt Wartezeit und nicht vor „frühestens am“. Erfasste Ist-Termine ersetzen die
berechneten. Abhängigkeiten an übergeordneten Positionen gelten für alles darunter.

**Kosten:** Alle Beträge sind brutto in Euro. Prognose je Position = Rechnungen (auch erwartete) +
Schätzung × (100 % − Fortschritt). Übergeordnete Positionen sind die Summe ihrer Unterpositionen. Eine Rechnung
lässt sich in Euro oder Prozent auf mehrere Positionen aufteilen. Gewarnt wird, wenn die Rechnungen deutlich über
Schätzung × Fortschritt liegen (Schwellen in den Einstellungen).

**PDF-Export:** Unter Einstellungen. Abschnitte, Zeitraum des Tagebuchs, Anhänge und Bildgröße sind wählbar.
Der Server setzt das Dokument mit [Paged.js](https://pagedjs.org) und Chromium und hängt die Original-PDFs an.
Unter Windows wird Edge genutzt, sonst ein Chromium, dessen Pfad `BAUPLANER_CHROMIUM` nennt.

## Demo ausprobieren

```sh
pnpm demo          # baut die App und startet die Demo auf http://127.0.0.1:3001
pnpm demo --neu    # verwirft die Demodaten und legt sie frisch an
```

Die Demo ist ein erfundener Hausbau, der vor gut drei Monaten begonnen hat. Ihre Daten liegen in `demo-data/`.
Die echten Daten in `data/` werden nicht angefasst, `BAUPLANER_DATA_DIR` gilt für die Demo nicht. Ein anderer
Ordner oder Port lässt sich mit `BAUPLANER_DEMO_DIR` und `BAUPLANER_DEMO_PORT` wählen.

## Entwickeln

Voraussetzungen: Node.js 24, pnpm (`corepack enable`).

```sh
pnpm install
pnpm dev          # Server auf :3000, Oberfläche auf http://localhost:5173
pnpm build && pnpm start   # gebaute App auf http://127.0.0.1:3000
```

| Befehl | Zweck |
|---|---|
| `pnpm test` | Unit- und Integrationstests |
| `pnpm test:e2e` | Oberflächentests (unter Windows mit Edge) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format` | Prüfen und formatieren |

Die Daten liegen lokal in `data/`.

## Konfiguration

| Variable | Standard | Bedeutung |
|---|---|---|
| `BAUPLANER_DATA_DIR` | `data/` (Docker: `/data`) | Datenverzeichnis |
| `BAUPLANER_HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | Netzwerkadresse |
| `BAUPLANER_PORT` | `3000` | Port |
| `BAUPLANER_BACKUP_CRON` | `0 3 * * *` | Zeitplan des Auto-Backups, leer = aus |
| `BAUPLANER_BACKUP_KEEP` | `30` | Anzahl aufbewahrter Auto-Backups |
| `BAUPLANER_ALLOWED_HOSTS` | leer | Komma-Liste erlaubter Host-Namen inkl. Port, z. B. `nas:3000`. Schützt zusätzlich vor DNS-Rebinding. |
| `BAUPLANER_WEATHER_FORECAST_URL` | Open-Meteo | Wetter der letzten Wochen |
| `BAUPLANER_WEATHER_ARCHIVE_URL` | Open-Meteo Archiv | Wetter älterer Tage |
| `BAUPLANER_GEOCODING_URL` | Open-Meteo Geocoding | Ortssuche |
| `BAUPLANER_CHROMIUM` | Edge unter Windows (Docker: `/usr/bin/chromium`) | Browser für den PDF-Export |

**Ausgehende Verbindungen:** Für Wetter und Ortssuche fragt der Server bei [Open-Meteo](https://open-meteo.com)
an. Übertragen werden nur Koordinaten und Datum bzw. der Suchbegriff. Ohne Baustellenort wird kein Wetter
geladen. Fällt der Dienst aus, lässt sich trotzdem alles speichern; das Wetter wird später nachgeholt.

Die App hat **keinen Login**. Sie darf nur in einem geschützten Netz (LAN, VPN) erreichbar sein.

## MCP

Der Endpunkt ist `http://<server>:3000/mcp`.

- Claude Code: `claude mcp add --transport http bauplaner http://localhost:3000/mcp`
- Claude Desktop (`claude_desktop_config.json`, braucht Node.js auf dem Desktop-Rechner):

```json
{ "mcpServers": { "bauplaner": { "command": "npx", "args": ["mcp-remote", "http://<server>:3000/mcp", "--allow-http"] } } }
```

**Rechnungen mit Claude erfassen:** Das PDF zuerst hochladen, dann die Rechnung mit der zurückgegebenen
`hash` anlegen lassen. Claude kann den Text eines PDFs über `datei_lesen` lesen (nicht bei reinen Scans).

```sh
curl -F "datei=@rechnung.pdf" http://localhost:3000/api/dateien
```

## Daten und Backup

- `data/store/`: Ereignisprotokoll (`events.db`) und Dateien. Nie von Hand ändern.
- `data/backups/`: tägliche Backups
- `data/cache/`: Vorschaubilder, nicht Teil des Backups, jederzeit löschbar
- `data/pre-restore/`: Sicherung vor jeder Wiederherstellung

Herunterladen und Einspielen geht über die Oberfläche.

## Docker

**Noch ungetestet.** Vor dem ersten Einsatz mit echten Daten prüfen:

```sh
docker compose -f docker-compose.example.yml up --build
```
