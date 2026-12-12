# The Fold · Übergabe

**Pause nach 3A. Nächster offener Teilschritt ist 3B – Indirektes Licht.** Kein Teilschritt in Arbeit. Kein automatischer Commit oder Push. Der Nutzer möchte für die einzelnen Schritte nur kurze, gezielte Browserprüfungen, um Guthaben zu sparen. Umfangreiche Schlusskontrolle in Schritt 6.

## Prompt zum Fortsetzen in einem neuen Chat oder Account

> Lies zuerst `docs/the-fold/WEITER.md` und `docs/the-fold/Auftrag.md`. Prüfe den lokalen Stand und erhalte alle vorhandenen Änderungen. Setze ausschließlich den dort als Nächstes markierten Teilschritt um. Ist ein Schritt bereits angefangen, führe nur diesen zu Ende. Integriere für jeden neuen Effekt einen eigenen gespeicherten Schalter, teste die Änderung und aktualisiere `WEITER.md`. Halte danach an, damit ich selbst committen kann. Kein automatischer Commit, kein Push, kein neuer Worktree. Erst nach meinem ausdrücklichen „Weiter“ mit dem nächsten Schritt beginnen.

Der Prompt gibt genau einen Schritt frei. Die spätere Nutzeranweisung zur Pause ersetzt den automatischen Durchlauf in Abschnitt 15 des [Auftrags](Auftrag.md). Im selben Chat genügt „Weiter“. Ein Wechsel des Accounts erfordert keinen Wechsel des Git-Branches.

## Projekt öffnen

- Auf diesem Rechner im neuen Account den Ordner `C:\Coding\dreamcore` öffnen und den Prompt einfügen. Die gespeicherten Dateien enthalten den Übergabestand. Kein vorheriger Chat erforderlich.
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
| 3A | Fertig | Wanderlicht nach Abschnitt 6. [Aus](3A-aus.jpg), [An](3A-an.jpg) und [späterer Stand der Wolken](3A-spaeter.jpg). |
| 3B | Als Nächstes | Indirektes Licht nach Abschnitt 7. Lokale Farbübertragung nach Bauen, Versetzen und Entfernen prüfen. Eigener Schalter „Indirektes Licht“. |
| 3C | Offen | Erweiterter Bodennebel nach Abschnitt 8. Terrassen, Täler und Wasser unter Brücken prüfen, Beckenmitte klar halten. |
| 3D | Offen | Atmosphärische Tiefe nach Abschnitt 8 separat schaltbar. Lesbarkeit beim Bauen und Zoomen prüfen. |
| 4A | Offen | Materialschimmer nach Abschnitt 10. Gemeinsame Glas-, Keramik- und Metallmaterialien, Batching erhalten. |
| 4B | Offen | Mystische Schatten nach Abschnitt 9. Seltene, ruhige Ereignisse ohne weitere Schattenkamera. |
| 4C | Offen | Zwischenzeit nach Abschnitt 11 mit manueller Vorschau und sanfter Rückkehr zur Nacht. |
| 4D | Offen | Filmisches Leuchten nach Abschnitt 12. Fenster und Laternen betonen, helle Dächer schützen. |
| 5 | Offen | Grafikmenü zusammenführen, bequemer Vorher-Nachher-Vergleich, Qualitätsstufen und Gesamtleistung nach Abschnitten 13–14. |
| 6 | Offen | Gemeinsame künstlerische Abstimmung, vollständige Tests und Abschlussbericht nach Abschnitten 16–17. |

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
