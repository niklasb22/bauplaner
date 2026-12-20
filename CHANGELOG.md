# Changelog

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
