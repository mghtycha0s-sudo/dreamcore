# Auftrag für Claude Opus · Bäume zum Platzieren in Dreamcore Haven

Arbeite im aktuellen lokalen Checkout von `mghtycha0s-sudo/dreamcore`. Übernimm die Umsetzung direkt im Projekt. Prüfe zuerst `git status` und bewahre die laufenden Arbeiten anderer Beteiligter. Die neuen Pflanzenmodelle und der Traumrasen können noch uncommittet sein. Kein Branchwechsel, Reset, Commit oder Push.

## Das Ziel

Ich möchte selbst entscheiden, wo in Haven ein Baum steht. Eine leere, samtige Wiese mit einem einzelnen rosa Blütenbaum neben dem Laternenpavillon soll genauso möglich sein wie eine sorgfältig gesetzte Zypressenallee oder eine Trauerweide am Fluss. Wenn ich eine Fläche freiräume, bleibt sie frei.

Sieh dir vor dem Umbau die aktuelle Szene und, falls beigefügt, die drei Bilder im Ordner `Referenzen/` an. `01-Traumrasen.jpg` zeigt die gewünschte Ruhe der Wiesen, `02-Pavillon.png` die Größenverhältnisse eines einzelnen Blütenbaums neben dem Pavillon und `03-Ufer.png` das niedrige Schilf, das erhalten bleiben soll. Lies `docs/Lore.md` und `docs/Gebaeude-Leitfaden.md`. Achte auf die sanften Formen, die Pastellfarben und die Bedeutung der freien Flächen.

## 1. Automatische Landvegetation vollständig entfernen

- Entferne **Automatische Vegetation** (`autoVegetation`) und **Traumvegetation** (`dreamVegetation`) als Grafikoptionen und als automatische Systeme für die Bepflanzung an Land. Entferne die überflüssige Generierung, Verteilung und die dafür reservierten Instanzpuffer. Bloßes Ausblenden genügt nicht.
- Auf freien Wiesen, am Kartenrand, neben Gebäuden und am Wasser entstehen keine zufälligen Bäume, Weiden, Zypressen, Büsche, Blütenpolster oder separaten Lichtblüten mehr. Berücksichtige neue und geladene Karten, Änderungen am Gelände und den Abriss eines Gebäudes. Alte automatische Pflanzen werden auch nicht ungefragt in belegte Baufelder umgewandelt.
- Entferne **Sanfte Vegetation** (`softVegetation`) als Menüpunkt. Behalte das bisherige weiche Erscheinungsbild dauerhaft für die betroffenen Modelle, einschließlich Hainen, Gärten, Vorschaubildern und Platzierungsvorschau. Entferne überflüssige Umschaltlogik. Alte gespeicherte Werte der drei entfallenen Optionen dürfen die Darstellung nicht mehr beeinflussen.
- Erhalte alle bereits als Bauobjekte gesetzten Bäume und Haine sowie bewusst im Startviertel platzierte Objekte. Pflanzen, die Bestandteil eines Modells sind, bleiben erhalten, etwa die Zypresse auf dem Schwebefels oder Dachgärten. Felsen und Gelände bleiben unverändert. Verändere keine Gebäudeentwürfe.

## 2. Bäume einzeln unter „Natur“ anbieten

Verwende die vorhandenen Modelle und Materialien weiter. Jede Baumart bekommt eine eigene verständliche Karte mit echter 3D-Vorschau, deutschem Namen und kurzem Hinweis zum Variantenwechsel.

| Eintrag unter „Natur“ | Gewünschtes Verhalten |
|---|---|
| Blütenbaum | Den vorhandenen `blossom_tree` samt bisherigen Varianten erhalten. Die gestaffelten Blütenkronen aus der Traumvegetation als zusätzliche Bauform integrieren. Bestehende Bäume behalten Aussehen und Farbe. |
| Zypresse | Ein einzelner schlanker Baum. Varianten mit unterschiedlichen Proportionen und Grün-, Salbei- oder Fliedertönen, einschließlich der bisherigen Traumzypresse. |
| Pinie | Ein einzelner Baum mit weicher, breiterer Krone. Die bisherigen Pinienformen aus der automatischen Vegetation nutzen. |
| Trauerweide | Die bisherige Weide mit herabhängenden Zweigen. Auf freiem Land platzierbar, auch direkt am Ufer. Keine Pflicht, neben Wasser zu bauen. |
| Zypressenhain | Den vorhandenen `dream_grove` als bewusst platzierbare Gruppe inklusive bisheriger Pinselbedienung erhalten. |

Die drei neuen Einzelbäume belegen jeweils **1 × 1 Landfeld**. Die Stämme sollen genau auf der jeweiligen Terrasse stehen. Achte auf die Silhouette aus der normalen Spielkamera und auf natürliche Größen neben dem Mondhaus. Baumkronen dürfen Nachbarwege leicht überschatten. Gebäude und Fahrgeschäfte müssen bedienbar bleiben.

**Baumart im Menü wählen, Variante per Klick wechseln.** Ein normaler Klick mit dem Auswahlwerkzeug auf den platzierten Baum schaltet zur nächsten Variante derselben Art. Eine Weide bleibt eine Weide. Nach der letzten Variante folgt wieder die erste. Nutze das vorhandene Verhalten mit `supportsVariantCycle: true`, `maxLevel: 1` und `WorldState.cycleVariant()`. Für neue Baumarten wünsche ich mir jeweils mindestens drei klar unterscheidbare, stilistisch zusammengehörige Varianten. Verwende eine feste Reihenfolge anhand des gespeicherten Seeds. Behalte beim Wechsel Standort, Ausrichtung, Objekt-ID und Nachbarn bei. Bereits gespeicherte Varianten des bisherigen Blütenbaums dürfen sich durch zusätzliche Modelle nicht verschieben.

Verschieben, Drehen, Abreißen, Rückgängig, Wiederholen, Speichern und Kartenexport funktionieren wie bei anderen Bauobjekten. Vermeide doppelte Menüeinträge für dieselbe Art. Büsche oder weitere neue Kategorien sind kein Teil dieses Schritts.

## 3. Traumrasen und Ufer ausdrücklich bewahren

Unter „Boden & Vegetation“ bleiben **Traumrasen**, **Wiesenblüten**, **Ufergräser** und **Samtiger Boden** mit ihren bisherigen Aufgaben erhalten. Der Traumrasen behält seine Grasstruktur und Windreaktion. „Samtiger Boden“ steuert weiterhin die frühere Darstellung bei ausgeschaltetem Traumrasen.

Löse die gelungene niedrige Ufervegetation aus dem bisherigen Traumvegetationssystem heraus. **Ufergräser an** zeigt weiterhin die lockere Mischung aus normalen Gräsern, silberblauen Halmen und hellen Schilfspitzen, die bisher bei eingeschalteter Traumvegetation sichtbar war. Die Lücken zwischen den Gruppen und der leuchtende Wassersaum bleiben erhalten. **Ufergräser aus** blendet diese gesamte niedrige Uferbepflanzung aus. Ein selbst gesetzter Baum am Ufer bleibt in beiden Fällen sichtbar. Keine doppelten Grasbüschel oder Pflanzen auf Brücken, Wegen und im offenen Wasser.

## Hinweise zur Umsetzung

- Lies vor der Änderung die bestehende Wasser-, Licht- und Shaderarchitektur in `src/engine/shaders/`, `src/engine/builders/terrainBuilder.ts` und `src/engine/SceneManager.ts`. Die frühere Gemini-Aufgabe zur automatischen Traumvegetation ist durch diesen Auftrag überholt.
- Prüfe in `src/engine/InstancedPropManager.ts` sowohl die Platzierung am Inselrand und auf freien Feldern als auch die Dekoration neben Häusern. In `src/state/worldState.ts` erzeugt `computeAutoFlora()` bislang Pinien und Schilf. Beende die Erzeugung automatischer Pinien. Alte Spielstände mit `autoFlora` müssen weiterhin laden. Unterscheide diese Daten von echten Objekten in `buildings`.
- In `src/engine/builders/dreamVegetationBuilder.ts` stecken wiederverwendbare Baumgeometrien, Materialien und die Auswahl der Ufergruppen. Trenne diese Teile sauber von der automatischen Landverteilung. Beachte auch `natureBuilder.ts`, `meadowPlants.ts` und `liminalBuilders.ts`. Der bisherige Windshader verwendet teilweise `USE_INSTANCING`. Prüfe, dass gesetzte Bäume in ihrer tatsächlichen Renderform korrekt positioniert, eingefärbt und sanft animiert werden.
- Beziehe `src/engine/buildingRegistry.ts`, `src/engine/redesigns.ts`, `src/engine/designThumbnails.ts`, `src/components/HudOverlay.vue` und `src/App.vue` ein. Entferne veraltete Grafikschlüssel, Hilfetexte und Cache-Abhängigkeiten. Die Baumvorschau und das gebaute Modell müssen dieselbe Gestaltung verwenden.
- Nutze bestehende Materialien und das vorhandene Batching, damit auch eine längere Baumallee flüssig bleibt. Keine eigenen Echtzeitlichter oder Animationsschleifen pro Baum und keine Three.js-Objekte in reaktiven Vue-Refs. Ziel bleiben 60 FPS.

## Abnahme und Pause

Prüfe `npx tsc --noEmit` und `npm run build`. Teste kurz in einem separaten Browserprofil. Lass meine gespeicherte Karte unberührt.

1. Öffne eine vorhandene Karte mit alten Vegetationseinstellungen. Prüfe, dass die drei Menüpunkte weg sind, das Land frei bleibt und die bisherigen Bauobjekte erhalten sind.
2. Platziere die neuen Baumarten über „Natur“. Wechsle per normalem Klick durch die Varianten. Prüfe beispielhaft Verschieben, Rückgängig, Speichern und Neuladen.
3. Schalte Ufergräser und Wiesenblüten einzeln aus und ein. Eine selbst gesetzte Weide am Fluss muss dabei erhalten bleiben. Nach dem Abriss bleibt ihr Platz frei von automatisch nachwachsenden Bäumen.

Zeige mir ein Bild vom Naturmenü und eines vom Pavillon am Fluss mit einzeln platzierten Bäumen. Nenne die geänderten Dateien und offene Punkte. Danach bitte pausieren.
