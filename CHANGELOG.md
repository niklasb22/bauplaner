# Changelog

## [1.3.0](https://github.com/niklasb22/bauplaner/compare/v1.2.0...v1.3.0) (2026-12-22)


### Neu

* **dokumente:** Rechnungen gemeinsam mit Angeboten und weiteren Dokumenten verwalten ([#15](https://github.com/niklasb22/bauplaner/issues/15)) ([074cec9](https://github.com/niklasb22/bauplaner/commit/074cec904c16633986ab50b52f14da6cbc2adb7c))
* **kosten:** Rechnungszahlungen mit Aufgaben und Bautagebuch verknüpfen ([#17](https://github.com/niklasb22/bauplaner/issues/17)) ([8d8196c](https://github.com/niklasb22/bauplaner/commit/8d8196c40c9600abfb96fdf8706f200b1a55eeaa))
* **suche:** Auswahllisten und Verweise mit fehlertoleranter Suche filtern ([#16](https://github.com/niklasb22/bauplaner/issues/16)) ([a9c068e](https://github.com/niklasb22/bauplaner/commit/a9c068e9c7371cb93f5a241dc28533c6ff8f2e83))


### Behoben

* **kosten:** Halbe Cent in der Kostenprognose korrekt aufrunden ([#14](https://github.com/niklasb22/bauplaner/issues/14)) ([c73fbf3](https://github.com/niklasb22/bauplaner/commit/c73fbf3ef46e5866fd4c5fb57f9310342e953e05))


### Abhängigkeiten

* **docker:** Build und Laufzeit auf Node 26 LTS aktualisieren ([#5](https://github.com/niklasb22/bauplaner/issues/5)) ([1d9dd89](https://github.com/niklasb22/bauplaner/commit/1d9dd899d7fb5215a319915d42a4335cd278c24e))
* **npm:** Bump @biomejs/biome from 2.6.10 to 2.6.11 ([#7](https://github.com/niklasb22/bauplaner/issues/7)) ([7d811bf](https://github.com/niklasb22/bauplaner/commit/7d811bf66f30e9b459a9e156cbe70323c728c4f5))
* **npm:** Bump @fastify/compress from 9.3.1 to 9.4.2 ([#10](https://github.com/niklasb22/bauplaner/issues/10)) ([7d561e1](https://github.com/niklasb22/bauplaner/commit/7d561e1a326e066a8fdd59a8726915a06ce9abd3))
* **npm:** Bump @tabler/icons-react from 3.57.0 to 3.59.0 ([#9](https://github.com/niklasb22/bauplaner/issues/9)) ([d3ce40e](https://github.com/niklasb22/bauplaner/commit/d3ce40eb6bbcd7cd8ea0b7726260281c726390be))
* **npm:** Bump @types/node from 24.19.5 to 26.6.12 ([#11](https://github.com/niklasb22/bauplaner/issues/11)) ([8c5e80d](https://github.com/niklasb22/bauplaner/commit/8c5e80d0334c7dcc773bc0bb61a56342222961ff))
* **npm:** Bump @types/react from 19.3.3 to 19.3.4 ([#6](https://github.com/niklasb22/bauplaner/issues/6)) ([44b8a5b](https://github.com/niklasb22/bauplaner/commit/44b8a5b8b850956a95d2060696705253204fa59e))
* **npm:** Bump croner from 11.1.0 to 11.2.0 ([#19](https://github.com/niklasb22/bauplaner/issues/19)) ([9af95bc](https://github.com/niklasb22/bauplaner/commit/9af95bc0a42d460df7192187fec1f1ff5961fc3e))

## [1.2.0](https://github.com/niklasb22/bauplaner/compare/v1.1.0...v1.2.0) (2026-12-20)


### Neu

* **aufgaben:** Erledigt-Datum nachträglich änderbar ([95ba867](https://github.com/niklasb22/bauplaner/commit/95ba867e8d7505b556c013351d631f89cf6553ad))


### Abhängigkeiten

* **npm:** Bump fastify from 5.12.9 to 5.12.10 ([4137a18](https://github.com/niklasb22/bauplaner/commit/4137a1888bc588e6297fa07556f4d2288d0dd208))

## 1.1.0 (2026-12-14)


### Neu

* **suche:** Suche über alles mit Strg+K oder der Lupe in der Kopfzeile: Positionen, Kontakte, Dokumente samt Text von PDFs und E-Mails, WhatsApp-Chats, Angebote, Rechnungen, Tagebuch, Notizen, Wissen und Aufgaben. Verzeiht Tippfehler und findet Teile zusammengesetzter Wörter; für Claude als Werkzeug `alles_suchen`
* **chats:** WhatsApp-Chats importieren, mit Sprechblasen, Einträgen im Tagebuch und Zuordnung zu Kontakten
* **chats:** Chats von Hand Kontakten zuordnen; Warnung für Chats ohne Kontakt
* **export:** WhatsApp-Chats im PDF-Export
* **kontakte:** Mehrere Telefonnummern und E-Mail-Adressen je Kontakt, Kontakte zusammenführen
* **kontakte:** WhatsApp-Knopf neben Handynummern
* **dokumente:** Angebote bei den Dokumenten, mit Fassungen und änderbarer Reihenfolge
* **dokumente:** Warnung beim Hochladen einer schon abgelegten Datei
* **aufgaben:** Aufgaben gehören zu einer Position und einem Kontakt und stehen auch dort
* **tagebuch:** Fotos beim Hochladen auf ihre Aufnahmetage verteilen (EXIF)
* **docker:** Image auch für ARM64, etwa für einen Mac mit Apple-Chip


### Behoben

* **kontakte:** Im Zusammenführen-Dialog geht schon Getipptes nicht mehr verloren

## 1.0.0 (2026-12-13)

Erste Version.


### Neu

* **positionen:** Positionen als Baum mit Status, Kontakten und Zeitachse mit früheren Ständen
* **tagebuch:** Bautagebuch mit Fotos, Gesprächsnotizen und Wetter
* **terminplan:** Terminplan mit Soll und Ist, heute als rote Linie
* **kosten:** Kosten, Angebote und Rechnungen
* **dokumente:** Dokumente mit eigenem Reiter und Verweisen, Hinzufügen per Ziehen und Ablegen
* **plaene:** Pläne mit Fassungen und eigenem Reiter
* **mails:** E-Mails anzeigen, formatiert oder als Text, mit Kontakten verbunden
* **kontakte:** Verlauf aus E-Mails und Gesprächsnotizen, Telefon und E-Mail anklickbar
* **aufgaben:** Aufgaben mit Zielterminen, im Tagebuch und mit Verweisen
* **wissen:** Wissensdatenbank als Seitenbaum
* **graph:** Graph über alle referenzierbaren Einträge
* **export:** PDF-Export des ganzen Projekts mit klickbaren Verweisen
* **einstellungen:** Datenbank-Warnungen, Statistik, Zeitachse und Versionsinfo
* **pwa:** Als App installierbar und offline lesbar
* MCP-Server, über den Claude das Projekt lesen und bearbeiten kann
* Backup und Wiederherstellung, Demoprojekt, Docker-Image
