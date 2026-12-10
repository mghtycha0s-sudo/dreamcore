# Dreamcore Haven in Godot

Dieser erste Port enthält das bestehende Diorama mit seiner Startinsel. Er
liegt als eigenes Projekt neben der Webversion. Der [ursprüngliche Pilotplan](../docs/godot-plan.md)
beschreibt die Bewohner als spätere Ausbaustufe.

## Starten

In Godot **4.6.3 Standard** die Datei [project.godot](project.godot) importieren
und mit **F6** aus der Hauptszene oder mit **F5** das Projekt starten. Unter
Windows ist Forward+ eingerichtet. Godot benötigt zur Laufzeit weder Node.js
noch einen Vite-Server.

- **WASD** verschiebt die Kamera, **Q/E** drehen sie, das Mausrad zoomt.
- Im Baumenü lassen sich alle Bauwerke der Webversion auswählen. Pfade,
  Rutschenabschnitte, Haine, Kanäle, Terrassen und Abriss lassen sich mit
  gedrückter Maustaste malen. Ein Pinselstrich ist ein Schritt für Rückgängig.
- Mit **Esc** in den Auswahlmodus wechseln. Ein Bauwerk anklicken und auf
  einem freien Feld absetzen, um es zu verschieben. **R** dreht das Bauwerk
  oder die Bauvorschau, **C** ändert bei geeigneten Bauwerken die Variante.
- Fünf Stimmungen, Traumzeit und Traumdrift lassen sich im Menü einstellen.
  Dort sind auch die Grafikoptionen und das Bauraster erreichbar. **F5** im
  laufenden Spiel speichert ein Foto im Godot-Benutzerdatenordner.

## Spielstände aus dem Browser

Godot liest das 40×40-JSON der Webversion mit Wasser, Terrassen, Bauwerken,
Seeds, gemischten Geschossen und überbauten Pfaden. Bei älteren Dateien ohne
Terrassenraster startet das Gelände auf Ebene null. JSON-Import und -Export
stehen im Spielmenü. Die Schaltflächen **Speichern** und **Laden** benutzen
Godots eigenen Benutzerdatenordner.

Um einen vorhandenen Browser-Spielstand zu übernehmen, in der geöffneten
Webversion die Entwicklerkonsole aufrufen und den Inhalt des folgenden
Speicherschlüssels in eine lokale `.json`-Datei kopieren:

```js
copy(localStorage.getItem('dreamcore_haven_state_v1'))
```

In Godot diese Datei über **JSON importieren** öffnen.

## Stand des Ports

Das Geländeprofil, die Startwelt und die Modellbibliothek stammen aus dem
Three.js-Projekt. Godot baut Pfade, Treppen, Terrassen und modulare
Wasserrutschen zur Laufzeit auf. Die Startinsel verwendet die fertig
berechneten Fassaden und Gebäudegruppen. Nach Änderungen an diesen Gruppen
verwendet Godot einzelne Modulmodelle. Die vollständige Neuberechnung von
Fassaden, Dachterrassen und Ensembles ist noch offen.

Wasser, Glas und Licht sind mit Godot-Materialien umgesetzt. Wasser spiegelt
die Farbpalette aus der versetzten Traumzeit. Die Webversion hat mehr
Wasserdetails, Wolken und Partikel sowie adaptive Klangschichten. Der Port
verwendet kurze Bau- und Stimmungsgeräusche.

## Modelle aktualisieren und Bilder vergleichen

In der Wurzel des Repositorys `npm ci` ausführen und Vite auf Port 5178
starten. Die HTML-Referenz unter `/godot/tools/reference.html` verwendet dieselbe
Startinsel und Kamera wie Godot. Die Exportdateien lassen sich mit
`playwright-core` und einem vorhandenen Chromium-Browser neu erzeugen:

```powershell
npm run dev -- --host 127.0.0.1 --port 5178 --strictPort
# In einem zweiten Terminal. Die beiden Pfade an die lokale Installation anpassen.
node godot/tools/capture.mjs "file:///C:/tools/node_modules/playwright-core/index.mjs" "C:/Program Files/Google/Chrome/Application/chrome.exe" --assets-only
```

Der Schalter `--captures-only` erstellt nur die Three.js-Bilder. Einen
Godot-Vergleich erstellen:

```powershell
godot --path godot --resolution 1920x1080 -- --captures
```

Beide Läufe schreiben Morgen, Goldene Stunde, Tiefe Nacht und eine zweite
Kameraposition am Wasser nach `godot/captures/`. Pro Ansicht gibt es den
Standardlook und eine Einstellung mit ausgeschaltetem Tagesglühen, FXAA,
Kontaktschatten und Vignette. Traum-Bloom bleibt für den Vergleich aktiv.
Die Aufnahmen sind lokal und über Git ignoriert.
