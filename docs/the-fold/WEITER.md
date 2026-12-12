# The Fold · Übergabe

**Pause nach Schritt 5 und Mondhaus.** Schritt 5 wurde auf Wunsch auf die Gliederung des Grafikmenüs beschränkt. Keine neuen Qualitätsstufen, Sammelschalter oder Leistungsmessungen nachholen. Die bestätigte Stärke des filmischen Leuchtens beibehalten. Erst nach ausdrücklichem „Weiter“ mit Schritt 6 beginnen. H3 und 4C bleiben zurückgestellt. Kein automatischer Commit oder Push.

**Stilreferenz für künftige Gebäude ist das [Mondhaus](5-mondhaus-daemmerung.jpg).** Bei neuen Entwürfen zuerst den [Gebäudeleitfaden](../Gebaeude-Leitfaden.md) lesen. Die zwölf [Farbvarianten](5-farben-tag.jpg) sind fertig. [Mondarkaden für Opus](Opus-Mondarkaden.md) ist ein Vorschlag für einen separaten Auftrag. Erst bei ausdrücklicher Auswahl umsetzen.

Der [Glasbahnhof](Gebaeude.md) ist im Surreal-Test verfügbar. Das [Mondhaus](5-mondhaus-daemmerung.jpg) ist in beiden Ansichten als zusätzliche Bauform des Wohnmoduls wählbar. Die übrigen Gebäudeentwürfe sind für später vorgemerkt.

## Prompt zum Fortsetzen in einem neuen Chat oder Account

> Lies zuerst `docs/the-fold/WEITER.md`, `docs/the-fold/Auftrag.md` und `docs/the-fold/Harmonie.md`. Prüfe den lokalen Stand und erhalte alle vorhandenen Änderungen. Setze ausschließlich den in `WEITER.md` als Nächstes markierten Teilschritt um. Ist ein Schritt bereits angefangen, führe nur diesen zu Ende. Integriere für jeden neuen Effekt einen eigenen gespeicherten Schalter, teste die Änderung mit minimaler Browserprüfung und aktualisiere `WEITER.md`. Halte danach an, damit ich selbst committen kann. Kein automatischer Commit, kein Push, kein neuer Worktree. Erst nach meinem ausdrücklichen „Weiter“ mit dem nächsten Schritt beginnen.

Der Prompt gibt genau einen Schritt frei. Die spätere Nutzeranweisung zur Pause ersetzt den automatischen Durchlauf in Abschnitt 15 des [Auftrags](Auftrag.md). Im selben Chat genügt „Weiter“. Ein Wechsel des Accounts erfordert keinen Wechsel des Git-Branches.

## Projekt öffnen

- Je nach Rechner den Projektordner `C:\Coding\dreamcore` (4D) oder `D:\Coding\dreamcore` öffnen und den Prompt einfügen. Bei Beginn von 4D zeigten der lokale Branch `dreamcore` und `origin/main` auf `38a9579`. Die folgenden Git-Angaben zu Schritt 1 sind historisch.
- Beim Wechsel des Rechners den aktuellen Arbeitsordner übertragen oder das Übergabe-ZIP in einen **leeren** Ordner entpacken und den Ordner mit `package.json` öffnen. Das ZIP enthält eine lauffähige Momentaufnahme des Webprojekts mit lokalem Quellstand und Dokumentation, ohne Git-Historie, Anmeldedaten, Abhängigkeiten oder persönliche Spielstände. Ein älteres ZIP kennt spätere Änderungen nicht.
- Bei einer frischen Kopie mit Node.js und npm einmal `npm ci` ausführen. Falls der Projektserver noch nicht läuft, `npm run dev -- --port 5173 --strictPort` starten. [Lokale Anwendung](http://localhost:5173/) prüfen. Der eigene Kartenstand ist im Browser hinterlegt. Bei Browser- oder Rechnerwechsel unter **Karten → Spielstand exportieren** je Karte sichern und im Zielprofil importieren.
- Repository `mghtycha0s-sudo/dreamcore`. Zum Zeitpunkt von Schritt 1 zeigten `HEAD`, `origin/main` und der Remote-Branch `main` auf `da5773170d62d046bbcc7b15f05064e1cbee647d`. Der lokale Branch `dreamcore` hatte `nile-haven/dreamcore` als Upstream. Keine automatische Synchronisierung. Ein reiner Klon von `main` enthält die lokalen Arbeiten nicht.
- Vor Schritt 1 gab es bereits 19 geänderte Dateien in `src`, sechs unversionierte Quelldateien, die Riesenrad-Vorschau und weitere lokale Änderungen. Besonders wichtig sind die lokale Flussrichtung, Nebel, Gebäudevarianten, Spielplatz, Audio und HUD. Ein Commit nur des Übergabeordners sichert diese lokalen Arbeiten nicht.

## Ablauf bei jedem Schritt

1. Im Git-Projekt `git status -sb`, `git diff`, `git diff --cached`, neue Dateien und Bezug zu `origin/main` prüfen. Bei einem ZIP ohne `.git` direkt mit den vorhandenen Dateien arbeiten. Die [Analyse](Befund.md) und die in Abschnitt 2 aufgeführten aktuellen Dateien vor dem Implementieren lesen. [Vorlage](Vorlage.png) und [Vergleichsbilder](vorher/) ansehen.
2. Oben vor der ersten Änderung „in Arbeit“ eintragen. Bei Zwischenständen betroffene Dateien, letzten erfolgreichen Test und nächste offene Aufgabe ergänzen. Nach einer Unterbrechung zuerst den tatsächlichen Code mit der Notiz abgleichen.
3. Nur den freigegebenen Schritt bearbeiten. Je Effekt die Einstellung sofort im HUD und in `dreamcore_graphics_v1` integrieren. Ausschalten muss die vorherige Darstellung wiederherstellen und unnötige laufende Kosten vermeiden.
4. `npx tsc --noEmit` und `npm run build` ausführen. Bild, Bewegung, Abschalten, Persistenz nach Neuladen und Leistung auf Port 5173 kontrollieren. Die für den Schritt relevanten Punkte aus Abschnitt 16 prüfen und offene Tests nennen. Die Originalbilder und Messwerte bewahren.
5. Status, nächste Aufgabe, geänderte Dateien, Messergebnisse und Einschränkungen hier aktualisieren. Kurz berichten, optional eine Commit-Nachricht vorschlagen und **anhalten**. Die Person am Rechner entscheidet über Commit und Fortsetzung.

## Reihenfolge mit einzeln freizugebenden Schritten

| Schritt | Stand | Umfang und Abnahme |
| --- | --- | --- |
| 1 | Fertig | Architektur, Referenzbilder, Leistung. Ergebnisse in [Befund.md](Befund.md). Nur `docs/the-fold/` neu. |
| 2A | Fertig | Echte Wasserspiegelungen nach Abschnitt 4. Aus, Niedrig, Mittel, Hoch. [Vergleich Aus](2A-aus.jpg) und [Mittel](2A-mittel.jpg). |
| 2B | Fertig | Wasserlicht und Kaustiken nach Abschnitt 5. [Aus](2B-aus.jpg) und [An](2B-an.jpg). |
| 3A | Entfernt | Wanderlicht nach Abschnitt 6 wurde später auf Nutzerwunsch entfernt. Historischer [Vergleich](3A-an.jpg). |
| 3B | Fertig | Indirektes Licht nach Abschnitt 7. [Aus](3B-aus.jpg) und [An](3B-an.jpg). |
| 3C | Fertig | Bodennebel nach Abschnitt 8. Terrassen [vorher](3C-aus.jpg), [nachher](3C-an.jpg) und [später](3C-spaeter.jpg). |
| 3D | Entfernt | Atmosphärische Tiefe nach Abschnitt 8 wurde später auf Nutzerwunsch entfernt. Historischer [Vergleich](3D-an.jpg). |
| 4A | Fertig | Materialschimmer nach Abschnitt 10. [Aus](4A-aus.jpg) und [An](4A-an.jpg). |
| 4B | Entfernt | Mystische Schatten nach Abschnitt 9. Historische Vergleiche [Ring](4B-ring.jpg) und [Säulenreihe](4B-saeulen.jpg). |
| 4C | Zurückgestellt | Die Zwischenzeit aus Abschnitt 11 auf Wunsch des Nutzers vorerst überspringen. Nur auf ausdrückliche neue Anweisung wieder aufnehmen. |
| H1 | Fertig | Samtiger Boden. [Ausgangsbild vor H1](H1-vorher.jpg) und [neue Wiese](H1-an.jpg). |
| H4 | Fertig | Sanfte Vegetation [Aus](H4-aus.jpg) und [An](H4-an.jpg). [Ufergräser separat aus](H4-ohne-gras.jpg). |
| H2 | Fertig | Sanfte Felsen und dunkle Terrassenwände als Standard. Historischer [Vergleich](H2-aus.jpg) und [aktuelle Variante](H2-an.jpg). |
| H4b | Fertig | Automatische Vegetation [An](H4b-an.jpg) und [Aus](H4b-aus.jpg). |
| Bereinigung | Fertig | Sanfte Felsen als Standard, atmosphärische Tiefe und Wanderlicht entfernt. Erweiterter Bodennebel hat einen eigenen Schalter. |
| H3 | Zurückgestellt | Gebäude und Becken mit dem Boden verbinden. Erst auf erneuten Wunsch aufgreifen. |
| H5 | Lichtbalance fertig | Sonnenlauf später entfernt. Historischer Vergleich mit beiden Änderungen [vorher](H5-gold-aus.jpg) und [nachher](H5-gold-an.jpg). |
| H6 | Entfernt | Sanfte Inselkante und auslaufende Wasserfälle. Historischer Vergleich [Aus](H6-gold-aus.jpg) und [An](H6-gold-an.jpg). |
| Menü und Prismenlicht | Fertig zum Ausprobieren | „Boden & Vegetation“ als eigene Gruppe. Der vorhandene Prismenlicht-Schalter verwendet testweise die 1,75-fache Stärke. |
| Bildwellen | Fertig zum Ausprobieren | Optionale langsame Bildbewegung, standardmäßig aus. Der Nebelschalter heißt jetzt „Bodennebel“. |
| Traumdrift | Fertig | Der vorhandene Regler steuert auch die Stärke aktivierter Bildwellen. |
| H7 | Fertig | Blickführung geprüft. [Vor H1](H1-vorher.jpg), [H7-Test](H7-gesamt.jpg) und [aktuelle Lichtwirkung ohne automatische Vegetation](H7-aus.jpg) bei gleicher Kamera. |
| Glasbahnhof | Fertig | [Original](glasbahnhof-original.jpg), [Surreal-Test](glasbahnhof-surreal.jpg) und [Nacht](glasbahnhof-nacht.jpg). Alle Bahnhofsuhren ohne Zeiger. |
| 4D | Fertig | Filmisches Leuchten [aus](4D-nacht-aus.jpg) und [an](4D-nacht-an.jpg). Tagesglühen entfernt. |
| 5 | Fertig | [Grafikmenü](5-menue.png) gruppiert und [Mondhaus](5-bauformen.png) als zusätzliche Bauform umgesetzt. |
| 6 | Als Nächstes | Gemeinsame künstlerische Abstimmung und Abschlussbericht nach Abschnitten 16–17. Kurze Prüfungen bevorzugen und offene Punkte nennen. |
| Gebäude | Vorgemerkt | [Entwürfe und Prüfkriterien](Gebaeude.md) für Wohnmodule, große Gebäudeblöcke, Laternenpavillon, Schwimmbad, Mondobservatorium und Fahrgeschäfte. Erst nach gesonderter Freigabe umsetzen. |

## Stand nach 2A

- `src/engine/WaterReflection.ts` ist neu. Orthografische Spiegelkamera für y = 0 mit schräger Clipping-Ebene, verkleinertem HDR-Ziel, zeitlich begrenzter Aktualisierung und sofortiger Reaktion auf Kamerabewegung. Prozeduraler Himmel für leere Bereiche und erhöhte Gräben. Keine zweite Post-Processing-Kette oder zweite Schattenberechnung.
- `src/engine/SceneManager.ts` bindet die Spiegelung in Animation, Screenshot, Statistik und Ressourcenverwaltung ein. `src/engine/shaders/dreamWaterShader.ts` bricht das Spiegelbild mit den bestehenden lokalen Wellen. Die Flusskarte ist unverändert. `src/engine/builders/liminalBuilders.ts`, `parkBuilders.ts` und `poolBuilders.ts` markieren separate Wasserflächen zum Ausblenden im Spiegelpass.
- `src/App.vue`, `src/components/HudOverlay.vue` und `src/style.css` ergänzen **Atmosphäre → Grafikqualität → Wasserspiegelungen**. Voreinstellung Mittel. Die Auswahl wird unter `dreamcore_graphics_v1.reflections` im gespeicherten Grafikobjekt gehalten. Für einen Vergleich mit Schritt 1 im Testskript `settings.reflections` auf `'off'` setzen.
- `npx tsc --noEmit` und `npm run build` erfolgreich, Vite meldet erneut die Bundlegröße. Kurzer Chrome-Test mit 1120 × 660 in der Dämmerung an der Brücke. Alle vier Stufen setzen den gespeicherten Wert, keine Browserfehler. Bei Mittel 448 × 264 Pixel im Spiegelziel und 143 Draw-Calls insgesamt, davon 50 für die Spiegelung. Ein wiederverwendetes Bild und Aus verursachten jeweils 0 Spiegel-Draw-Calls. Drehen aktualisierte das Bild direkt.
- Noch offen für die Schlusskontrolle sind unter anderem die FPS nach 2A, der eigene dichte Spielstand, alle Karten und Stimmungen mit Spiegelungen, längere Kamerafahrten, Neuladen und Bauaktionen. Keine Videoaufnahme. Optionale Unterwasser-Silhouetten wurden weggelassen.
- Bereits vorhandene lokale Änderungen nicht versehentlich überschreiben. Vor einem selektiven Commit prüfen, welche Dateien frühere Arbeit enthalten. Das Übergabe-ZIP von 2A ist ein Schnappschuss. Bei späterem Gerätewechsel einen aktuellen Stand übertragen.

## Stand nach 2B

- **Atmosphäre → Licht & Effekte → Wasserlicht** ist voreingestellt und separat gespeichert. Die bisherigen Spiegelungen und die Flussrichtung bleiben unabhängig davon. Die schon vor 2B vorhandenen Lichtmuster bleiben beim Abschalten erhalten.
- Neu in `src/engine` sind `WaterLightField.ts` und `shaders/waterLight.ts`. Die 208 × 208 große Textur speichert lokale Wasserhöhe, Richtung und Intensität. Sie wird bei Änderungen der Bebauung oder des Geländes aktualisiert. Der Shader projiziert das Licht auf nahe Flächen, dämpft es nach Höhe und Ausrichtung und bricht das Muster im Flachwasser. Abschattung über belegte Rasterfelder ist eine Näherung.
- Außerdem geändert wurden `SceneManager.ts`, `InstancedPropManager.ts`, `builders/liminalBuilders.ts`, `shaders/cloudShadow.ts`, `shaders/dreamTerrainShader.ts`, `shaders/dreamWaterShader.ts` und `src/components/HudOverlay.vue`.
- TypeScript und Build erfolgreich. Kurzer Chrome-Vergleich der Brücke bei Dämmerung, 1120 × 660, Zoom 3,55, Spiegelungen Mittel, Schatten und Spiegelpass für beide Bilder aktualisiert. Je 153 Draw-Calls, davon 50 für die Spiegelung. Schalter und gespeicherter Wert geprüft, keine Browserfehler. Keine FPS-Messung. Poolwände, erhöhte Gräben, dicht bebaute Ufer und Bauaktionen bleiben für die Schlusskontrolle.

## Stand nach 3A

- **Atmosphäre → Licht & Effekte → Wanderlicht** ist voreingestellt und wird unabhängig von Farbdrift und Wasserlicht gespeichert. Zwei weiche, leicht unterschiedlich schnell wandernde Felder teilen die Wolkenzeit und die Weltkoordinaten von Terrain, Fassaden, Monolithen, Vegetation, Fels und Wasser. Die fünf Farbtöne interpolieren mit den vorhandenen Stimmungen. Keine zusätzlichen PointLights oder Renderpässe.
- Geändert wurden `src/engine/dreamMoods.ts`, `SceneManager.ts`, `InstancedPropManager.ts`, `shaders/cloudShadow.ts`, `shaders/dreamWaterShader.ts` und `src/components/HudOverlay.vue`. Das Terrain nutzt die gemeinsame Erweiterung in `withDriftingLight`. Für 3B vorhandene World-Space-Koordinaten und Materialbündelung beibehalten, Farbübertragung und Wasserlicht getrennt schaltbar halten.
- TypeScript und Build erfolgreich, Vite meldet die bekannte Bundlegröße. Kurzer Chrome-Vergleich bei Gold, 1120 × 660, Zoom 1,35. Ein und aus jeweils 243 Draw-Calls mit erzwungener Schatten- und Spiegelaktualisierung, davon 93 für die Spiegelung. Gespeicherte Schalterwerte stimmen. Keine Browserfehler. Für die dritte Aufnahme wurde die Wolkenzeit um 18 Einheiten vorgerückt. Vollständige Bewegungs-, Stimmungs- und FPS-Prüfung bleibt für Schritt 6.
- Für einen Vergleich mit Schritt 1 im Testskript zusätzlich `options.waterLight` und `options.wanderLight` auf `false` setzen. Bei einer frischen Kopie alle neuen Dateien mitnehmen, insbesondere `WaterReflection.ts`, `WaterLightField.ts` und `shaders/waterLight.ts`.

## Stand nach 3B

- **Atmosphäre → Licht & Effekte → Indirektes Licht** ist standardmäßig an. Der Schalter wird als `dreamcore_graphics_v1.options.indirectLight` gespeichert. Für Vergleiche mit Schritt 1 zusätzlich `options.indirectLight` auf `false` setzen. Vorschau auf diesem Rechner mit `npm.cmd run dev -- --port 5173 --strictPort` in `D:\Coding\dreamcore` gestartet. [Lokale Anwendung](http://localhost:5173/).
- Neu sind `src/engine/IndirectLightField.ts` und `src/engine/shaders/indirectLight.ts`. Die RGBA-Textur enthält zwei Felder mit je 208 × 208 Pixeln für Putz- und Poolfarben, Fenster, Wiesen und Höhen. Änderungen an Gelände und Gebäuden markieren sie zur Neuberechnung vor dem nächsten Rendern. Ausgeschaltet entfallen diese Berechnung und die beiden Texturabfragen im Shader. Keine neuen PointLights, Materialinstanzen pro Gebäude oder Renderpässe.
- Geändert wurden `src/components/HudOverlay.vue`, unter `src/engine/` die Dateien `SceneManager.ts`, `WaterLightField.ts`, `builders/buildingBuilders.ts`, `builders/houseModuleBuilder.ts`, `builders/shopModuleBuilder.ts`, `shaders/cloudShadow.ts` und `shaders/dreamTerrainShader.ts`. Wasserlicht und indirektes Licht nutzen dieselbe Berechnung der Ruheposition und bleiben getrennt schaltbar.
- TypeScript und Build erfolgreich, Vite meldet die bekannte Bundlegröße. Kurzer Chrome-Vergleich im frischen Flusstal, 1120 × 660, Tageszeit 0,80, Ziel (−8,5 / 0,2 / 2,5), Zoom 3,55, Spiegelungen Mittel, Schatten und Spiegelpass für beide Aufnahmen aktualisiert. [Aus](3B-aus.jpg) und [An](3B-an.jpg) jeweils 163 Draw-Calls, davon 57 für die Spiegelung. Keine Browser- oder Shaderfehler. HUD und gespeicherter Wert für beide Stellungen geprüft. Nach Neuladen blieb „Aus“ erhalten, die Texturversion blieb bei 0.
- Im separaten Testprofil ein Haus bei (30, 3) gebaut, nach (34, 6) versetzt und entfernt. Die Farbdaten am jeweiligen Standort wechselten von Schwarz zu RGB (255, 125, 92) und wieder zu Schwarz. Geprüft wurde die Karte nach jeder Aktion, die Bewegung selbst bleibt für Schritt 6 offen.
- Grenzen der Näherung sind eine vorherrschende Farbe und Fensterhöhe je Kartenpunkt. Das warme Streulicht folgt der Nachtstimmung und den Fensterpositionen, einzelne wechselnde Zimmerlichter werden zusammengefasst. Poolwände, Arkaden, Terrassen, weitere Stimmungen, Kamerafahrten und FPS bleiben für die Schlusskontrolle.

## Stand nach 3C

- **Atmosphäre → Licht & Effekte → Bodennebel** ist standardmäßig an. Die Auswahl wird unter `dreamcore_graphics_v1.options.extendedMist` gespeichert. Seit der Bereinigung steuert dieser eine Schalter den gesamten Nebelpass. Für Vergleiche mit Schritt 1 zusätzlich `options.extendedMist` auf `false` setzen.
- Geändert wurden `src/engine/shaders/groundMist.ts`, `src/engine/SceneManager.ts`, `src/components/HudOverlay.vue` und `src/style.css`. Der bestehende Pass nutzt eine zusätzliche RGBA-Karte mit 104 × 104 Pixeln. Höhenunterschiede und Senken folgen der Oberflächenkarte, Brücken und Lichtquellen der Bebauung. Bei ausgeschalteter Erweiterung entfällt die Aktualisierung dieser Detailkarte. Keine zusätzlichen Renderpässe oder Lichtquellen.
- Vier Abtastungen entlang des orthografischen Sichtstrahls begrenzen den Nebel an der sichtbaren Oberfläche. Die Wolkenzeit steuert die Drift und das Absinken an Geländestufen. Die Wasserhöhe berücksichtigt erhöhte Gräben. Die Uferdistanz hält tiefe Wasserflächen frei. Lichtstreuung ist eine lokale Annäherung über Spire-Türme und Gebäude mit hoher Nachtlichtpriorität.
- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Kurzer Chrome-Vergleich im frischen Flusstal bei Dämmerung (0,75), 1120 × 660, Spiegelungen Mittel, mit aktualisierten Schatten und Spiegelungen. Keine Browser- oder Shaderfehler. Hauptschalter und beide Stellungen der Erweiterung geprüft. Nach Neuladen blieb die Erweiterung aus, der bisherige Ufernebel aktiv und die Detailkarte bei Version 0.

| Ansicht | Bisheriger Nebel | Erweiterter Nebel | Draw-Calls in beiden Varianten, davon Spiegelung |
| --- | --- | --- | --- |
| Terrasse mit Graben und Monolith, Zoom 3,2 | [Vorher](3C-aus.jpg) | [Nachher](3C-an.jpg) · [Wolkenzeit um 20 erhöht](3C-spaeter.jpg) | 111, davon 25 |
| Brücke im Flusstal, Zoom 3,55 | [Vorher](3C-bruecke-aus.jpg) | [Nachher](3C-bruecke-an.jpg) | 162, davon 53 |
| Tiefes Becken, Zoom 3,55 | [Vorher](3C-becken-aus.jpg) | [Nachher](3C-becken-an.jpg) | 115, davon 31 |

- In den Bildern bleibt die Beckenmitte klar und der schmale Fluss ist weniger verhüllt. Der Zeitvergleich zeigt zwei Momentaufnahmen. Für Schritt 6 bleiben längere Bewegungs- und FPS-Messungen, weitere Stimmungen, Bergtal, Seeufer, Bauaktionen und der dichte Spielstand offen. Gleiche Draw-Calls erlauben keine Aussage über die GPU-Zeit.
- Beim Abschluss lagen 3B und 3C gemeinsam uncommittet im Arbeitsverzeichnis. Bei einer Übertragung auch die neuen Quelldateien von 3B und die Vergleichsbilder beider Schritte mitnehmen.

## Stand nach 3D

- **Atmosphäre → Licht & Effekte → Atmosphärische Tiefe** ist standardmäßig an und unabhängig vom Bodennebel unter `dreamcore_graphics_v1.options.atmosphericDepth` gespeichert. Für einen Vergleich mit Schritt 1 zusätzlich `options.atmosphericDepth` auf `false` setzen.
- Geändert wurden `src/engine/shaders/groundMist.ts`, `src/engine/SceneManager.ts`, `src/components/HudOverlay.vue` und die Nebelstatus-Abfrage in `docs/the-fold/referenz.cjs`. Der gemeinsame Pass läuft, sobald mindestens einer der beiden Effekte an ist. Der tatsächliche Nebelstatus ergibt sich aus `mistPass.mode`. Beide Effekte aus überspringt den Pass vollständig.
- Die Tiefenwirkung nimmt mit der Entfernung hinter der Zielebene der orthografischen Kamera zu. Die Lichtstimmung bestimmt den kühlen Farbton. Ein Filter mit einem Pixel Reichweite berücksichtigt Tiefensprünge. Himmel, helle Lichtquellen und die Umgebung der Auswahl oder Bauvorschau bleiben weitgehend frei. Transparente Oberflächen nutzen die Tiefe der dahinterliegenden Geometrie.
- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Ein kurzer Chrome-Lauf im frischen Flusstal bei Gold, 1120 × 660, Zoom 1,35, Spiegelungen Mittel, aktualisierte Schatten und Spiegelungen. Mit erweitertem Bodennebel [Aus](3D-aus.jpg) und [An](3D-an.jpg) jeweils 244 Draw-Calls, davon 93 für die Spiegelung. Ohne Bodennebel ebenfalls 244 bei aktiver Tiefe, 243 mit beiden Effekten aus. Schalter, gespeicherte Werte und Neuladen mit Tiefe aus und Nebel an geprüft. Keine Browser- oder Shaderfehler.
- [Bauvorschau](3D-bau.jpg) bei Zoom 3,55 mit Tiefe und ohne Nebel. Bauraster und rote Markierung des belegten Feldes sichtbar. Kein Gebäude platziert. Für Schritt 6 bleiben tatsächliche Platzierung und Auswahl, längere Kamerafahrten, weitere Stimmungen, Karten und FPS offen. Den vollständigen Referenzlauf nach der Anpassung der Statusabfrage erst dann ausführen.
- Die Schritte 3B, 3C und 3D liegen zum Abschluss gemeinsam uncommittet im Arbeitsverzeichnis. Neue Dateien und Vergleichsbilder mitnehmen.

## Stand nach 4A

- **Atmosphäre → Licht & Effekte → Materialschimmer** ist standardmäßig an und unter `dreamcore_graphics_v1.options.materialShimmer` gespeichert. Für Vergleiche mit Schritt 1 zusätzlich `options.materialShimmer` auf `false` setzen.
- Neu ist `src/engine/shaders/materialShimmer.ts`. Die gemeinsamen Materialien bekommen abhängig von Blickwinkel und Lichtstimmung perlmuttfarbene Glanzkanten, warmen Keramikglanz, glänzende Fliesen mit matten Fugen und leichte Putzvariationen. `shaders/architectureGlass.ts` simuliert Brechung am geriffelten Glas mit einem Himmelsverlauf. Fenster verwenden für die Raumtiefe zwei zusätzliche Bytes pro Scheitelpunkt. Etwa 4,4 % der Fenster-IDs zeigen eine andere Tageszeit. Diese Gestaltung gehört zu den Fenstern und erzeugt keine neue globale Lichtstimmung.
- Weiter geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts` und in `src/engine/builders/` die Dateien `buildingBuilders.ts`, `liminalBuilders.ts`, `dreamLandmarks.ts`, `chapelBuilder.ts`, `lighthouseBuilder.ts`, `templeBuilder.ts`, `surreal/mysticKit.ts` und `surreal/surrealTeacups.ts`.
- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Kurzer Chrome-Lauf im frischen Flusstal, 1280 × 800, Zoom 3,55, Spiegelungen Mittel, Schatten und Spiegelungen aktualisiert. Bei beiden Schalterstellungen 27 Materialgruppen im Hauptpass der Gebäude, davon eine für die gemeinsamen Fenster, und 71 Shaderprogramme. Keine Browser- oder Shaderfehler. Schalter, gespeicherte Werte und Neuladen mit Schimmer aus geprüft.
- Gleiche Draw-Calls in beiden Varianten. Ostviertel mit Glashalle und Pool bei 0,67 [Aus](4A-aus.jpg) / [An](4A-an.jpg) 137, davon 39 für die Spiegelung. Innenhof bei 0,82 [Aus](4A-hof-aus.jpg) / [An](4A-hof-an.jpg) 164, davon 56. Ladenzeile bei 0,41 [Aus](4A-markt-aus.jpg) / [An](4A-markt-an.jpg) 149, davon 46. Alle drei Aufnahmen mit unterschiedlichen Blickrichtungen. Einzelne seltene Fenster, weitere Gebäudetypen, fließende Bewegung und FPS bleiben für Schritt 6 offen.

## Historischer Stand nach 4B · Mystische Schatten inzwischen entfernt

- **Atmosphäre → Licht & Effekte → Mystische Schatten** ist standardmäßig an und unter `dreamcore_graphics_v1.options.mysticShadows` gespeichert. Für einen Vergleich mit Schritt 1 zusätzlich `options.mysticShadows` auf `false` setzen.
- Neu ist `src/engine/MysticShadows.ts`. Die erste Wartezeit nach Aktivierung oder Kartenwechsel beträgt 90–210 Sekunden. Ein Ring oder eine Säulenreihe gleitet 26–38 Sekunden mit sanften Übergängen über die Insel. Danach folgen 180–420 Sekunden Pause. Bei verborgenem Tab ruht der Ablauf. Abschalten beendet das Ereignis sofort.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/shaders/cloudShadow.ts` und `src/engine/shaders/dreamWaterShader.ts`. Die Projektion im gemeinsamen Wolkenshader berücksichtigt Lichtrichtung und Höhe für Terrain, Putz, Pflaster, Fels, Vegetation und Wasser. Keine zweite Schattenkamera, zusätzliche Geometrie oder weiteren Renderpässe. Eigenständige Spezialshader erhalten den Schatten nur bei entsprechender Einbindung.
- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Ein kurzer Chrome-Lauf im frischen Flusstal bei Gold, 1120 × 660, Zoom 1,35, Spiegelungen Mittel. [Aus](4B-aus.jpg), [Ring](4B-ring.jpg), [Ring nach weiteren 5,1 Sekunden](4B-spaeter.jpg) und [Säulen](4B-saeulen.jpg) jeweils 244 Draw-Calls, davon 93 für die Spiegelung. Keine Browser- oder Shaderfehler.
- Im Testprofil wurden die Wartezeit übersprungen, die Zeit schrittweise vorgerückt und Richtung und Form für die Bilder festgelegt. Die gezogene Dauer war 34,16 Sekunden, die anschließende Pause 216,13 Sekunden. Ein- und Ausblenden, zweiter Start, Abschalten im Ereignis und Neuladen mit „Aus“ geprüft. Natürliche Abstände, Bewegung in Echtzeit, weitere Karten und Stimmungen sowie FPS bleiben für Schritt 6 offen.
- Der [Gebäude-Leitfaden](../Gebaeude-Leitfaden.md) ist auch in der README verlinkt. Das Beispiel dient als Vorlage und wurde nicht als neues Gebäude eingebaut. Die Schritte 3B bis 4B, neue Quelldateien, Bilder und Dokumentation sind zum Abschluss gemeinsam uncommittet.

## Stand nach H1

- **Atmosphäre → Licht & Effekte → Samtiger Boden** ist standardmäßig an. Die Auswahl wird unter `dreamcore_graphics_v1.options.softMeadow` gespeichert. Aus stellt Moosgrün, Blüten, Nachtleuchten und den bisherigen Farbton des indirekten Wiesenlichts wieder her.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/shaders/dreamTerrainShader.ts` und `src/engine/shaders/indirectLight.ts`. Wiese und Terrassenoberseiten teilen größere, weichere Farbfelder. Die Blütengruppen blenden zwischen Zoom 1,35 und 3,15 ein. Nächtliche Leuchtpunkte treten in der Ferne zurück. Das indirekte Licht nutzt weiter eine angenäherte mittlere Wiesenfarbe. Bewegte Pollen, Bäume und Felsmaterialien sind unverändert.
- [Ausgangsbild nach 4B für H7](H1-vorher.jpg) vor der Codeänderung gesichert. Frisches Flusstal mit 192 Gebäudeeinträgen im separaten Chrome-Profil, 1440 × 810 bei DPR 1, Standardblickrichtung, Ziel (0,5 / 0,2 / 0,5), Zoom 1,06, Zeit 6, Wolkenzeit 9, Tageszeit 0,5, Traumdrift 0,9. Spiegelungen Hoch, Bloom, Farbdrift und Prismenlicht an, Bodennebel, Tiefe, Traumfarben, Tagesglühen und Lichtstrahlen aus. Bewegliche Objekte können zwischen Aufnahmen abweichen.

| Ansicht | Bisheriger Boden | Samtiger Boden | Draw-Calls in beiden Varianten, davon Spiegelung |
| --- | --- | --- | --- |
| Goldene Stunde, Übersicht | [Aus](H1-aus.jpg) | [An](H1-an.jpg) | 243, davon 93 |
| Goldene Stunde, Terrassen, Ziel (−10 / 0 / −13), Zoom 3,55 | [Aus](H1-nah-aus.jpg) | [An](H1-nah-an.jpg) | 112, davon 26 |
| Nacht, Übersicht | [Aus](H1-nacht-aus.jpg) | [An](H1-nacht-an.jpg) | 243, davon 93 |

- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Einen reservierten GLSL-Bezeichner nach dem ersten Test korrigiert. Schlusslauf ohne Browser- oder Shaderfehler. Umschalten, Speicherung, Neuladen mit „Aus“ und den Verlauf der Blütenstärke über neun Zoomstufen geprüft. Für Schritt 6 bleiben der persönliche Spielstand, weitere Karten und Stimmungen, längere Kamerafahrten zur Flimmerkontrolle sowie FPS und Framezeiten offen.
- H4 wurde nach der Rückmeldung zur Vegetation in der Planung vorgezogen und erweitert. Die Umsetzung steht aus. Alle bisherigen Arbeiten sind weiterhin uncommittet.

## Stand nach H4

- **Atmosphäre → Licht & Effekte → Sanfte Vegetation** und **Ufergräser** sind unabhängig und standardmäßig an. Beide Einstellungen liegen unter `dreamcore_graphics_v1.options` als `softVegetation` und `shoreGrass`. Für die ursprüngliche Darstellung Vegetation aus und Ufergräser an lassen. Ufergräser aus blendet in beiden Varianten die gemeinsame Instanzgruppe für Gras und Schilf einschließlich ihrer Schatten und Spiegelungen aus.
- Neue Geometrien in `src/engine/builders/meadowPlants.ts`. Die Pinien haben breite Kronen, die Zypressen abgerundete Spitzen, Büsche gestaffelte Blattpolster und Schilf gebogene Halme. Automatische Bepflanzung folgt einem ortsfesten Verteilungsmuster. Modelle der gesetzten Haine übernehmen Positionen, Arten und Varianten aus dem bisherigen Verfahren. Zypressen auf Schwebefelsen, Plätzen und am Sanktuarium verwenden dieselbe Formensprache. Spielstände werden beim Umschalten nicht verändert.
- Weitere Änderungen in `src/components/HudOverlay.vue`, unter `src/engine/` in `InstancedPropManager.ts`, `SceneManager.ts`, `buildingRegistry.ts`, `designThumbnails.ts`, `redesigns.ts` und unter `src/engine/builders/` in `natureBuilder.ts`, `dreamPathBuilder.ts`, `liminalBuilders.ts` und `templeBuilder.ts`.
- TypeScript und Build erfolgreich, Vite meldet erneut die Bundlegröße. Kurzer Chrome-Vergleich im frischen Flusstal mit den Einstellungen aus H1, Samtiger Boden an. Im ersten Lauf wurde beim Neuladen das bereits geöffnete Menü im Test versehentlich geschlossen. Der korrigierte Lauf endete ohne Browser- oder Shaderfehler. Beide Schalter, Kombinationen und Neuladen mit beiden aus geprüft.

| Ansicht | Bisherige Vegetation | Sanfte Vegetation | Draw-Calls alt → neu, davon Spiegelung |
| --- | --- | --- | --- |
| Goldene Stunde, Übersicht wie H1 | [Aus](H4-aus.jpg) | [An](H4-an.jpg) | 243 → 245, davon 93 → 94 |
| Goldene Stunde, Flussbogen, Ziel (6,5 / 0 / 8,5), Zoom 3,55 | [Aus](H4-nah-aus.jpg) | [An](H4-nah-an.jpg) | 124 → 126, davon 38 → 39 |
| Tag, Ufer, Ziel (−3,5 / 0 / 6,5), Zoom 3,55 | [Aus](H4-ufer-aus.jpg) | [An](H4-ufer-an.jpg) | 160 → 162, davon 55 → 56 |

- In der Übersicht sank die Zahl gerenderter Dreiecke von 667.118 auf 618.954. Am Flussbogen mit [Ufergräsern aus](H4-ohne-gras.jpg) 122 statt 126 Draw-Calls, davon 38 statt 39 für Spiegelungen. Daraus folgt keine FPS-Prognose. Für Schritt 5 bei Bedarf schlankere Varianten gemeinsamer Shader gegen „Aus“ messen, insbesondere Wanderlicht und mystische Schatten. Sind Bodennebel und atmosphärische Tiefe beide aus, entfällt ihr gemeinsamer Pass bereits.
- Alle 24 vorhandenen Haine über die Auswahlfunktion erkannt. Testhain gesetzt, Variante gewechselt und entfernt. Die Positionen und Farben von 59 entfernten Instanzen im geprüften Ausschnitt blieben bei Umschaltung zurück, beim Bauen und nach Neuladen stabil. Gebäudedaten, automatische Pflanzen, Wasser- und Höhenkarte vor und nach Umschaltung verglichen. Weitere Karten, eigene dichte Welt, längere Windanimation, einzelne Bauvorschauen und FPS auf dem alten Laptop sind offen.
- Für H5 eine leicht grünere Wiese in der Goldenen Stunde vergleichen, besonders links und am vorderen Inselrand. Die Tages- und Uferfarben separat beurteilen. H4 hat den Boden aus H1 beibehalten. Kein Commit.

## Stand nach H2

- **Atmosphäre → Licht & Effekte → Sanfte Felsen** ist standardmäßig an und unter `dreamcore_graphics_v1.options.softStone` gespeichert. Nach dem Vergleich mit helleren Wänden hat der Nutzer die neuen Berge zusammen mit der bisherigen dunklen Farbwirkung der Terrassen und ruhigerer Steinstruktur gewählt. „Aus“ zeigt wieder die ursprüngliche Felstextur und die spitzen Felsmodelle.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/InstancedPropManager.ts`, `src/engine/builders/terrainBuilder.ts` und `src/engine/shaders/dreamTerrainShader.ts`. Die neue Shadervariante nutzt die interpolierte Hangneigung und ein zusätzliches Byte je Scheitelpunkt für den Verlauf von der dunklen Basis zur Oberkante der Wände. Breitere geneigte Felsen ersetzen die Nadeln an denselben Standorten. Vulkan, Geländehöhen und Spielfeld bleiben erhalten. Die untere Inselkante gehört zu H6.

| Ansicht im frischen Flusstal mit Einstellungen wie H1 | Bisher | Neue Felsen | Draw-Calls in beiden Varianten, davon Spiegelung |
| --- | --- | --- | --- |
| Goldene Stunde, Übersicht | [Aus](H2-aus.jpg) | [An](H2-an.jpg) | 245, davon 94 |
| Goldene Stunde, Terrassen, Ziel (−10 / 0 / −13), Zoom 3,55 | [Aus](H2-nah-aus.jpg) | [An](H2-nah-an.jpg) | 114, davon 27 |
| Tag, Berghang, Ziel (−13 / 1,3 / −21), Zoom 2,38 | [Aus](H2-rand-aus.jpg) | [An](H2-rand-an.jpg) | 110, davon 25 |

- In der Übersicht sank die Zahl gerenderter Dreiecke von 618.954 auf 618.362. TypeScript, Build und kurzer Chrome-Test auf Port 5173 erfolgreich. Vite meldet erneut die Bundlegröße. Keine Browser- oder Shaderfehler. Vor der letzten Farbanpassung mehrfach umgeschaltet, Vegetationswechsel, Neuladen mit „Aus“ sowie Terrasse anheben und rückgängig machen geprüft. Gebäude, automatische Pflanzen, Wasser- und Höhendaten und die Positionen der Terrain- und Terrassengeometrie waren nach Umschaltung und Rücknahme identisch. Anschließend die dunkle Variante in allen drei Ansichten geprüft. Weitere Karten, persönlicher Spielstand, längere Kamerafahrten und FPS bleiben offen.
- H4b ist vorgemerkt. In `InstancedPropManager` die Sichtbarkeit von `pines`, `cypresses`, `shrubs` und `grass` getrennt von den Steinen steuern. Die vorhandene Wahl für Ufergräser beim Wiedereinschalten und bei Neuerstellung des Managers berücksichtigen. Keine Haine oder Gebäudemodelle ausblenden. Kein Commit.

## Stand nach H4b

- **Atmosphäre → Licht & Effekte → Automatische Vegetation** ist standardmäßig an und unter `dreamcore_graphics_v1.options.autoVegetation` gespeichert. Aus blendet die automatisch erzeugten Bäume, Büsche und Gräser mit ihren Schatten und Spiegelungen aus. Gesetzte Pflanzen, Wiese und Felsen bleiben sichtbar. Die Wahl für Ufergräser wird beim Wiedereinschalten berücksichtigt.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts` und `src/engine/InstancedPropManager.ts`. TypeScript und Build erfolgreich. Ein kurzer Chrome-Vergleich im Flusstal mit den Einstellungen aus H2 ergab 245 → 229 Draw-Calls, davon 94 → 90 für Spiegelungen. Gerenderte Dreiecke 618.362 → 533.142. Keine Browser- oder Shaderfehler. Alle 34 geprüften gesetzten Pflanzen und Schwebefelsen sichtbar, Spielstand beim Umschalten identisch. Wechsel der Vegetationsvariante und Persistenz aller drei Optionen geprüft. FPS bleiben offen.

## Stand nach der Bereinigung

- Die sanften Felsen und dunklen Terrassenwände aus H2 sind fest übernommen. Die alte Darstellung ist in den Vergleichsbildern dokumentiert. Wanderlicht und atmosphärische Tiefe wurden aus HUD, Einstellungen und Shadern entfernt.
- **Bodennebel** ist der einzige Nebelschalter. Bei bestehenden Einstellungen übernimmt er die bisherige Aktivierung des erweiterten Nebels. Die neue Auswahl wird unter `dreamcore_graphics_v1.options.extendedMist` gespeichert. Aus überspringt den Renderpass und die Aktualisierung der Nebelkarten.
- Geändert wurden `src/App.vue`, `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/InstancedPropManager.ts`, `src/engine/dreamMoods.ts` sowie `cloudShadow.ts`, `dreamTerrainShader.ts`, `dreamWaterShader.ts` und `groundMist.ts` unter `src/engine/shaders/`. Das [Referenzskript](referenz.cjs) verwendet den neuen Nebelschalter.
- TypeScript, Build und Syntaxprüfung des Referenzskripts erfolgreich. Vite meldet erneut die Bundlegröße. Kurzer Chrome-Lauf im Flusstal mit alten gespeicherten Werten für Nebel, Felsen und entfernte Effekte. Erweiterten Nebel bei Dämmerung ein- und ausgeschaltet und zusammen mit dem Vegetationsschalter nach Neuladen geprüft. Bei Nebel aus/an 161/162 Draw-Calls, jeweils 54 für Spiegelungen. Keine Browser- oder Shaderfehler. Die vollständige Leistungsmessung folgt in Schritt 5 und 6. Für den Vergleich mit Schritt 1 die fest übernommenen Felsen und entfernten Effekte im Protokoll berücksichtigen.
- Für H5 die kräftigere ursprüngliche Wiesenfarbe bei ausgeschalteter automatischer Vegetation in Tag und Goldener Stunde vergleichen. Eine langsam wechselnde Schattenrichtung am Tag und kürzere oder schwächere Gebäudeschatten bei Nacht prüfen. Kontaktschatten am Boden als eigene Einstellung beurteilen.

## Vergleich in H5 · Farbpalette und Lichtbalance vor der Entfernung des Sonnenlaufs

- H3 auf Wunsch zurückgestellt. Im HUD unter **Licht & Effekte** sind **Lichtbalance** und **Sonnenlauf** separat schaltbar. Beide sind standardmäßig an und werden unter `dreamcore_graphics_v1.options` als `lightBalance` und `sunPath` gespeichert. Beide aus stellt die bisherige Darstellung der ausgewählten Wiese wieder her.
- Lichtbalance stimmt in der Goldenen Stunde pfirsichfarbenes Sonnenlicht mit kühlerem Himmelslicht ab. Bei aktivem „Samtiger Boden“ wird das Grün kräftiger, die ruhigen Farbflächen und Blütengruppen aus H1 bleiben. Mit „Samtiger Boden“ aus bleibt das ursprüngliche Wiesenmaterial samt Blütenpunkten verfügbar. Persönliche Vegetations- und Bodeneinstellungen bleiben erhalten.
- Sonnenlauf ändert die Richtung über die bestehenden Stimmungen und blendet die Schlagschatten von der Dämmerung zur tiefen Nacht aus. Die Schattenkarte wird dann nicht neu gezeichnet. Sie bleibt im Shader gebunden, damit beim Übergang keine neuen Programme kompiliert werden müssen. Beim Aufhellen wird sie sofort aktualisiert. Kontaktschatten bleiben separat schaltbar.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/dreamMoods.ts` und unter `src/engine/shaders/` die Dateien `dreamTerrainShader.ts` und `indirectLight.ts`.

### Vergleich im Flusstal

Frisches Testprofil, 1440 × 810, Zoom 1,06, feste Kamera und Shaderzeit, Traumdrift 0,9. Automatische Vegetation, sanfte Vegetation, Ufergräser, Nebel, Traumfarben und Lichtstrahlen aus. Farbdrift und Prismenlicht an, Spiegelungen hoch. Die Spalten vergleichen jeweils dieselbe Bodenwahl.

| Stimmung | Ursprünglicher Boden vor H5 | Ursprünglicher Boden mit H5 | Samtiger Boden vor H5 | Samtiger Boden mit H5 |
| --- | --- | --- | --- | --- |
| Heller Traumtag | [Tag](H5-tag-vorher.jpg) | Unverändert | [Salbei](H5-tag-aus.jpg) | [Sommergrün](H5-tag-an.jpg) |
| Goldene Stunde | [Vorher](H5-gold-vorher.jpg) | [Nachher](H5-gold-original.jpg) | [Vorher](H5-gold-aus.jpg) | [Nachher](H5-gold-an.jpg) |

- [Morgen](H5-morgen.jpg) und [Dämmerung](H5-daemmerung.jpg) zeigen die geänderte Schattenrichtung. Zur Goldenen Stunde bleibt die Wiese neben den warmen Dächern deutlich grüner. Der Fluss hebt sich weiter ab.
- Nacht mit [bisherigem Licht](H5-nacht-aus.jpg), [28 % Schlagschatten](H5-nacht-schwach.jpg), [ausgeblendeten Schlagschatten](H5-nacht-an.jpg) und [zusätzlich deaktivierten Kontaktschatten](H5-nacht-ohne-kontakt.jpg). In der Übersicht ist der Unterschied zwischen 28 % und 0 % gering. Kontaktschatten geben den Gebäudefüßen Halt.
- Bei Tag und Gold 227 Draw-Calls mit und ohne H5, davon 89 für Spiegelungen. Nachts 221 statt 227 beim Vergleich mit einer Aktualisierung der Schattenkarte. Kurze Stichprobe bei ruhender Spiegelung und fixierter Zeit mit synchronem Auslesen eines Pixels, je sieben Bilder nach drei Aufwärmbildern. Median mit erzwungener Schattenaktualisierung bei 28 % Stärke 9,9 ms und 138 Draw-Calls, bei 0 % ohne Aktualisierung 8,7 ms und 132 Draw-Calls. Im normalen Spiel wird die Karte bereits bedarfsweise aktualisiert. Aus der Stichprobe lässt sich kein dauerhafter FPS-Gewinn ableiten.
- TypeScript, Build und kurzer Chrome-Test auf Port 5173 erfolgreich. Vite meldet erneut die Bundlegröße. Einstellungen nach Neuladen und Rückkehr der Schatten aus der Nacht in mehreren Zeitstufen geprüft. Keine Browser- oder Shaderfehler. Vollständiger Zeitraffer, persönliche Karte, weitere Karten und Laptop-FPS bleiben für die späteren Prüfungen offen. Kein Commit.

## Historischer Vergleich in H6 · Änderung inzwischen entfernt

- **Sanfte Inselkante** unter **Atmosphäre → Licht & Effekte** ist standardmäßig an. Die Einstellung wird unter `dreamcore_graphics_v1.options.softRim` gespeichert. Aus stellt die bisherige dunkle Unterkante und die hellen Wasserfälle wieder her.
- Die unteren Erdschichten übernehmen mit zunehmender Tiefe einen Teil der Himmelsfarbe an derselben Bildschirmposition. Der bestehende Himmel, der Grasrand und die Spielfläche bleiben optisch erhalten. Unter den beiden äußeren Wasserfällen verblasst die feste Wand stärker, die animierten Strähnen laufen weich aus. Bei Nacht nehmen sie am oberen Rand das Blau des Flusses auf. Die kleinen Terrassenwasserfälle bleiben unverändert.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/builders/terrainBuilder.ts` und `src/engine/shaders/dreamSkyShader.ts`. Die vorhandenen Materialien teilen den Verlauf und die Farbwerte des Himmels. Keine neue Geometrie, Textur oder zusätzlicher Renderpass.
- Flusstal mit den Einstellungen des H5-Vergleichs, beide H5-Schalter und samtiger Boden an, automatische Vegetation aus. 1440 × 810, feste Kamera und Shaderzeit pro Vergleichspaar, Spiegelungen hoch und Nebel aus. [Goldene Stunde vorher](H6-gold-aus.jpg) und [nachher](H6-gold-an.jpg) bei Zoom 1,06 mit jeweils 227 Draw-Calls, davon 89 für Spiegelungen. Bei Zoom 1,58 am [Wasserfall vorher](H6-fall-aus.jpg) und [nachher](H6-fall-an.jpg) jeweils 135, bei [Nacht vorher](H6-nacht-aus.jpg) und [nachher](H6-nacht-an.jpg) jeweils 129, davon je 48 für Spiegelungen. Dreieckszahlen je Paar identisch.
- Zusätzlich die Strähnen [0,65 Sekunden später](H6-nacht-spaeter.jpg) und gedrehte Ansichten am [Tag](H6-tag.jpg), am [Morgen](H6-morgen.jpg) und in der [Dämmerung mit erweitertem Bodennebel](H6-daemmerung.jpg) geprüft. TypeScript, Build und kurzer Chrome-Test einschließlich Aus- und Einschalten und Neuladen erfolgreich. Keine Browser- oder Shaderfehler. Vite weist weiter auf die Bundlegröße hin. Längere Kamerafahrten, weitere Karten und FPS auf dem alten Laptop bleiben offen. Kein Commit.

## Bereinigung nach H6

- Die drei Schalter und ihre Renderlogik sind entfernt. Inselkante und äußere Wasserfälle verwenden das Material vor H6. Die Beleuchtung verwendet die Lichtrichtungen und Schlagschatten von vor H5. **Lichtbalance** bleibt als eigener Schalter für die Abendfarben und das kräftigere Grün beim samtigen Boden verfügbar. Normale Wolken- und Kontaktschatten bleiben Teil der Szene.
- **Automatische Vegetation** bleibt als Vergleich und für eine spätere Überarbeitung der Pflanzenformen schaltbar. Aus blendet die automatisch erzeugten Bäume, Büsche und Gräser aus. Gesetzte Pflanzen bleiben sichtbar.
- Geändert wurden das HUD, die Szenen- und Stimmungssteuerung, der Inselrand, die Vegetationsmaterialien und die Shader für Wolkenschatten und Wasser. `MysticShadows.ts` entfernt. Der bestehende Einstellungen-Loader überspringt die drei alten Schlüssel und speichert sie beim nächsten Einstellungswechsel nicht mehr.
- TypeScript, Build und kurzer Chrome-Test mit aktiviert gespeicherten alten Optionen erfolgreich. Die drei Schalter fehlen im HUD. Frühere Lichtrichtung und aktive Schattenkarte bei Gold und Nacht geprüft. Automatische Vegetation aus- und eingeschaltet sowie nach Neuladen kontrolliert. Keine Browser- oder Shaderfehler. Vite meldet weiter die Bundlegröße. Keine FPS-Messung, kein Commit.

## Menüanpassung und Prismenlicht-Test

- In `src/components/HudOverlay.vue` stehen „Samtiger Boden“, „Sanfte Vegetation“, „Automatische Vegetation“ und „Ufergräser“ unter **Atmosphäre → Boden & Vegetation**. Der Bereich startet zugeklappt und merkt sich die Anzeige getrennt von den Effektwerten.
- In `src/engine/SceneManager.ts` setzt der bestehende Schalter „Prismenlicht“ die Stärke testweise auf 1,75. Aus setzt sie weiter auf 0, vorhandene Aktivierungen bleiben gültig. [Bisherige Stärke](prismenlicht-bisher.jpg) und [stärkere Variante](prismenlicht-staerker.jpg) bei gleicher Kamera, Zeit und Einstellung im Flusstal zur Goldenen Stunde. Je 227 Draw-Calls, davon 89 für die Spiegelungen.
- TypeScript, Build und kurzer Chrome-Test erfolgreich. Gruppen, Schalter und gespeicherte Werte nach Neuladen geprüft. Vite meldet weiter die Bundlegröße. Die gewünschte Prismenlicht-Stärke kann in H7 gemeinsam mit den übrigen Effekten beurteilt werden.

## Bildwellen und Vergleich vor H7

- **Atmosphäre → Licht & Effekte → Bildwellen** ist standardmäßig aus und wird unter `dreamcore_graphics_v1.options.dreamWaves` gespeichert. Die Umbenennung in „Bodennebel“ verwendet den bisherigen Speicherschlüssel.
- `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts` und `src/engine/shaders/dreamGradeShader.ts` geändert. Zwei langsame Wellen mit Perioden von ca. 12 und 15 Sekunden verschieben die Bildabtastung im bestehenden Farbkorrekturpass. Die Bewegung klingt am Bildschirmrand aus.
- Im zweiten Test wurde der Ausschlag in `SceneManager.ts` verdreifacht. Die [damalige Variante](bildwellen-dreifach.jpg) entspricht jetzt 40 % Traumdrift.
- **Traumdrift** steuert den Ausschlag linear von 0 bis 7,5 CSS-Pixel. Bei aktivierten Bildwellen ergeben 40 % die gewohnten 3 Pixel. Bei maximaler Drift sinkt der Wert im Nahbereich auf 1,5 Pixel. Beim Bauen und Verschieben gilt die gleiche Stärke wie in der freien Ansicht. `SceneManager.ts` berücksichtigt die Bildverschiebung aus `dreamGradeShader.ts` beim Auswählen und bei der Vorschau. Hinweis in `HudOverlay.vue` aktualisiert. TypeScript, Build und kurzer Chrome-Test mit 0, 40, 90 und 100 %, Terrassenwerkzeug, Zoom und Neuladen erfolgreich. Bei ruhendem Zeiger folgte die Vorschau der Feldkante. Beim Gedrückthalten und Loslassen wurde genau ein Feld bearbeitet, Rückgängig stellte die ursprünglichen Höhen wieder her. Bei 90 % in der Übersicht mit und ohne Bildwellen je 227 Draw-Calls einschließlich 89 für Spiegelungen.
- TypeScript, Build und kurzer Chrome-Test im frischen Flusstal erfolgreich. Vite meldet weiter die Bundlegröße. Geprüft wurden Nebel- und Bildwellenschalter, Speichern und Neuladen, mehrere Zeitpunkte bei fester Kamera, Zoom 1,06 und 3,55 sowie das Terrassenwerkzeug. Je 227 Draw-Calls in der Übersicht, davon 89 für Spiegelungen. [Aus](bildwellen-gold-aus.jpg) und [An](bildwellen-an.jpg) zeigen denselben Zeitpunkt. Die Bewegung lässt sich in der laufenden Vorschau beurteilen.
- Vergleich bei aktivem Traum-Bloom und 1,75-fachem Prismenlicht, Bildwellen und Bodennebel aus. Tagesglühen hellt besonders den unteren Inselrand am Tag auf. Die Lichtstrahlen sind zur Goldenen Stunde als Schleier über der Wiese sichtbar. Nach H7 wurden die Lichtstrahlen entfernt. Tagesglühen bleibt einzeln schaltbar.

| Stimmung | Beide aus | Nur Lichtstrahlen | Nur Tagesglühen |
| --- | --- | --- | --- |
| Heller Traumtag | [Basis](bildwellen-tag-aus.jpg) | [Strahlen](bildwellen-tag-strahlen.jpg) | [Glühen](bildwellen-tag-gluehen.jpg) |
| Goldene Stunde | [Basis](bildwellen-gold-aus.jpg) | [Strahlen](bildwellen-gold-strahlen.jpg) | [Glühen](bildwellen-gold-gluehen.jpg) |

## H7 · Blickführung und Effekte vor der Bereinigung

- **Atmosphäre → Licht & Effekte → Ruhige Lichter** ist standardmäßig an. Der gemeinsame Schalter speichert `dreamcore_graphics_v1.options.quietLights`. In der Übersicht bis Zoom 1,35 sinken der Radius der frei treibenden Kugeln um 32 %, ihre Farbintensität um 34 % und die Intensität der leuchtenden Bogenöffnungen um 48 %. Zwischen Zoom 1,35 und 2,85 kehren sie stufenlos zur ursprünglichen Darstellung zurück. Von Hand gesetzte Kugeln behalten ihre Leuchtkraft.
- Geändert wurden `src/components/HudOverlay.vue`, `src/engine/SceneManager.ts`, `src/engine/AtmosphereParticles.ts` und `src/engine/builders/buildingBuilders.ts`. Die vorhandenen Instanzen und das gemeinsame Portalmaterial verwenden die Zoomstufe der Kamera.
- Vergleich im frischen Flusstal bei 1440 × 810. Kamera, Tageszeit, Wolkenzeit und Traumdrift wie beim Ausgangsbild vor H1. Bildwellen aus, Prismenlicht mit dem aktuellen Faktor 1,75. Der persönliche, dichter bebaute Spielstand steht im Testprofil nicht zur Verfügung. [Vor H1](H1-vorher.jpg), [nach H7 mit sanfter und automatischer Vegetation](H7-gesamt.jpg) und [mit ausgeschalteter Vegetation und Ufergräsern](H7-an.jpg). Bei den einzelnen H7-Vergleichen sind alle drei Vegetationsoptionen aus.
- Die kleineren Kugeln lenken am oberen Rand weniger vom Ort ab. Die Portale wirken wärmer und die Gebäudereihen neben der Brücke treten deutlicher hervor. Im Einzelvergleich halfen die hellen Wellenkämme, dem Fluss zu folgen. Das Ausblenden der Partikel hatte in der Übersicht kaum Wirkung. Deshalb wurden beide beibehalten. [Gold vorher](H7-aus.jpg) und [nachher](H7-an.jpg), [Nacht vorher](H7-nacht-aus.jpg) und [nachher](H7-nacht-an.jpg), [Nahansicht](H7-nah-an.jpg).
- **Empfehlung zur Goldenen Stunde** wie in der [Übersicht](H7-aus.jpg) mit Lichtbalance, Farbdrift und Prismenlicht. Der [Bodennebel](H7-nebel.jpg) verdeckt Teile des Flussbogens. [Traumfarben](H7-traumfarben.jpg) verstärken das Rosa der Schatten. [Ohne Farbdrift](H7-ohne-drift.jpg) erscheinen die Häuser einheitlicher. [Ohne Prismenlicht](H7-ohne-prisma.jpg) wirken die Kanten ruhiger. [Traumfarben ohne Prismenlicht](H7-kombi.jpg) sind eine wärmere Variante. Die Empfehlung ist eine Sichtprüfung, persönliche Einstellungen werden separat gespeichert.
- TypeScript, Build und kurzer Chrome-Test auf Port 5173 erfolgreich. Vite meldet erneut die Bundlegröße. Das Ein- und Ausschalten, Neuladen mit „Aus“ und die volle Stärke beider Lichtarten im Nahbereich wurden geprüft. Je 227 Draw-Calls in der Übersicht und nachts, davon 89 für Spiegelungen. Im Nahbereich je 96 einschließlich 22 für Spiegelungen. Mit automatischer Vegetation und Ufergräsern 245 einschließlich 94 für Spiegelungen. Langzeitmessung, weitere Karten und Laptop-FPS folgen in 5 und 6. Für 4D die Portale in ursprünglicher Helligkeit auch nachts mit aktivem Bloom prüfen.

## Bereinigung nach H7

- Auf Wunsch wurden Ruhige Lichter und Lichtstrahlen einschließlich der Schalter, Vorgaben und Berechnungen entfernt. Die frei schwebenden Kugeln behalten wieder bei jedem Zoom ihre ursprüngliche Größe und Leuchtkraft. Die Portalöffnungen leuchten wieder mit voller Intensität. Die Projektion der Lichtstrahlen, ihre Stimmungswerte und ihr Shadercode entfallen. Traum-Bloom und Tagesglühen bleiben erhalten.
- Die H7-Bilder dokumentieren den damaligen Test. Die heutige Lichtwirkung entspricht [Gold ohne beide Effekte](H7-aus.jpg) und [Nacht ohne beide Effekte](H7-nacht-aus.jpg).
- TypeScript, Build, Syntaxprüfung des Referenzskripts und kurzer Chrome-Test erfolgreich. Vite weist weiterhin auf die Bundlegröße hin. Alte Werte für `quietLights` und `lightRays` werden ignoriert und beim nächsten Speichern der Grafikoptionen ausgelassen. Im Test mit beiden alten Werten auf „An“ fehlten die beiden Schalter wie vorgesehen. Bildwellen, Traumdrift, Terrassenwerkzeug, Rückgängig und Neuladen geprüft.

## Glasbahnhof im Surreal-Test

- Neue Variante unter **Darstellung → Gebäude-Redesign → Surreal-Test**. Einen Bahnhof mit einer eingeschossigen Glashalle auf gleicher Bodenhöhe direkt daneben kombinieren. Die schwebende Uhr lässt sich wie der bisherige Turm per Klick ein- und ausblenden. Bei der Uhr über dem Eingang und beim Originalturm wurden die Zeiger ebenfalls entfernt. Die Bahnsteiguhr war bereits zeigerlos.
- In `stationArchitecture.ts` teilen sich Bahnhof und Glashalle das höhere Gewölbe und den Glas-Shader. Roségold nutzt den Materialschimmer. `railBuilders.ts` und `glassHallBuilder.ts` setzen die Variante zusammen. `AdjacencyResolver.ts` verlängert im Surreal-Test das Gewölbe zur zweiten gegenüberliegenden Halle. Hinweise in `SceneManager.ts` und `buildingRegistry.ts` angepasst. Keine Änderung an Strecken, Fahrplänen, Laufwegen oder Speicherdaten.
- TypeScript, Build und kurzer Chrome-Test erfolgreich. Kontrolliert wurden eine Strecke mit zwei Halten, Umschalten zwischen beiden Designs bei unveränderten Gebäudedaten, Ein- und Ausblenden der Uhr und die Gewölberichtung für einen gedrehten Bahnhof mit zwei Hallen. [Original](glasbahnhof-original.jpg), [Surreal-Test](glasbahnhof-surreal.jpg) und [Nacht](glasbahnhof-nacht.jpg) bei gleicher Kamera im Testprofil, 960 × 680, für die Details auf Zoom 14 vergrößert. In diesen Ansichten jeweils 91 Draw-Calls, davon 22 für Spiegelungen. Vite meldet weiter die Bundlegröße. Keine Langzeitmessung.
- Die beiden Veröffentlichungen wurden ausdrücklich angefordert. Für weitere Schritte wieder nach der Übergabe pausieren.

## Stand nach 4D

- **Atmosphäre → Licht & Effekte → Filmisches Leuchten** ist standardmäßig an. Die Auswahl wird in `dreamcore_graphics_v1.options.filmGlow` gespeichert. Nach dem ersten Vergleich wurde der Lichtsaum verbreitert und leicht horizontal gestreckt. Die stärkere Fassung wurde ausdrücklich bestätigt. Traum-Bloom bleibt separat schaltbar. Den alten Wert `dayGlow` ignoriert die Webversion und lässt ihn beim nächsten Speichern der Grafikoptionen weg. `referenz.cjs` schaltet für die Vergleichsbilder das filmische Leuchten aus.
- `HudOverlay.vue`, `SceneManager.ts`, `filmGlow.ts`, `buildingBuilders.ts`, `architectureGlass.ts`, `terrainBuilder.ts`, `dreamBloomPass.ts` und `dreamGradeShader.ts` steuern den Effekt. Fenster, Laternen, Leuchtkugeln und Portale markieren ihre Lichtstärke im Alphakanal des Hauptbilds. Der bestehende Bloom-Pass verteilt das Licht über drei Auflösungen. Helle Spitzen werden vor dem Tonemapping abgeschwächt. Die Wasserfallstreifen nehmen nachts kühlere Farben an. Beim Ausschalten kehrt der bisherige Bloom mit fünf Auflösungen zurück, bei beiden Schaltern aus entfällt der Pass.
- Kurzer Chrome-Test im frischen Flusstal, 1280 × 768, feste Zeit und Kamera pro Bildpaar, aktualisierte Schatten und Spiegelungen. Mit Traum-Bloom in der Übersicht bei Morgen, Tag und [Nacht aus](4D-nacht-aus.jpg) / [an](4D-nacht-an.jpg) jeweils 244 → 240 Draw-Calls, davon 93 für die Spiegelung. In der Dämmerung nahe der Brücke 154 → 150, davon 50. Ohne Traum-Bloom bei [Gold aus](4D-gold-aus.jpg) / [an](4D-gold-an.jpg) 231 → 240, nachts in der Nahansicht 141 → 150. Die zusätzlichen neun Aufrufe bei zuvor ausgeschaltetem Bloom stammen aus dem gemeinsam genutzten Pass. Keine Langzeitmessung oder FPS-Aussage.
- **Glasbahnhof im Surreal-Test** auswählen und erneut anklicken. Die Reihenfolge ist [bisherige Uhr](4D-station-normal.jpg) → [höhere Uhr](4D-station-hoch.jpg) → freies Dach → bisherige Uhr. Die ursprüngliche Höhe bleibt Standard. Im Original bleibt der Turm ein- und ausblendbar. Die Variante wird pro Bahnhof in `raisedStationClock` gespeichert. Betroffen sind `worldState.ts`, `AdjacencyResolver.ts`, `railBuilders.ts`, `stationArchitecture.ts`, `buildingRegistry.ts` und `SceneManager.ts`.
- `npx tsc --noEmit`, `npm run build` und Syntaxprüfung des Referenzskripts erfolgreich. Vite weist weiter auf die Bundlegröße hin. Keine Browser- oder Shaderfehler. Geprüft wurden beide Lichtschalter in Kombination, der frühere gespeicherte Wert für Tagesglühen, die drei Uhrzustände, Rückgängig und Wiederholen, das Einlesen des Exports und die Speicherung nach Neuladen. Parallel liefen separate Änderungen am Bergtal in `terrainBuilder.ts` und `worldPresets.ts`. Diese beim Commit berücksichtigen.

## Stand nach Schritt 5 und Mondhaus

- In `HudOverlay.vue` und `style.css` sind die vorhandenen Optionen jetzt in fünf aufklappbare Gruppen gegliedert. Unter **Licht & Glanz** bleiben Traum-Bloom und Filmisches Leuchten getrennt. **Wasser & Nebel** enthält die Wasserspiegelungen. Es folgen **Farben & Kamera**, **Boden & Vegetation** und **Grafik & Anzeige**. Werte und Lichtwirkung bleiben erhalten.
- Unter **Wohnen & Wege → Wohnmodul** zwischen Pastellhaus und Mondhaus wählen. Die Drehung legt die bevorzugte Fensterseite fest. Bei einer gemeinsamen Wand weicht die Öffnung auf eine freie Seite aus. Das Pastellhaus bleibt die Vorgabe. Die Wahl ist beim Aufstocken pro Geschoss möglich. `buildingRegistry.ts`, `houseModuleBuilder.ts`, `moonHouse.ts`, `AdjacencyResolver.ts` und `worldState.ts` nutzen dafür `design` im Erdgeschoss und optional `upperDesigns` darüber.
- Kurzer Chrome-Test mit leerem Profil und 1200 × 740 Pixeln. Menü, Bauformvorschau, Platzierung, [gedreht bei Tag](5-mondhaus-tag.jpg) ohne Materialschimmer sowie Gold und [Dämmerung](5-mondhaus-daemmerung.jpg) mit Schimmer geprüft. Für die Detailbilder wurde der Zoom im Testprofil erhöht. Vier Geschosse mit Mondhaus, Pastellhaus, Glas und Mondhaus, Rückgängig, Wiederholen und Einlesen des Exports geprüft. Keine Browser- oder Shaderfehler. Dichte Häuserzeilen und alle Nachbarschaftskombinationen bleiben offen.
- `npx tsc --noEmit` und `npm run build` erfolgreich. Vite weist weiter auf die Bundlegröße hin. Keine FPS-Messung.

## Nachtrag zum Mondhaus · Zwölf Farben

- [Bei Tag](5-farben-tag.jpg) und [in der Dämmerung](5-farben-abend.jpg) sind dieselben zwölf Fassaden mit abgestimmtem Dach und Tür zu sehen. Die Farbe eines Mondhauses folgt dem gespeicherten Gebäudewert `seed`. Dadurch können früher gesetzte Mondhäuser jetzt anders aussehen. Wähle das Mondhaus mit dem Auswahlwerkzeug aus. Jeder weitere Klick wechselt die Palette, nach zwölf Farben erscheint die erste wieder. Ein gemischtes Haus mit Laden behält seine bisherige Ladenbedienung.
- `moonHouse.ts`, `houseModuleBuilder.ts` und `SceneManager.ts` nutzen die vorhandenen Materialien und den Farbwechsel. Die Lichtperle, das opale Oberlicht, die roségoldenen Kanten und das filmische Leuchten bleiben erhalten. Die Stilreferenz steht im [Gebäudeleitfaden](../Gebaeude-Leitfaden.md) und in [Gebaeude.md](Gebaeude.md).
- TypeScript und Build erfolgreich, Vite meldet weiter die Bundlegröße. Kurzer Bildvergleich mit zwölf Testhäusern in Chrome. Separater Test der zwölf Paletten, des vollständigen Durchlaufs, Rückgängig, Wiederholen und Export mit erneutem Einlesen erfolgreich. Kein automatischer Commit.
