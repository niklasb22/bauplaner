# Bauplaner – Anforderungsspezifikation

Version 1.4 · Stand 14.12.2026 · Kapitel 1–9 umgesetzt in Bauplaner 1.1.0

---

## 1. Ziel

Eine selbst gehostete Web-App, mit der ein privater Hausbau geplant, gesteuert und dokumentiert wird. Sie umfasst:

1. eine **Baustruktur** aus Positionen (Rohbau › Mauerwerk …),
2. ein **Bautagebuch** mit automatischem Wetter,
3. einen **Terminplan** mit automatischer Vorwärtsplanung,
4. **Rechnungen** und **Kostenplanung** mit Soll/Ist-Vergleich,
5. ein minimales **Kontaktverzeichnis**,
6. einen **PDF-Gesamtexport**,
7. eine **MCP-Schnittstelle**, über die ein LLM die App bedienen kann.

Eine Installation verwaltet genau **ein** Bauprojekt und hat genau **einen** Nutzer.

**Leitprinzipien (in dieser Rangfolge):**

1. **Datensicherheit:** Keine Aktion, kein Update und kein Absturz darf zu Datenverlust führen.
2. **Fertige Bausteine:** Wo möglich bewährte Bibliotheken nutzen statt selbst zu bauen.
3. **Einfache Bedienung**, auf Desktop wie auf dem Smartphone.

## 2. Begriffe

| Begriff                      | Bedeutung                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Position**                 | Ein Element der Baustruktur, z. B. „Rohbau“ oder „Mauerwerk EG“. Positionen bilden einen Baum beliebiger Tiefe.                                 |
| **Kontakt**                  | Firma oder Person (z. B. Rohbauer, Elektriker, Architektin) mit minimalen Kontaktdaten.                                                         |
| **Tageseintrag**             | Bautagebuch-Eintrag zu genau einem Kalendertag, mit Wetter und benutzerdefinierten Feldern.                                                     |
| **Gesprächsnotiz**           | Eigenständiger Eintrag zu einem Gespräch, der einem Tag zugeordnet ist (bisher einzige Art von Sondereintrag).                                  |
| **Benutzerdefiniertes Feld** | Vom Nutzer angelegtes strukturiertes Feld für Tageseinträge, z. B. „Anwesende Firmen“ oder „Arbeitsstunden Eigenleistung“.                      |
| **Schätzung**                | Erwartete Kosten einer Position zu einem Zeitpunkt. Ändert sich im Lauf der Zeit, der Verlauf wird gespeichert. Kann auf ein Angebot verweisen. |
| **Angebot**                  | Angebot eines Kontakts zu einer Position (PDF + Betrag).                                                                                        |
| **Rechnung**                 | Rechnung eines Kontakts mit Status _erwartet_, _offen_ oder _bezahlt_. Aufteilbar auf eine oder mehrere Positionen.                             |
| **Prognose**                 | Erwartete Endkosten einer Position, berechnet aus Schätzung, Rechnungen und Fortschritt.                                                        |
| **Ereignis**                 | Unveränderlicher Eintrag im Ereignisprotokoll („Schätzung von Position X auf 12.000 € geändert“). Daraus wird jeder Datenstand berechnet.       |
| **Zeitachse**                | Chronologische Ansicht aller Ereignisse.                                                                                                        |
| **MCP**                      | Model Context Protocol: Standard, über den ein LLM-Client (z. B. Claude) Funktionen einer Anwendung aufrufen kann.                              |

## 3. Funktionale Anforderungen

### 3.1 Positionen (Baustruktur)

- **POS-01** Positionen sind hierarchisch als Baum beliebiger Tiefe organisiert, z. B. _Rohbau › Mauerwerk › Mauerwerk EG_, _Ausbau › Elektro_. Das Projekt startet leer.
- **POS-02** Positionen können angelegt, umbenannt, verschoben (Drag & Drop) und sortiert werden.
- **POS-03** Löschen ist ein Archivieren: Die Position verschwindet aus den Ansichten, Verweise aus Tagebuch und Rechnungen bleiben gültig, sie ist wiederherstellbar.
- **POS-04** Felder je Position:
  - Name, Beschreibung (Markdown)
  - Status: _geplant_ / _beauftragt_ / _in Arbeit_ / _abgeschlossen_
  - Fortschritt in %
  - geschätzte Dauer in Tagen
  - Abhängigkeiten zu anderen Positionen (siehe 3.3)
  - Kostenschätzung, Angebote (siehe 3.5)
  - ausführender Kontakt (siehe 3.6) **oder** Kennzeichen „Eigenleistung“
- **POS-05** Übergeordnete Positionen berechnen ihre Werte automatisch aus den Unterpositionen:
  - **Kosten** (Schätzung, Rechnungen, Prognose): einfache Summe
  - **Zeitraum:** vom frühesten Start bis zum spätesten Ende
  - **Fortschritt:** Mittelwert der Unterpositionen, **gewichtet nach Dauer**. Beispiel: A (10 Tage, 100 %) und B (30 Tage, 0 %) ergeben 25 %.
- **POS-06** Fortschritt und Dauer werden nur bei Positionen ohne Unterpositionen von Hand gepflegt.
- **POS-07** Die Detailansicht einer Position zeigt alles, was mit ihr verknüpft ist: Tagebucheinträge, Gesprächsnotizen, Rechnungen, Angebote, Schätzungsverlauf, Kontakt.

### 3.2 Bautagebuch

- **TB-01** Pro Kalendertag gibt es höchstens einen Tageseintrag.
- **TB-02** Einträge werden in Markdown geschrieben. Bilder lassen sich per Upload, Drag & Drop, aus der Zwischenablage oder direkt mit der Handykamera einfügen und werden in der App gespeichert.
- **TB-03** Es gibt einen getrennten **Lesemodus** (gerendertes Markdown, Bilder als Galerie bzw. vergrößerbar) und einen **Schreibmodus** (Editor). Ungespeicherte Änderungen im Schreibmodus werden lokal im Browser zwischengespeichert und gehen auch bei einem Verbindungsabbruch oder einem versehentlich geschlossenen Tab nicht verloren.
- **TB-04** **Wetter:** Der Ort der Baustelle wird einmal in den Einstellungen hinterlegt, entweder über eine Ortssuche oder als Koordinaten. Beim Anlegen eines Tageseintrags lädt die App das Wetter dieses Tages von einer kostenlosen Wetter-API ohne Schlüssel (Open-Meteo) und speichert es im Eintrag.
  - Gespeicherte Werte: Wetterlage (z. B. „Regen“), Tiefst- und Höchsttemperatur, Niederschlagsmenge, maximale Windgeschwindigkeit.
  - Wird das Wetter für den laufenden Tag abgerufen, ist es eine Vorhersage und als _vorläufig_ gekennzeichnet. Am Folgetag ersetzt die App vorläufige Werte einmalig durch die gemessenen. Diese Aktualisierung erscheint in der Zeitachse.
  - Endgültige oder von Hand korrigierte Werte überschreibt die App nie. Ein erneuter Abruf ist nur auf ausdrücklichen Wunsch möglich.
  - Ist die API nicht erreichbar, lässt sich der Eintrag trotzdem speichern. Das Wetter wird später automatisch nachgeladen oder von Hand eingetragen.
- **TB-05** **Benutzerdefinierte Felder:** Der Nutzer kann in den Einstellungen eigene strukturierte Felder für Tageseinträge anlegen, umbenennen, sortieren und ausblenden.
  - Feldtypen: Text, Zahl, Ja/Nein, Auswahlliste, Kontakte (Mehrfachauswahl, z. B. „Anwesende Firmen“).
  - Ausblenden oder Umbenennen eines Felds löscht keine bereits erfassten Werte.
  - Der Typ eines Felds ist nach dem Anlegen nicht mehr änderbar, damit alte Werte gültig bleiben.
- **TB-06** **Gesprächsnotizen** haben einen Titel, Teilnehmer (Kontakte, optional) und Inhalt in Markdown inkl. Bildern. Sie sind einem Tag zugeordnet. Ein Tag kann mehrere Gesprächsnotizen haben, auch ohne Tageseintrag. Im Tageseintrag erscheinen sie als Links.
- **TB-07** Im Text kann auf Positionen verwiesen werden, per `@` mit Autovervollständigung. Im Lesemodus werden Verweise als Links mit dem aktuellen Namen der Position dargestellt. Die Position zeigt umgekehrt alle Einträge, die auf sie verweisen.
- **TB-08** Navigation über Kalender bzw. Zeitleiste und Volltextsuche über Tageseinträge und Gesprächsnotizen.
- **TB-09** Beim Hochladen eines Bildes fragt die App, ob es in **Originalgröße** oder **verkleinert** gespeichert werden soll. Bei mehreren Bildern gilt die Auswahl für alle, und die zuletzt gewählte Option ist vorausgewählt. Für die Anzeige werden unabhängig davon Vorschaubilder erzeugt.
- **TB-10** Wurden Fotos laut ihren EXIF-Daten an einem anderen Tag aufgenommen als dem des Eintrags, bietet der Dialog an, sie auf ihre Aufnahmetage zu verteilen. Sie werden dann ans Ende der Einträge jener Tage gehängt (die Einträge entstehen bei Bedarf); die übrigen kommen wie gewohnt in den Editor. Danach zeigt die App, wie viele Bilder an welchen Tagen abgelegt wurden, mit Links dorthin.
- Festlegung: Maßgeblich ist das Aufnahmedatum (DateTimeOriginal, ersatzweise Digitalisierung oder letzte Änderung) in der Ortszeit der Kamera. Fotos ohne EXIF-Datum bleiben am aktuellen Tag. Die Wahl wird wie die Bildgröße vorausgewählt. Gilt nur im Tageseintrag, nicht in Gesprächsnotizen.

### 3.3 Terminplan

- **ZP-01** Positionen werden als Vorgänge in einem Gantt-Diagramm dargestellt. Auf dem Smartphone gibt es zusätzlich eine kompakte Listenansicht.
- **ZP-02** Zwischen Positionen können Abhängigkeiten der Art „B beginnt nach Ende von A“ definiert werden, optional mit Wartezeit in Tagen (z. B. Estrich: 21 Tage Trocknung vor Bodenbelag). Zirkuläre Abhängigkeiten werden abgelehnt.
- **ZP-03** **Automatische Vorwärtsplanung:** Aus Projektstart, Dauern und Abhängigkeiten berechnet die App für jede Position den frühesten Start und das früheste Ende. Ändert sich eine Dauer oder Abhängigkeit, verschieben sich alle Nachfolger automatisch.
- **ZP-04** Für eine Position kann ein Termin „frühestens am“ festgelegt werden (z. B. Fenster-Liefertermin).
- **ZP-05** Tatsächliche Start- und Endtermine werden erfasst. Die Planung der restlichen Positionen rechnet ab dem Ist-Stand weiter.
- **ZP-06** Dauern und Wartezeiten werden in **Kalendertagen** angegeben. Wochenenden und Feiertage werden nicht gesondert behandelt.

### 3.4 Rechnungen

- **RE-01** Eine Rechnung hat einen von drei Status:

  | Status       | Bedeutung                                        | PDF          |
  | ------------ | ------------------------------------------------ | ------------ |
  | **erwartet** | Rechnung ist absehbar, liegt aber noch nicht vor | optional     |
  | **offen**    | Rechnung liegt vor, ist noch nicht bezahlt       | erforderlich |
  | **bezahlt**  | Rechnung ist bezahlt und damit abgeschlossen     | erforderlich |

- **RE-02** Rechnungen werden als PDF hochgeladen. Die Originaldatei wird unverändert gespeichert und ist in der App ansehbar.
- **RE-03** Felder: Rechnungssteller (Kontakt), Rechnungsnummer, Rechnungsdatum, Betrag, Fälligkeit, Zahldatum (bei _bezahlt_), Notiz. Bei _erwartet_ sind nur Rechnungssteller und ein erwarteter Betrag nötig.
- **RE-04** Alle Beträge in der App sind **Bruttobeträge**. Es gibt nur einfache Rechnungen.
- **RE-05** Rechnungen und Positionen stehen in einer **n:m-Beziehung**: Eine Position kann mehrere Rechnungen haben, und eine Rechnung kann mehrere Positionen betreffen. Bei mehreren Positionen wird der Betrag in Euro oder Prozent aufgeteilt. Die App prüft, dass die Aufteilung genau den Rechnungsbetrag ergibt.
- **RE-06** Rechnungsliste mit Filter und Sortierung (Status, Fälligkeit, Kontakt, Position). Überfällige offene Rechnungen werden hervorgehoben.
- **RE-07** Zu jeder offenen Rechnung gehört eine Aufgabe „Rechnung bezahlen“ mit der Fälligkeit als Zieltermin. Erwartete Rechnungen lösen noch keine Zahlung aus. Abhaken markiert die Rechnung als bezahlt, erneutes Öffnen setzt sie auf offen. Die App führt keine Überweisung aus.
- **RE-08** Eine bezahlte Rechnung erscheint als erledigte Aufgabe am Bezahltag im Tagebuch, auch bei direkter Eingabe an der Rechnung. Eine Datumskorrektur verschiebt den Eintrag. Archivierung und Wiederherstellung folgen der Rechnung.

### 3.5 Kostenplanung

- **KO-01** Für jede Position kann eine Kostenschätzung eingegeben werden: Betrag, optional Begründung und optional ein Verweis auf ein Angebot als Quelle.
- **KO-02** An Positionen können Angebote angehängt werden (PDF, Kontakt, Datum, Betrag). Ein Angebot ändert die Schätzung **nicht** automatisch. Der Nutzer kann aber beim Ändern der Schätzung ein Angebot als Grundlage auswählen.
- **KO-03** **Schätzungsverlauf:** Jede Änderung einer Schätzung wird mit Zeitpunkt, Begründung und ggf. verknüpftem Angebot festgehalten und als Verlauf angezeigt (Tabelle und Diagramm).
- **KO-04** **Prognose je Position:** Sobald Rechnungen vorliegen, ersetzt die App die Schätzung anteilig durch reale Kosten, abhängig vom Fortschritt:
  > Prognose = Summe der Rechnungen + aktuelle Schätzung × (100 % − Fortschritt)
  >
  > Beispiel: Schätzung 10.000 €, Fortschritt 50 %, Rechnungen 6.000 € → Prognose 6.000 + 5.000 = **11.000 €**. Bei 100 % gilt nur noch die Rechnungssumme.

  In die Summe der Rechnungen gehen alle Status ein: _bezahlt_ und _offen_ mit ihrem Rechnungsbetrag, _erwartet_ mit dem erwarteten Betrag.
- **KO-05** Liegen die Rechnungen einer Position deutlich über Schätzung × Fortschritt, weist die App darauf hin. Das ist ein Zeichen, dass der Fortschritt nicht gepflegt ist oder Kosten doppelt gezählt werden.
- **KO-06** **Kosten-Dashboard** mit:
  - bereits bezahlt
  - offen (liegt vor, nicht bezahlt)
  - erwartet (noch nicht vorliegende Rechnungen)
  - prognostizierte Gesamtkosten
  - Vergleich ursprüngliche Schätzung ↔ aktuelle Schätzung ↔ Prognose, absolut und in %
  - Abweichung je Position bzw. Bereich (größte Überschreitungen zuerst)
  - Entwicklung der Gesamtprognose über die Zeit (Diagramm, basierend auf dem Schätzungsverlauf)
- **KO-07** Alle Kostenwerte werden über den Positionsbaum aufsummiert.
- **KO-08** Nebenkosten (Grundstück, Notar, Grunderwerbsteuer, Gebühren …) legt der Nutzer selbst als normale Positionen an.

### 3.6 Kontakte

- **KT-01** Ein minimales Kontaktverzeichnis für Firmen und Personen mit den Feldern Name, Ansprechpartner, Telefon, E-Mail und Notiz.
- **KT-02** Kontakte werden an Positionen (ausführend), Angeboten, Rechnungen (Rechnungssteller), Gesprächsnotizen (Teilnehmer) und benutzerdefinierten Feldern ausgewählt. Ein neuer Kontakt lässt sich direkt bei der Auswahl anlegen, ohne die Ansicht zu wechseln.
- **KT-03** Die Detailansicht eines Kontakts zeigt seine Positionen, Angebote, Rechnungen (mit Summe) und Gesprächsnotizen.
- **KT-04** Kontakte werden nur archiviert, nie gelöscht.

### 3.7 PDF-Export

- **EX-01** Das gesamte Projekt lässt sich als **eine** PDF-Datei exportieren.
- **EX-02** Vor dem Export zeigt die App einen Optionsdialog. Die zuletzt gewählten Optionen sind vorausgewählt. Optionen:
  - Abschnitte einzeln an- und abwählbar (siehe EX-03)
  - Zeitraum für das Bautagebuch
  - Rechnungs-PDFs anhängen ja/nein
  - Angebots-PDFs anhängen ja/nein
  - Bilder in voller oder reduzierter Auflösung
- **EX-03** Mögliche Abschnitte in dieser Reihenfolge:
  1. Deckblatt, Inhaltsverzeichnis
  2. Positionsliste (Baum mit Status, Fortschritt, Termin, Kontakt, Schätzung, Prognose)
  3. Terminplan als gerendertes Gantt-Diagramm
  4. Kostenübersicht (Kennzahlen des Dashboards)
  5. Bautagebuch chronologisch, schön gesetzt, mit Wetter, benutzerdefinierten Feldern, Bildern und Gesprächsnotizen
  6. Rechnungsliste
  7. Kontaktliste
  8. Anhang: Rechnungs- und ggf. Angebots-PDFs im Original

### 3.8 MCP-Schnittstelle (LLM-Bedienung)

- **MCP-01** Die App stellt einen **MCP-Server** bereit, über den ein LLM-Client die App bedienen kann. Er läuft im selben Container und ist per HTTP unter `/mcp` erreichbar (Transport „Streamable HTTP“).
- **MCP-02** **Lesen:** Positionen, Kontakte, Tagebuch, Gesprächsnotizen, Terminplan, Rechnungen, Angebote, Kosten-Dashboard, Zeitachse und frühere Datenstände.
- **MCP-03** **Schreiben:** Das LLM kann dieselben fachlichen Aktionen ausführen wie die Oberfläche. Änderungen werden direkt ausgeführt, ohne Bestätigung in der Oberfläche.
- **MCP-04** Oberfläche und MCP-Server nutzen **dieselbe Befehlsschicht** mit denselben Prüfungen. Über MCP ist nichts möglich, was die Oberfläche nicht erlaubt.
- **MCP-05** Jede Änderung über MCP ist in der Zeitachse als „über MCP“ gekennzeichnet und lässt sich dadurch gezielt nachvollziehen und korrigieren.
- **MCP-06** **Dateien:** Das LLM kann Bilder und PDFs hochladen (z. B. ein Baustellenfoto in den Tageseintrag oder ein Rechnungs-PDF) und vorhandene Dateien lesen (z. B. ein Rechnungs-PDF auslesen und die Felder ausfüllen).
- **MCP-07** Werkzeuge und Beschreibungen sind so formuliert, dass ein LLM sie ohne Zusatzwissen korrekt nutzt: klare Namen, deutsche Beschreibungen mit Beispielen, Positionen und Kontakte auch über ihren Namen auffindbar.
- **MCP-08** Zielclients sind **Claude Desktop und Claude Code** im selben Netz bzw. VPN wie der Server. Der MCP-Endpunkt hat wie die Oberfläche keinen eigenen Login.

## 4. Nicht-funktionale Anforderungen

### 4.1 Datensicherheit und Ereignisprotokoll

- **DS-01** Jede Änderung wird als unveränderliches Ereignis gespeichert (nur Anhängen, nie Überschreiben). Der aktuelle Zustand wird aus den Ereignissen berechnet (Event Sourcing).
- **DS-02** Dateien (PDFs, Bilder) werden unter ihrer Prüfsumme abgelegt und nie überschrieben oder gelöscht.
- **DS-03** „Löschen“ ist ebenfalls nur ein Ereignis und damit umkehrbar.
- **DS-04** **Zeitachse:** Eine chronologische Ansicht zeigt jede einzelne Änderung als lesbare Aktion, z. B. „Kostenschätzung _Mauerwerk_ von 10.000 € auf 12.000 € geändert“. Sie ist nach Bereich (Kosten, Tagebuch, Termine …), Position und Quelle (Oberfläche / MCP / automatisch) filterbar.
- **DS-05** Von jedem Punkt der Zeitachse aus kann der damalige Gesamtstand der App angesehen werden. Vergangene Stände sind **schreibgeschützt**. Fehler werden durch neue Änderungen korrigiert, die ebenfalls in der Zeitachse erscheinen.
- **DS-06** Schreibvorgänge sind transaktional. Ein Absturz oder Stromausfall hinterlässt keinen inkonsistenten Zustand.
- **DS-07** Ereignisse sind versioniert. Auch nach App-Updates bleiben alle alten Ereignisse lesbar, Updates verändern gespeicherte Daten nie.
- **DS-08** Gleichzeitiges Bearbeiten (Desktop, Handy und MCP) führt nicht zu stillem Überschreiben: Konflikte werden erkannt und angezeigt. Offene Ansichten aktualisieren sich, wenn an anderer Stelle etwas geändert wurde.
- **DS-09** **Ein-Klick-Backup:** Download eines ZIP-Archivs mit Ereignisprotokoll und allen Dateien direkt im Browser.
- **DS-10** Ein Backup-ZIP kann über die Oberfläche wieder eingespielt werden. Vor dem Einspielen wird das Archiv vollständig geprüft und automatisch ein Backup des aktuellen Stands angelegt.
- **DS-11** Automatisches tägliches Backup ins Datenverzeichnis. Die letzten 30 Stände bleiben erhalten (Anzahl konfigurierbar).

### 4.2 Technik und Bedienung

- **TE-01** Fertige Bibliotheken für Gantt, Markdown-Editor, PDF-Erzeugung, Diagramme, PDF-Vorschau und MCP-Server verwenden.
- **TE-02** Oberfläche auf Deutsch, Beträge in EUR (brutto), Datumsformat TT.MM.JJJJ, Zeitzone Europe/Berlin.
- **TE-03** Die Oberfläche ist auf Desktop **und** Smartphone gut bedienbar (responsives Layout). Unterstützt werden aktuelle Browser: Chrome, Firefox, Edge, Safari, jeweils auch auf iOS/Android.
- Festlegung: Automatisch getestet werden Chromium am Desktop und WebKit auf dem iPhone, also beide großen Engines und beide Layouts. Auf dem iPhone laufen nur die Abläufe, die man auf der Baustelle braucht: Tagebuch, Aufgaben, Kontakte, Pläne, Suche, Offline und Einstellungen. Firefox und Chrome auf Android laufen nicht eigens mit.
- **TE-04** Auf dem Handy können Fotos direkt mit der Kamera aufgenommen und in den Tagebucheintrag eingefügt werden. Ein Tageseintrag lässt sich auf der Baustelle schnell anlegen.
- **TE-05** Die einzige ausgehende Internetverbindung ist der Wetterabruf (TB-04). Die App funktioniert auch ohne Internetzugang des Servers, nur ohne automatisches Wetter.

### 4.3 Deployment

- **DE-01** Auslieferung als ein Docker-Image für **linux/amd64** und **linux/arm64**, Konfiguration über Umgebungsvariablen.
- **DE-02** Alle Daten liegen in einem einzigen Volume (`/data`). Der Container selbst kann jederzeit ersetzt werden.
- **DE-03** Kein Login für Oberfläche und MCP. Zugriffsschutz und HTTPS übernimmt die Umgebung (VPN, Reverse Proxy o. ä.).

## 5. Umfang

**Nicht vorgesehen:**

- Mehrere Nutzer, Benutzerverwaltung, Rollen, Rechte
- Mehrere Bauprojekte in einer Installation
- Vorlage für die Baustruktur
- Zurücksetzen auf einen früheren Datenstand (Korrektur erfolgt durch neue Änderungen)
- Abschlags-/Schlussrechnungen, Teilzahlungen, Skonto, Einbehalte, Nettobeträge
- Projektweiter Budget- bzw. Finanzierungsrahmen
- Arbeitstage- oder Feiertagskalender, andere Abhängigkeitsarten als „Ende → Anfang“
- Automatische Übernahme von Angeboten in die Schätzung
- Öffentlich erreichbarer MCP-Server (Claude Web/Handy-App)
- Buchhaltung, Steuer, Bankanbindung
- Offline-Betrieb

**Später möglich** (das Datenmodell darf es nicht verhindern):

- Basisplan einfrieren und Soll-Ist-Vergleich im Gantt, kritischer Pfad
- Vergleich zweier Datenstände
- Weitere Sondereintragstypen (Begehung, Abnahme, Mangel mit Status)
- Benutzerdefinierte Felder auch für Positionen

## 6. Erweiterungen (Version 1.1)

Jede Erweiterung ist eine eigene Anforderung. Die Reihenfolge ist die Priorität.

### 6.1 Heute-Linie im Gantt

- **GA-01** Das Gantt-Diagramm zeigt den heutigen Tag als rote senkrechte Linie, in der App und im PDF-Export.

### 6.2 Versionsinfo

- **VI-01** Die Einstellungen zeigen den letzten Git-Tag (falls vorhanden) und den Commit-Hash der laufenden App.
- **VI-02** Beide Angaben werden beim Bauen des Docker-Images ohne zusätzliche Handgriffe übernommen.

### 6.3 Kontakte

- **KT-05** Telefonnummer und E-Mail-Adresse sind anklickbar (Anruf bzw. neue E-Mail), in der App und im PDF.
- **KT-06** Kontakte erscheinen im PDF-Export (Abschnitt Kontaktliste, siehe EX-03).

### 6.4 Sonstige Dokumente

- **DO-01** Ein eigener Reiter „Dokumente“ verwaltet Dateien beliebigen Typs mit Titel, Datum und Zuordnung zu Positionen.
- **DO-02** Dokumente, Rechnungen und Angebote lassen sich aus Tagebuch und Wissensdatenbank referenzieren.
- **DO-03** An einen Tageseintrag lassen sich außer Bildern auch andere Dateien anhängen (z. B. PDF, .eml). Sie landen bei den sonstigen Dokumenten und werden im Eintrag verlinkt.
- **DO-04** Dokumente werden wie alles andere nur archiviert, nie gelöscht.

### 6.5 E-Mails

- **EM-01** E-Mails kommen ausschließlich per Upload als `.eml` in die App (Oberfläche oder MCP). Die App greift auf kein Postfach zu.
- **EM-02** Die App zeigt E-Mails an (Absender, Empfänger, Datum, Betreff, Text, Anhänge) und fasst Konversationen zusammen.
- **EM-03** Eine E-Mail erscheint automatisch im Bautagebuch am Tag ihres Versands (Europe/Berlin).
- **EM-04** E-Mail-Konversationen lassen sich in den PDF-Export aufnehmen.
- **EM-05** Beim Anzeigen wird nichts aus dem Internet nachgeladen und kein Skript ausgeführt.

### 6.6 Pläne

- **PL-01** Bau- und Ausführungspläne (PDF oder Bild) werden mit Titel hochgeladen und Positionen zugeordnet.
- **PL-02** Zu einem Plan lassen sich neue Versionen mit Datum und kurzer Beschreibung der Änderung hochladen. Ältere Versionen bleiben abrufbar.
- **PL-03** Jede Version erscheint im Bautagebuch am angegebenen Datum.

### 6.7 Wissensgraph

- **GR-01** Alles, was referenzierbar ist, erscheint als Knoten in einem Graphen: Positionen, Kontakte, Tagebuchtage, Gesprächsnotizen, Dokumente, E-Mails, Pläne, Rechnungen, Angebote und Wissenseinträge.
- **GR-02** Kanten zeigen die Beziehungen, sowohl die fachlichen (z. B. Rechnung → Position) als auch Verweise aus Texten.
- **GR-03** Der Graph lässt sich nach Art filtern; ein Knoten führt zur zugehörigen Ansicht.

### 6.8 Wissensdatenbank

- **WI-01** Wissenseinträge in Markdown (z. B. Gedanken zur Heizung), als Baum mit Untereinträgen.
- **WI-02** Einträge können alles Referenzierbare verweisen und selbst referenziert werden.

### 6.9 PWA

- **PWA-01** Die App lässt sich auf Handy und Desktop installieren.
- **PWA-02** Ohne Netz sind die zuletzt geladenen Daten lesbar. Ändern geht nur mit Verbindung; ungespeicherte Eingaben bleiben erhalten.
- **PWA-03** Das nötige HTTPS wird auf dem einfachsten Weg bereitgestellt und in der README beschrieben (Tailscale).

## 7. Erweiterungen (Version 1.2)

Jede Erweiterung ist eine eigene Anforderung und ein eigener Commit. Die Reihenfolge ist die Priorität.
Wo die Wünsche Spielraum lassen, steht die gewählte Auslegung unter „Festlegung“.

### 7.1 Mails im Tagebuch

- **EM-06** Ein Klick auf eine E-Mail im Tagebuch öffnet sie in der Seitenleiste, die Ansicht bleibt das Tagebuch.

### 7.2 Formatierte Mails im PDF

- **EX-10** E-Mails können formatiert (HTML-Fassung) in den PDF-Export übernommen werden.
- Festlegung: Exportoption, standardmäßig an. Skripte und nachgeladene Inhalte werden entfernt. Mails ohne HTML erscheinen als Text.

### 7.3 Mails und Kontakte

- **KT-07** Eine E-Mail ist mit den Kontakten verbunden, deren E-Mail-Adresse als Absender, Empfänger oder Kopie vorkommt.
- Festlegung: Verglichen wird die ganze Adresse ohne Beachtung der Groß-/Kleinschreibung. Die Verbindung ergibt sich beim Lesen und wirkt damit auch rückwirkend.

### 7.4 Verlauf je Kontakt

- **KT-08** Zu jedem Kontakt gibt es eine zeitlich sortierte Ansicht seiner E-Mails und Gesprächsnotizen.

### 7.5 Tagesfolge im Graphen

- **GR-04** Im Graphen ist jeder Tagebucheintrag mit dem vorherigen und dem nächsten verbunden.
- Festlegung: Gemeint ist der nächste Tag mit Eintrag, nicht der nächste Kalendertag.

### 7.6 Wissensdatenbank im PDF

- **EX-11** Die Wissensdatenbank ist ein Abschnitt des PDF-Exports, in der Reihenfolge des Baums.

### 7.7 Überschriften im Tagebuch (Fehler)

- **EX-12** Überschriften in Texten dürfen Gliederung und Lesezeichen des PDFs nicht verändern.

### 7.8 Reiter „Pläne“

- **PL-04** Ein eigener Eintrag in der Seitenleiste zeigt alle Pläne und öffnet mit einem Klick die aktuelle Fassung.

### 7.9 Wetter-Symbole

- **BT-20** Das Wetter wird zusätzlich durch ein kleines Symbol dargestellt (Sonne, Wolke, Regen …).

### 7.10 Zeitachse in den Einstellungen

- **UI-01** Die Zeitachse steht nicht mehr in der Hauptnavigation, sondern ist über die Einstellungen erreichbar.

### 7.11 Icon

- **UI-02** Die App hat ein eigenes Icon: im Browser-Tab, in der Kopfzeile und auf dem Startbildschirm.

### 7.12 Aufgaben

- **AU-01** Ein eigener Reiter verwaltet Aufgaben (z. B. „Daten an die Bank schicken“) mit Titel, Beschreibung und Zieltermin.
- **AU-02** Aufgaben können alles Referenzierbare verweisen und selbst referenziert werden.
- **AU-03** Ab dem Zieltermin erscheint eine offene Aufgabe im Tagebuch auf der heutigen Seite, bis sie erledigt ist.
- **AU-04** Eine erledigte Aufgabe steht im Tagebuch beim Tag ihrer Erledigung.
- Festlegung: Der Zieltermin ist freiwillig; Aufgaben ohne Termin stehen nur im Reiter. Vor dem Zieltermin steht die Aufgabe an ihrem Zieltermin als geplant.
- **AU-05** Eine Aufgabe kann zu einer Position und einem Kontakt gehören. Sie steht dann auch bei der Position und beim Kontakt, offene zuerst; dort lässt sich direkt eine neue anlegen, die gleich dazugehört. Die Aufgabenliste und die Aufgabenliste im PDF nennen Position und Kontakt.
- Festlegung: Beim Zusammenführen von Kontakten gehen ihre Aufgaben auf den verbleibenden über. Archivierte Aufgaben stehen nicht bei Position und Kontakt.
- **AU-06** Der Tag der Erledigung lässt sich in der Aufgabe nachträglich ändern, etwa wenn sie erst später abgehakt wurde. Die Aufgabe wandert dann im Tagebuch an diesen Tag.
- Festlegung: Abhaken setzt den heutigen Tag. Ein Tag in der Zukunft ist nicht erlaubt.

### 7.13 Formatierte Mails als Standard

- **EM-07** Hat eine E-Mail eine HTML-Fassung, wird diese zuerst angezeigt; der reine Text bleibt umschaltbar.

### 7.14 Prüfauftrag: Excel-Tabellen mit Euro-Office

- **PR-01** Den Aufwand prüfen, Euro-Office einzubinden, um Excel-Tabellen in der App zu bearbeiten und mit den Druckeinstellungen in den PDF-Export zu übernehmen. Ergebnis ist eine Einschätzung, noch keine Umsetzung.

## 8. Erweiterungen (Version 1.3)

### 8.1 Datenbank-Warnungen

- **WA-01** Die Einstellungen zeigen Warnungen zum Datenbestand.
- **WA-02** Erste Regel: Eine E-Mail enthält eine Adresse, zu der es keinen Kontakt gibt. Der Kontakt lässt sich direkt anlegen.
- Festlegung: Geprüft werden Absender, Empfänger und Kopie der abgelegten E-Mails. Adressen archivierter Kontakte gelten als bekannt. Jede Adresse wird einmal gemeldet.
- **WA-03** Zweite Regel: Ein WhatsApp-Chat gehört zu keinem Kontakt. Die Warnung öffnet den Chat zum Zuordnen; der Chatpartner lässt sich auch direkt als Kontakt anlegen.

### 8.2 Sprünge im PDF

- **EX-05** Eine Erwähnung im PDF führt per Klick zum Erwähnten: E-Mails, Dokumente und Pläne, Rechnungen, Angebote, Aufgaben, Positionen, Kontakte und Wissenseinträge. „Anlage N“ führt zum Trennblatt der Anlage.
- **EX-06** Damit jede Erwähnung ein Ziel hat, gibt es zusätzlich die abwählbaren Abschnitte Aufgabenliste, Angebotsliste sowie Dokumente und Pläne; die PDFs der Dokumente lassen sich anhängen.
- Festlegung: Steht das Ziel nicht im PDF (Abschnitt abgewählt, archiviert), bleibt die Erwähnung reiner Text.

### 8.3 Statistik

- **ST-01** Die Einstellungen zeigen, wie viele Einträge die Datenbank je Bereich enthält.
- **ST-02** Sie zeigen den belegten Speicher je Bestandteil: Datenbank, Bilder, PDF-Dateien, E-Mails, weitere Dateien, Vorschaubilder, Backups, Zwischendateien und die Summe.
- Festlegung: Archivierte Einträge werden getrennt gezählt. Die Statistik zeigt immer den aktuellen Stand, auch in der Ansicht früherer Stände.

### 8.4 Wettersymbole im PDF

- **EX-07** Im PDF steht vor dem Wetter eines Tages dasselbe Symbol wie in der App statt des Wortes „Wetter:“.
- Festlegung: Passt zu einer von Hand eingetragenen Wetterlage kein Symbol, bleibt „Wetter:“ stehen.

### 8.5 Bauherr

- **KT-09** Ein Kontakt lässt sich als Bauherr kennzeichnen.
- **KT-10** Die Adresse eines Bauherrn wird E-Mails nicht zugeordnet: nicht an der E-Mail, nicht im Graphen, nicht im Verlauf des Kontakts und nicht als Sprungziel im PDF.
- Festlegung: Die Adresse gilt weiterhin als bekannt und wird nicht als Warnung gemeldet. Die Teilnahme an Gesprächsnotizen und die Zuordnung zu Positionen bleiben.

### 8.6 Dateien ziehen und ablegen

- **UI-03** Dateien lassen sich außer über die Knöpfe auch durch Ziehen und Ablegen hinzufügen: auf den Seiten Dokumente und Pläne, in allen Textfeldern, beim PDF von Rechnungen und Angeboten und für neue Fassungen eines Plans.
- Festlegung: Daneben abgelegte Dateien bewirken nichts; der Browser öffnet sie nicht.

## 9. Erweiterungen (Version 1.4)

### Kreditplanung

Mehrere Angebote können verglichen werden. Pro Projekt darf höchstens ein Vertrag aktiv sein.
Archivierte Verträge behalten ihre Buchungen. Der Ist-Stand enthält bestätigte Buchungen bis zum
Stichtag. Der Tilgungsplan ergänzt künftige Planbuchungen und simuliert Monatszahlungen bis zum
Ende der Sollzinsbindung. Eine Tilgung erhöht den noch abrufbaren Betrag nicht.
Auszahlungen wirken zu Tagesbeginn, Tilgungen zum Tagesende. Sollzinsen fallen auf die Restschuld
an, Bereitstellungszinsen ab dem vereinbarten Datum auf den ungenutzten Kreditbetrag.

### 9.1 Mehrere Telefonnummern und E-Mail-Adressen

- **KT-11** Ein Kontakt hat beliebig viele Telefonnummern und E-Mail-Adressen. Jede ist anklickbar (KT-05) und zählt für die Zuordnung von E-Mails (KT-07).
- Festlegung: Eine Telefonnummer ist freier Text, z. B. „030 1234 (Büro)“. Leere und doppelte Einträge fallen weg, E-Mail-Adressen ohne Beachtung der Groß-/Kleinschreibung. Ein E-Mail-Feld aus früheren Versionen mit mehreren Adressen (getrennt durch Komma oder Semikolon) wird zu einer Liste.

### 9.2 Kontakte zusammenführen

- **KT-12** Zwei Kontakte lassen sich zusammenführen, etwa wenn dieselbe Firma oder Person doppelt angelegt wurde. Der eine geht im anderen auf.
- **KT-13** Der bleibende Kontakt übernimmt Telefonnummern, E-Mail-Adressen und Notiz des aufgelösten und wird Bauherr, wenn einer der beiden es war. Positionen, Angebote, Rechnungen, Gesprächsnotizen und Kontaktfelder im Tagebuch zeigen danach auf ihn.
- Festlegung: Name und Ansprechpartner des bleibenden Kontakts gelten; ein abweichender Ansprechpartner des aufgelösten wird in die Notiz übernommen. Das Zusammenführen lässt sich nicht rückgängig machen und ist die einzige Ausnahme von KT-04. In der Zeitachse und in früheren Datenständen bleibt der aufgelöste Kontakt sichtbar. Ein archivierter Kontakt lässt sich in einen aktiven auflösen, nicht umgekehrt.

### 9.3 Doppelte Dateien

- **DO-05** Wird eine Datei als Dokument hochgeladen, deren Inhalt schon als Dokument abgelegt ist, wird der Nutzer gewarnt. Er kann das vorhandene Dokument verwenden (im Text: einen Link darauf einfügen; in den Listen Dokumente und Pläne: es öffnen), die Datei trotzdem neu ablegen oder nichts tun.
- Festlegung: Verglichen wird nur der Inhalt über die Prüfsumme, nicht der Dateiname. Frühere Fassungen von Plänen zählen mit, archivierte Dokumente nicht. Eine E-Mail wird weiterhin nur einmal abgelegt; dann entfällt „trotzdem neu ablegen“. Über MCP nennt das Hochladen die vorhandenen Dokumente.

### 9.4 Angebote bei den Dokumenten, Fassungen in wählbarer Reihenfolge

- **DO-06** Angebote erscheinen auch unter „Dokumente“, mit eigenem Filter „Angebote“. Ein Klick öffnet das Angebot mit Anbieter, Position, Betrag, Notiz und seinen Fassungen; dort lässt es sich ändern und archivieren. Im Filter „Angebote“ wird ein neues Angebot erfasst, auch durch Ziehen eines PDFs auf die Seite.
- **KO-09** Angebote haben wie Pläne Fassungen: Ein überarbeitetes Angebot wird als neue Fassung mit eigenem PDF, Betrag, Datum und optional einer Beschreibung der Änderung abgelegt. Die aktuelle Fassung bestimmt Betrag und Datum des Angebots; frühere bleiben abrufbar.
- **DO-07** Bei Plänen und Angeboten lässt sich die Reihenfolge der Fassungen ändern; die letzte ist die aktuelle. Eine neue Fassung wird nach ihrem Datum einsortiert, so dass sich auch ein alter Stand nachträglich hochladen lässt, ohne die aktuelle zu verdrängen.
- Festlegung: Dieselbe Datei kann nicht zweimal Fassung desselben Plans oder Angebots sein. Die Doppelprüfung beim Hochladen (DO-05) kennt auch Angebote samt früherer Fassungen; ein Verweis auf ein Angebot öffnet es unter „Dokumente“. Über MCP: `angebot_neue_fassung`, `angebot_fassung_verschieben`, `dokument_fassung_verschieben` und `angebot_lesen`.

### 9.5 WhatsApp-Chats

- **DO-08** Ein WhatsApp-Export im Markdown-Format („# WhatsApp-Chat-Export: Name“, Tage als „## 5. Dezember 2026“, Nachrichten als „[14:45] **Name:** Text“) wird beim Hochladen als Chat erkannt und als Dokument „WhatsApp: Name“ abgelegt. Er wird als Verlauf mit Sprechblasen angezeigt: eigene Nachrichten („Du“) rechts, andere links, Hinweise von WhatsApp mittig, Tage als Trenner, Zitate und Anhänge (nur deren Art und Name, die Dateien sind nicht im Export) erkennbar.
- **DO-09** Die Nachrichten eines Chats erscheinen an ihrem Tag im Tagebuch, ebenfalls als Sprechblasen, und der Tag erscheint in der Tagesliste.
- **KT-14** Ein Chat gehört zu einem Kontakt, wenn ein Teilnehmer so heißt wie der Kontakt oder sein Ansprechpartner oder eine seiner Telefonnummern hat. Im Verlauf des Kontakts steht dann je Tag mit Nachrichten ein Eintrag, der den Chat an diesem Tag öffnet.
- **KT-15** Passt kein Name und keine Nummer, lässt sich ein Chat im Dokument von Hand einem oder mehreren Kontakten zuordnen (auch archivierten). Die Zuordnung von Hand ersetzt die automatische; ohne Auswahl gilt wieder die automatische. Beim Zusammenführen von Kontakten geht die Zuordnung auf den verbleibenden über.
- **DO-10** Chats haben Fassungen wie Pläne: Ein neuerer Export ersetzt den Chat ganz, frühere bleiben abrufbar. Wird ein Export eines schon abgelegten Chats (gleicher Name) hochgeladen, wird er automatisch dessen neue Fassung; im Dokument lässt sich die Datei auch von Hand tauschen. Angezeigt und zugeordnet wird immer die aktuelle Fassung.
- **DO-11** Auch Rechnungen erscheinen unter „Dokumente“ mit eigenem Filter, Suche, Archiv und demselben Formular wie unter „Kosten“. Ein PDF lässt sich im Rechnungsfilter ablegen. Die Doppelprüfung erkennt aktive Rechnungen. Eingebettete Fotos bleiben in den Texten.
- **EX-08** Der PDF-Export hat den abwählbaren Abschnitt „WhatsApp-Chats“: jeder Chat mit seinen Nachrichten im gewählten Zeitraum als Sprechblasen, nach Tagen getrennt. Im Bautagebuch steht je Tag und Chat ein Verweis, der zum Tag im Chat springt; ist der Abschnitt abgewählt, stehen die Nachrichten des Tages direkt im Tagebuch.

### 9.6 Suche über alles

- **SU-01** Eine Suche (Lupe in der Kopfzeile, auf dem Desktop auch Strg+K bzw. ⌘K) findet Positionen, Kontakte, Dokumente samt dem Text von PDFs, E-Mails und Textdateien, WhatsApp-Chats je Tag, Angebote und Rechnungen samt PDF-Text, Tageseinträge mit ihren Feldern, Gesprächsnotizen, Wissensseiten und Aufgaben.
- **SU-02** Sie verzeiht Tippfehler (ab vier Buchstaben einer, ab sieben zwei), findet Wortanfänge und hintere Teile zusammengesetzter Wörter („Dämmung“ findet „Dachdämmung“) und unterscheidet weder Groß- und Kleinschreibung noch „ä“ und „ae“.
- **SU-03** Die Treffer erscheinen nach Art gruppiert und nach Relevanz geordnet, mit hervorgehobenen Fundstellen und einem Auszug. Mit Pfeiltasten und Enter oder per Klick öffnet sich das Gefundene; ein Chat-Treffer springt zum Tag im Chat.
- **MCP-09** Claude kann über `alles_suchen` dieselbe Suche verwenden (`suchen` bleibt die Suche im Tagebuch).
- Festlegung: Bei mehreren Wörtern zählen zuerst Treffer, die alle enthalten; gibt es keine, genügt eines. Archiviertes wird nicht gefunden. Der Text von Dateien wird einmal gelesen und im Zwischenspeicher (`cache/text`, nicht im Backup) abgelegt.
