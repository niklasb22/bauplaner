# Bauplaner

Selbst gehostete App zur Planung und Dokumentation eines Hausbaus: Positionen, Terminplan, Kosten und
Rechnungen, Bautagebuch, Kontakte, Dokumente, PDF-Export. Bedienbar im Browser (Handy und Desktop) und über Claude (MCP).

Anforderungen: [spezifikation.md](spezifikation.md), Vorgehen: [umsetzungsplan.md](umsetzungsplan.md).

> **Die App hat keinen Login.** Wer sie erreicht, kann alles lesen und ändern. Sie gehört nur in ein geschütztes
> Netz (LAN, VPN) oder hinter einen Reverse Proxy mit Anmeldung, niemals offen ins Internet.

## Installation

Voraussetzung auf dem Server: Docker mit Compose, x86/64 oder ARM64 (z. B. Mac mit Apple-Chip). Das fertige
Image liegt auf Docker Hub als [`niklasbautz/bauplaner`](https://hub.docker.com/r/niklasbautz/bauplaner).

Einen Ordner anlegen, [docker-compose.example.yml](docker-compose.example.yml) als `docker-compose.yml`
hineinlegen und dort starten:

```sh
mkdir data && sudo chown 1000:1000 data     # der Container läuft als Benutzer 1000
docker compose up -d
```

Danach läuft die App unter `http://<server>:3000`. Als Erstes unter **Einstellungen** Projektname,
Projektstart und Baustellenort eintragen und den [Rauchtest](#installation-prüfen) laufen lassen.

### Installation prüfen

Von einem Rechner mit Node.js 26:

```sh
node scripts/smoke.mjs http://<server>:3000
```

Geprüft werden Erreichbarkeit, Oberfläche, MCP, PDF-Export und Backup. Mit der Adresse einer zweiten, **leeren**
Installation als zweitem Argument wird zusätzlich ein Backup dort eingespielt und verglichen:

```sh
node scripts/smoke.mjs http://<server>:3000 http://<server>:3100
```

Unter „Einstellungen → Version“ stehen Versionsnummer, letzter Git-Tag und Commit des laufenden Stands.

### Aktualisieren

1. Unter Einstellungen ein Backup herunterladen.
2. Die Versionsnummer bei `image:` in `docker-compose.yml` anpassen.
3. `docker compose up -d` (lädt die neue Version und startet sie)

Jede Version hat einen eigenen Image-Tag. Zurück geht es mit der alten Nummer bei `image:` und
`docker compose up -d`. Gespeicherte Daten werden bei Updates nie umgeschrieben. Eine **ältere**
Version kann aber Änderungen nicht lesen, die eine neuere geschrieben hat; dann das Backup aus Schritt 1
einspielen.

## Als App auf dem Handy (HTTPS)

Die App lässt sich installieren wie eine normale App und zeigt ohne Verbindung den zuletzt geladenen Stand.
Ändern geht nur mit Verbindung. Browser erlauben beides nur über **https** (oder auf dem Rechner selbst unter
`localhost`). Über `http://<server>:3000` funktioniert alles andere weiterhin.

Der einfachste Weg zu HTTPS ist [Tailscale](https://tailscale.com): ein privates Netz zwischen deinen Geräten,
mit gültigem Zertifikat, ohne Portfreigabe im Router und auch von der Baustelle aus erreichbar.

1. Tailscale auf dem Server und auf dem Handy installieren und bei beiden mit demselben Konto anmelden.
2. In der [Verwaltungsoberfläche](https://login.tailscale.com/admin/dns) unter „DNS“ **MagicDNS** einschalten
   und bei „HTTPS Certificates“ **Enable HTTPS** wählen.
3. Auf dem Server einmalig ausführen (läuft danach dauerhaft im Hintergrund):

   ```sh
   sudo tailscale serve --bg 3000
   ```

   Der Befehl nennt die Adresse, etwa `https://meinserver.tail1234.ts.net`.
4. Diese Adresse auf dem Handy öffnen, dann **iPhone:** Teilen → „Zum Home-Bildschirm“, **Android/Chrome:**
   Menü → „App installieren“.

Wieder abschalten: `sudo tailscale serve reset`. Nicht `tailscale funnel` verwenden, das macht die App
öffentlich. Wer `BAUPLANER_ALLOWED_HOSTS` gesetzt hat, ergänzt dort den Namen aus der Adresse.

Ohne Verbindung sind die Ansichten lesbar, die vorher einmal geöffnet waren; Bilder und PDFs, wenn sie schon
einmal angezeigt wurden.

## Backup und Wiederherstellung

| Was | Wie |
|---|---|
| Backup herunterladen | Einstellungen → Datensicherung → **Backup herunterladen** (ZIP mit allen Änderungen und Dateien) |
| Automatisch | täglich um 03:00 Uhr nach `data/backups/`, die letzten 30 bleiben |
| Einspielen | Einstellungen → Datensicherung → **Backup einspielen…** |

Ein Backup wird vor dem Einspielen vollständig geprüft, und der aktuelle Stand wird automatisch nach
`data/pre-restore/` gesichert. Schlägt etwas fehl, bleibt der alte Stand unverändert.

**Neuer Server:** App wie oben installieren und dann das ZIP einspielen. Mehr ist nicht nötig.

Die Backups in `data/backups/` liegen auf demselben Datenträger wie die Daten. Für den Ernstfall regelmäßig
eines woandershin kopieren.

Das Datenverzeichnis:

- `store/`: Ereignisprotokoll (`events.db`) und Dateien. Nie von Hand ändern.
- `backups/`, `pre-restore/`: Sicherungen
- `cache/`: Vorschaubilder, nicht Teil des Backups, jederzeit löschbar

## Konfiguration

Umgebungsvariablen, in `docker-compose.yml` unter `environment:`.

| Variable | Standard | Bedeutung |
|---|---|---|
| `BAUPLANER_DATA_DIR` | `data/` (Docker: `/data`) | Datenverzeichnis |
| `BAUPLANER_HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | Netzwerkadresse |
| `BAUPLANER_PORT` | `3000` | Port |
| `BAUPLANER_BACKUP_CRON` | `0 3 * * *` | Zeitplan des Auto-Backups, leer = aus |
| `BAUPLANER_BACKUP_KEEP` | `30` | Anzahl aufbewahrter Auto-Backups |
| `BAUPLANER_ALLOWED_HOSTS` | leer | Komma-Liste erlaubter Host-Namen inkl. Port, z. B. `nas:3000`. Schützt zusätzlich vor DNS-Rebinding. |
| `BAUPLANER_CHROMIUM` | Edge unter Windows (Docker: `/usr/bin/chromium`) | Browser für den PDF-Export |
| `BAUPLANER_LOG_LEVEL` | `warn` | Ausführlichkeit des Protokolls |
| `BAUPLANER_WEATHER_FORECAST_URL` | Open-Meteo | Wetter der letzten Wochen |
| `BAUPLANER_WEATHER_ARCHIVE_URL` | Open-Meteo Archiv | Wetter älterer Tage |
| `BAUPLANER_GEOCODING_URL` | Open-Meteo Geocoding | Ortssuche |

**Ausgehende Verbindungen:** Für Wetter und Ortssuche fragt der Server bei [Open-Meteo](https://open-meteo.com)
an. Übertragen werden nur Koordinaten und Datum bzw. der Suchbegriff. Ohne Baustellenort wird kein Wetter
geladen. Fällt der Dienst aus, lässt sich trotzdem alles speichern; das Wetter wird später nachgeholt.

**Hinter einem Reverse Proxy:** Den `Host`-Header unverändert weiterreichen (nginx:
`proxy_set_header Host $http_host;`), sonst lehnt die App Änderungen als fremde Anfrage ab. Die Grenze für
Uploads anheben (`client_max_body_size`), Backups können groß werden.

## Claude anbinden (MCP)

Der Endpunkt ist `http://<server>:3000/mcp`. Der Rechner mit Claude muss den Server im Netz oder VPN erreichen.

**Claude Code:**

```sh
claude mcp add --transport http bauplaner http://<server>:3000/mcp
```

**Claude Desktop** (`claude_desktop_config.json`, braucht Node.js auf dem Desktop-Rechner):

```json
{ "mcpServers": { "bauplaner": { "command": "npx", "args": ["mcp-remote", "http://<server>:3000/mcp", "--allow-http"] } } }
```

Änderungen durch Claude wirken sofort und stehen in der Zeitachse als „MCP“.

**Rechnungen mit Claude erfassen:** Das PDF zuerst hochladen, dann die Rechnung mit der zurückgegebenen
`hash` anlegen lassen. Claude kann den Text eines PDFs über `datei_lesen` lesen (nicht bei reinen Scans).

```sh
curl -F "datei=@rechnung.pdf" http://<server>:3000/api/dateien
```

## Suchen

Die Lupe oben rechts (oder Strg+K bzw. ⌘K) sucht über alles: Positionen, Kontakte, Dokumente samt Text von
PDFs und E-Mails, WhatsApp-Chats, Angebote, Rechnungen, Tagebuch, Gesprächsnotizen, Wissen und Aufgaben.
Tippfehler, Wortanfänge und Teile zusammengesetzter Wörter („dämmung“ findet „Dachdämmung“) sind kein
Problem. Claude kann über das Werkzeug `alles_suchen` genauso suchen.

## Dokumente und Verweise

Unter „Dokumente“ liegen Dateien beliebiger Art, mit Datum und Zuordnung zu Positionen. Im Tagebuch und in
Gesprächsnotizen fügt `@` einen Verweis auf eine Position, ein Dokument, eine Rechnung, ein Angebot, eine Wissensseite oder eine
Aufgabe ein.
„Datei anhängen“ legt die Datei als Dokument ab und verweist darauf; Ziehen und Einfügen geht auch. Ist genau
dieser Inhalt schon abgelegt (der Dateiname zählt nicht), fragt die App nach: auf das vorhandene Dokument
verweisen, trotzdem neu ablegen oder nichts tun. In den Listen Dokumente und Pläne öffnet sie stattdessen das
vorhandene.

**Fotos von mehreren Tagen:** Wer im Tageseintrag Bilder wählt, die laut Kamera an anderen Tagen aufgenommen
wurden, kann sie im Dialog „Auf ihre Aufnahmetage verteilen“. Sie landen dann gleich in den Einträgen jener Tage.

**E-Mails:** Eine Mail im Mailprogramm als `.eml` speichern und unter „Dokumente“ hochladen (oder mit
„Datei anhängen“, oder über Claude). Ein Zugriff auf das Postfach findet nicht statt. Die Mail erscheint am
Sendetag im Tagebuch, Antworten werden zu Verläufen zusammengefasst und lassen sich in die PDF übernehmen.
Angezeigt wird zuerst die formatierte Fassung; dabei wird nichts aus dem Internet geladen und kein Skript
ausgeführt. Stimmt eine Adresse der Mail mit der eines Kontakts überein, gehören beide zusammen: Beim Kontakt
steht der Verlauf aus E-Mails und Gesprächsnotizen.

**Pläne:** Der Reiter „Pläne“ öffnet mit einem Klick die aktuelle Fassung. Dort ein PDF oder Bild hochladen und Positionen zuordnen. Ändert sich der
Plan, im Dokument „Neue Fassung hochladen“ wählen und kurz beschreiben, was sich geändert hat. Frühere Fassungen
bleiben abrufbar, jede erscheint mit ihrem Datum im Tagebuch.

**WhatsApp:** Einen Chat-Export im Markdown-Format (Überschrift „# WhatsApp-Chat-Export: Name“) unter
„Dokumente“ hochladen. Er erscheint als Verlauf mit Sprechblasen, an jedem Tag mit Nachrichten im Tagebuch
und beim Kontakt, dessen Name oder Ansprechpartner zum Chatpartner passt (oder dessen Telefonnummer). Passt nichts, ordnet man den Chat im Dokument unter „Kontakte“ von Hand
zu; bis dahin warnen die Einstellungen „WhatsApp-Chat ohne Kontakt“. Ein
späterer Export desselben Chats wird beim Hochladen dessen neue Fassung und ersetzt ihn ganz; frühere
Fassungen bleiben abrufbar. Im PDF-Export stehen die Chats im Abschnitt „WhatsApp-Chats“, das Bautagebuch
verweist je Tag darauf.

**Angebote** stehen außer bei der Position auch unter „Dokumente“ (Filter „Angebote“). Ein überarbeitetes Angebot
wird wie ein Plan als neue Fassung mit eigenem Betrag abgelegt; die aktuelle zählt. Bei Plänen und Angeboten
wird eine neue Fassung nach ihrem Datum einsortiert, ein alter Stand lässt sich also nachreichen. Die Pfeile
an den Fassungen ändern die Reihenfolge; die oberste ist die aktuelle.

**Graph:** zeigt, wie Positionen, Kontakte, Rechnungen, Angebote, Tagebuch, Dokumente und Wissen
zusammenhängen. Arten lassen sich ausblenden; ein Klick auf einen Punkt listet seine Verbindungen.

**Wissen:** Markdown-Seiten als Baum, für Gedanken zu Heizung, Elektrik und so weiter. Seiten können auf
alles verweisen und selbst verwiesen werden; an Positionen und Dokumenten steht, wo sie erwähnt sind.

**Aufgaben:** im Reiter „Aufgaben“, etwa „Daten an die Bank schicken“, auf Wunsch mit Zieltermin. Ab diesem
Tag steht eine offene Aufgabe im Tagebuch auf der heutigen Seite, erledigt steht sie beim Tag der Erledigung.
Gehört sie zu einer Position oder einem Kontakt („Was ist mit der Zimmerei noch offen?“), wählt man beides in der
Aufgabe oder legt sie gleich bei der Position bzw. beim Kontakt an; dort steht sie dann auch. Abhaken setzt
den heutigen Tag; wurde etwas schon früher erledigt, ändert man in der Aufgabe „Erledigt am“.

## So rechnet die App

**Terminplan:** Gerechnet wird in Kalendertagen ab dem Projektstart. Jede Position beginnt so früh wie möglich:
nach ihren Vorgängern samt Wartezeit und nicht vor „frühestens am“. Erfasste Ist-Termine ersetzen die
berechneten. Abhängigkeiten an übergeordneten Positionen gelten für alles darunter.

**Kosten:** Alle Beträge sind brutto in Euro. Prognose je Position = Rechnungen (auch erwartete) +
Schätzung × (100 % − Fortschritt). Übergeordnete Positionen sind die Summe ihrer Unterpositionen. Eine Rechnung
lässt sich in Euro oder Prozent auf mehrere Positionen aufteilen. Gewarnt wird, wenn die Rechnungen deutlich über
Schätzung × Fortschritt liegen (Schwellen in den Einstellungen). Ist eine Position fertig, die Rechnung aber noch
nicht da, am besten eine „erwartete“ Rechnung eintragen, sonst liegt die Prognose zu niedrig.

**Warnungen und Statistik:** Unter Einstellungen. Die Warnungen nennen E-Mail-Adressen ohne Kontakt, die
Statistik zählt die Einträge und zeigt den Speicherbedarf je Bestandteil.

**Dateien** lassen sich auch hineinziehen: bei Dokumenten, Plänen, in Textfeldern und beim PDF einer Rechnung.

**Kontakte** haben beliebig viele Telefonnummern und E-Mail-Adressen. Wurde jemand doppelt angelegt (etwa
einmal mit `…@gmail.com` und einmal mit `…@googlemail.com`), im Kontakt „Mit anderem Kontakt zusammenführen“
wählen: Der andere geht darin auf, mit Nummern, Adressen, Notiz und allen Verweisen.

**Bauherr:** Beim eigenen Kontakt ankreuzen, sonst hinge er an fast jeder E-Mail.

**PDF-Export:** Unter Einstellungen. Abschnitte, Zeitraum des Tagebuchs, Anhänge und Bildgröße sind wählbar.
Der Server setzt das Dokument mit [Paged.js](https://pagedjs.org) und Chromium und hängt die Original-PDFs an.
Erwähnungen sind im PDF anklickbar und führen zur Mail, zum Dokument, zur Position usw.

## Kredite planen

Unter **Kredite** Angebote anlegen, den Auszahlungszeitpunkt vergleichen und ein Angebot als
Vertrag übernehmen. Teilabrufe mit Wertstellung eintragen. Mit **Nur planen** bleiben sie bis zur
Bestätigung aus dem Ist-Stand heraus. Die App führt keine Bankaufträge aus.

Eine Rate deckt zuerst offene Sollzinsen und tilgt mit dem Rest die Schuld. Bereitstellungszinsen
separat buchen. Die Prognose nimmt monatliche Zahlungen an, standardmäßig mit Tilgungsbeginn im
Folgemonat der Vollauszahlung. Zinsen werden bei Zahlung und zum Monatsabschluss auf Cent gerundet.
Bei Sondertilgungen das Wertstellungsdatum der Bank verwenden.

## Demo ausprobieren

Ohne Docker, mit Node.js 26 und pnpm:

```sh
pnpm install
pnpm demo          # baut die App und startet die Demo auf http://127.0.0.1:3001
pnpm demo --neu    # verwirft die Demodaten und legt sie frisch an
```

Die Demo ist ein erfundener Hausbau, der vor gut drei Monaten begonnen hat. Ihre Daten liegen in `demo-data/`.
Die echten Daten in `data/` werden nicht angefasst, `BAUPLANER_DATA_DIR` gilt für die Demo nicht. Ein anderer
Ordner oder Port lässt sich mit `BAUPLANER_DEMO_DIR` und `BAUPLANER_DEMO_PORT` wählen.

## Entwickeln

Voraussetzungen: Node.js 26, pnpm in der Version aus `package.json`.
Im Projektordner lässt sich pnpm mit `npm install --global $(node -p "require('./package.json').packageManager")` installieren.

```sh
pnpm install
pnpm dev          # Server auf :3000, Oberfläche auf http://localhost:5173
pnpm build && pnpm start   # gebaute App auf http://127.0.0.1:3000
```

| Befehl | Zweck |
|---|---|
| `pnpm test` | Unit- und Integrationstests |
| `pnpm test:e2e` | Oberflächentests: alle am Desktop (Edge bzw. Chromium), die mit Tag `@mobil` auch auf dem iPhone (WebKit) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format` | Prüfen und formatieren |
| `pnpm smoke <Adresse>` | laufende Installation prüfen |

Vor dem ersten `pnpm test:e2e` einmalig: `pnpm exec playwright install webkit`. Unter Windows laufen
die Chromium-Tests in Edge; mit `E2E_CHROMIUM=1` stattdessen im Chromium von Playwright wie in der CI (einmalig
`pnpm exec playwright install chromium`).
Die Daten liegen beim Entwickeln in `data/`.

Die Version steht in den `package.json`, `apps/server/src/config.ts` und `docker-compose.example.yml`; ein Test
prüft, dass sie übereinstimmen. Von Hand ändert man sie nicht, das erledigt release-please (siehe unten).

### Commits und Releases

Commit-Nachrichten folgen [Conventional Commits](https://www.conventionalcommits.org/de/v1.0.0/):
`<Typ>(<Bereich>): <Beschreibung>`, etwa `feat(aufgaben): Erledigt-Datum änderbar` oder `fix(export): …`.
`feat` erhöht die mittlere Stelle der Version, `fix`, `perf` und `deps` die letzte. Ein `!` nach dem Typ oder ein
`BREAKING CHANGE:` im Text die erste. `docs`, `refactor`, `test`, `build`, `ci`, `chore` und `style` lösen kein
Release aus. Die CI prüft die Nachrichten; lokal prüft sie ein Hook nach einmaligem
`git config core.hooksPath .githooks`.

Dependabot prüft montags die Pakete im pnpm-Workspace, GitHub Actions und das Node-Basisimage im
Dockerfile. Beim Squash-Merge den Titel mit `deps(npm):`, `deps(actions):` oder `deps(docker):` beibehalten.
So erscheinen die Updates im Changelog und in den GitHub-Release-Notes unter „Abhängigkeiten“.

GitHub Actions (`.github/workflows`):

- **CI** prüft jeden Pull Request: Commit-Nachrichten, Lint, Typen und Unit-Tests immer. Die Oberflächentests
  laufen je Browser auf einem eigenen Runner gleichzeitig, aber nur, wenn sich mehr als Markdown geändert hat.
  Das Docker-Image mit Rauchtest kommt nur dazu, wenn Dockerfile, Abhängigkeiten, Rauchtest oder PDF-Export
  betroffen sind. Ändern sich die Workflows selbst, läuft alles; von Hand gestartet (Actions → CI → Run
  workflow) ebenfalls. Die Regeln stehen in `scripts/ci-umfang.sh`.
- **Release** läuft auf `main`: nur die schnellen Prüfungen, der Rest lief schon im Pull Request. Dann hält
  release-please einen Pull Request „chore(main): Version x.y.z“ aktuell, mit Changelog und neuer
  Versionsnummer an allen Fundstellen; dort laufen ebenfalls nur die schnellen Prüfungen. Wird er gemergt,
  entstehen Tag `vx.y.z` und GitHub-Release. Das Image entsteht je Plattform auf eigener Hardware (amd64 und
  arm64), besteht dort den Rauchtest samt PDF-Export und wird dann als `niklasbautz/bauplaner` mit `x.y.z`,
  `x.y` und `latest` veröffentlicht.

Weil `main` nicht noch einmal voll geprüft wird, sollte alles über Pull Requests kommen.

Einmalig im GitHub-Repository einzurichten:

- Secrets `DOCKERHUB_USERNAME` und `DOCKERHUB_TOKEN` (Docker-Hub-Zugangstoken mit Schreibrecht).
- Unter Settings → Actions → General: „Allow GitHub Actions to create and approve pull requests“.
- Optional Secret `RELEASE_PLEASE_TOKEN` (Fine-grained Token mit Contents und Pull requests: Read and write).
  Ohne ihn laufen im Release-PR keine Prüfungen, weil GitHub für Änderungen durch `GITHUB_TOKEN` keine
  Workflows startet.

### Image selbst bauen und veröffentlichen

Selbst bauen geht im Git-Klon: in `docker-compose.yml` die Zeile `build: .` einkommentieren und
`docker compose up -d --build`. Git-Tag und Commit werden beim Bauen übernommen; ohne den Ordner `.git`
steht beim Commit „unbekannt“.

Von Hand veröffentlichen, falls die Actions einmal nicht zur Verfügung stehen, nachdem die Version getaggt ist
(`git tag -a v<version>`):

```sh
docker buildx build --platform linux/amd64,linux/arm64 \
  -t niklasbautz/bauplaner:<version> -t niklasbautz/bauplaner:latest --push .
```

Für die jeweils andere Plattform braucht Docker einen Emulator, auf einem x86-Rechner einmalig nach jedem
Neustart: `docker run --rm --privileged tonistiigi/binfmt --install arm64`. Unter Emulation startet Chromium
nicht; den PDF-Export der anderen Plattform prüft der Rauchtest deshalb nur auf echter Hardware.
