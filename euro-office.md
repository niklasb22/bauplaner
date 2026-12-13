# Prüfung: Excel-Tabellen mit Euro-Office (PR-01)

Stand 13.12.2026. Nur gelesen, nichts ausprobiert: Auf dem Entwicklungsrechner gibt es kein Docker.

## Kurz

**Machbar, aber der größte Brocken im ganzen Projekt, und ich würde noch warten.** Euro-Office ist kein Baustein,
den man in die App einbaut, sondern ein zweiter Server daneben. Geschätzter Aufwand: **5 bis 10 Arbeitstage**
(meine Schätzung, nicht gemessen).

Wenn es vor allem darum geht, dass Tabellen mit ihren Druckeinstellungen **in der PDF landen**, gibt es einen
viel kleineren Weg (siehe unten), etwa 1 bis 2 Tage.

## Was Euro-Office ist

Ein Ableger des ONLYOFFICE Document Server mit derselben Schnittstelle.

- **Reifegrad:** Version 9.3.8 ([Releases](https://github.com/Euro-Office/DocumentServer/releases)). Die
  frei verfügbaren Pakete bezeichnet das Projekt selbst als
  [zum Ausprobieren und Testen](https://euro-office.github.io/documentation/installation/releases/) gedacht.
- **Lizenz:** [AGPL-3.0 mit Zusatzbedingungen](https://github.com/Euro-Office/DocumentServer). ONLYOFFICE hat
  dem Projekt 2026 Lizenzverstöße vorgeworfen; laut
  [Wikipedia](https://en.wikipedia.org/wiki/Euro-Office) ist das beigelegt, an Originalquellen habe ich das
  nicht geprüft. Für die private Nutzung auf dem eigenen Server sehe ich darin kein praktisches Hindernis,
  eine Rechtsberatung ist das nicht.
- **Hardware:** mindestens [4 GB RAM und 5 GB Platz](https://euro-office.github.io/documentation/installation/docker/)
  für das Image. Die App selbst braucht einen Bruchteil davon.

## Was zu bauen wäre

1. Zweiten Container betreiben (bisher genügt einer), mit eigenem gemeinsamen Geheimnis (JWT).
2. Den Editor in die App einbetten. Er wird vom Document Server geladen, der Browser muss ihn also selbst
   erreichen, bei HTTPS unter einer zweiten HTTPS-Adresse (mit Tailscale ein zweiter Port).
3. Der Document Server holt die Datei von der App und meldet Änderungen zurück
   ([Callback](https://api.onlyoffice.com/docs/docs-api/usage-api/callback-handler)). Private Netzadressen muss
   man dafür [ausdrücklich erlauben](https://api.onlyoffice.com/docs/docs-api/get-started/how-it-works/opening-file).
4. Jede Speicherung als neue Fassung ablegen (wie bei Plänen), damit nichts verloren geht. Gespeichert wird
   erst einige Sekunden nach dem Schließen.
5. Tabellen über die
   [Umwandlung](https://api.onlyoffice.com/docs/docs-api/additional-api/conversion-api/request) als PDF holen
   und dem Export anhängen.

## Offene Risiken, die ein Prototyp klären müsste

- **Druckeinstellungen:** Die Umwandlung ignoriert Druckbereiche, solange man es nicht abstellt. Ob
  Ausrichtung, Skalierung und Ränder aus der Datei übernommen werden, steht nirgends. Genau das war dein
  Wunsch.
- **Handy:** Bei ONLYOFFICE ist das Bearbeiten im mobilen Browser den
  [kostenpflichtigen Versionen](https://api.onlyoffice.com/docs/docs-api/get-started/how-it-works/mobile-integration)
  vorbehalten. Euro-Office hat daran gearbeitet, ob es vollständig geht, habe ich nicht bestätigt gefunden.
- Euro-Office hat keine eigene Beschreibung der Schnittstelle; die von ONLYOFFICE gilt für eine neuere Version.
- Offline (PWA) ließen sich Tabellen nicht bearbeiten.

## Der kleinere Weg

Tabellen wie andere Dokumente hochladen, in Excel oder LibreOffice bearbeiten und als neue Fassung ablegen.
Für den PDF-Export kommt LibreOffice mit ins Image und wandelt die Datei mit ihren Druckeinstellungen um. Das
hält es bei einem Container, braucht keine zweite Adresse, vergrößert aber das Image um einige hundert MB.
Es fehlt nur das Bearbeiten direkt in der App. Auch hier sollte ein kurzer Versuch mit einer deiner Tabellen
vorausgehen.

## Empfehlung

Zuerst den kleineren Weg. Wenn das Bearbeiten in der App dann wirklich fehlt: einen Tag lang Euro-Office
neben der App starten und mit einer echten Tabelle Drucken und Handy ausprobieren, bevor etwas eingebaut wird.
