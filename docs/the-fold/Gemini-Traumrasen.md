# Dreamcore Haven · Traumrasen und stille Ufer

Überarbeite als Technical Artist den Boden und die Sichtbarkeit der Vegetation in meinem bestehenden Three.js-Projekt `mghtycha0s-sudo/dreamcore`. Setze die Änderung direkt im aktuellen lokalen Arbeitsstand um. Prüfe zuerst `git status`. Die neue Traumvegetation und der Opallicht-Pavillon können noch uncommittet sein. Bewahre alle parallelen Arbeiten. Kein Branchwechsel, kein Reset, kein Commit oder Push.

## Das Bild, das ich erreichen möchte

Ein einzelner rosa Blütenbaum neben dem offenen Laternenpavillon. Davor eine große, samtige Wiese, über die ein leiser Wind streicht. Am Fluss fangen ein paar helle Schilfspitzen das letzte Licht auf. Niemand in Haven mäht den Rasen. Trotzdem sieht er seit einer Ewigkeit aus wie an einem perfekten Sommernachmittag.

Die freie Fläche ist ein wichtiger Teil der Komposition. Die Architektur, ihre langen Schatten und die leuchtenden Ufer sollen den Blick führen. Bewahre das ruhige, leicht unwirkliche Miniaturgefühl. Lass den Pavillon, die Gebäude, die Fahrgeschäfte, das Wasser und das filmische Leuchten unverändert.

### Referenzbilder, falls beigefügt

- **01-Insel.png** zeigt den Ausgangspunkt. Besonders links unten und rechts vom Fluss zerlegen viele kleine Baum- und Buschgruppen die Wiesen in einzelne Flecken. In der gewünschten Ansicht bleiben diese Flächen weitgehend offen.
- **02-Pavillon.png** ist die Stilreferenz. Die warme Lichtkugel, das rosige Dach und der einzelne Blütenbaum sollen aus der Wiese herauswirken. Der Baum ist ein Beispiel für bewusste Platzierung. Bitte keinen Baum automatisch an jeden Pavillon setzen.
- **03-Fluss.png** und **04-Ufer-Detail.png** zeigen, was bleiben soll. Die hellen, schmalen Schilfspitzen am gegenüberliegenden Ufer oberhalb des Riesenrads passen gut. Die freien Abschnitte dazwischen sind genauso wichtig. Erhalte diesen Charakter auch bei ausgeschalteten Bäumen und Büschen.

## Künstlerische Umsetzung

1. **Aus der normalen Spielperspektive** wirkt der Rasen weich, kurz und gepflegt. Große, kaum voneinander abgesetzte Nuancen von Salbei, gedämpftem Mint und warmem Gelbgrün folgen dem Gelände. Zum Wasser hin wird das Grün etwas kühler. Vermeide Fleckenmuster, sichtbare Kachelgrenzen, Mähstreifen und körniges Rauschen.
2. **Beim Heranzoomen** wird eine sehr feine, gerichtete Grasstruktur sichtbar. Im flachen Licht bekommt die Oberfläche einen seidigen Schimmer. Ein sanfter Wind verändert örtlich die Richtung dieses Schimmers. Die Wiese bleibt fest im Boden verankert. Vermeide eine diagonal driftende Textur, gleichmäßige Sinuswellen und den Eindruck einer zweiten Wasseroberfläche. Bei Windstille ruht die Wiese.
3. **Wiesenblüten** erscheinen nur vereinzelt in kleinen, unregelmäßigen Gruppen in Cremeweiß, blassem Rosa und Buttergelb. Halte den Großteil der Fläche frei. In der Übersicht verschwinden die Details weich. Auch nachts bleibt der Boden ruhig.
4. **Am Ufer** bleiben die vorhandenen niedrigen Gräser, silberblauen Halme und hellen Schilfspitzen erhalten. Lass den leuchtenden Wassersaum gut sichtbar. Keine durchgehende Schilfhecke und keine zusätzlichen Pflanzen entlang jedes Ufersegments. Vermeide doppelte Büschel aus der alten und der neuen Vegetation.

## Bedienung unter „Boden & Vegetation“

Ich möchte die folgenden Kombinationen direkt und unabhängig vergleichen können. Nutze bestehende Schalter und gespeicherte Einstellungen so weit wie möglich.

| Option | Gewünschtes Verhalten |
|---|---|
| Traumrasen | Schaltet die neue Grasstruktur und Windreaktion an und aus. Aus stellt den bisherigen Boden einschließlich der gewählten Einstellung für „Samtiger Boden“ wieder her. |
| Wiesenblüten | Steuert die kleinen Bodenblüten separat, auch in den bisherigen Bodenvarianten. Aus entfernt die Blütenpunkte und erhält die Grasstruktur. |
| Automatische Vegetation | Steuert automatisch platzierte Bäume, Weiden, Zypressen, Büsche, Blütenpolster und sonstige größere Landpflanzen. Bei Aus bleiben der Rasen, die Wiesenblüten und die Ufergräser gemäß ihren eigenen Schaltern sichtbar. |
| Ufergräser | Steuert die niedrige Ufervegetation unabhängig von „Automatische Vegetation“. In der Traumvariante gehören Silbergras und Schilfblüten dazu. |

Erhalte „Sanfte Vegetation“ und „Traumvegetation“ als vorhandene Gestaltungsvarianten. Die bisherige reich bepflanzte Ansicht soll weiterhin erreichbar sein. Aktualisiere die Hilfetexte passend. Die Schalter wirken sofort und werden über die bestehenden Grafikoptionen gespeichert. Vorhandene explizit gespeicherte Werte bleiben erhalten. Manuell gesetzte Bäume, Gärten und Dekorationen bleiben sichtbar. Keine Kartendaten ändern oder löschen.

**Zielansicht für die Abnahme:** Traumrasen an, Wiesenblüten an, Automatische Vegetation aus, Ufergräser an, Traumvegetation an. Stelle diese Kombination im Testprofil ausdrücklich ein. Nenne mir am Ende die Schalter für meine bereits gespeicherte Karte.

## Technische Anknüpfungspunkte

- Lies vor der Änderung die Wasser-, Licht- und Shaderarchitektur in `src/engine/shaders/`, `src/engine/builders/terrainBuilder.ts` und `src/engine/SceneManager.ts`. Beachte `docs/Lore.md` und `docs/Gebaeude-Leitfaden.md` für die Stimmung.
- Baue auf `src/engine/shaders/dreamTerrainShader.ts` auf. Prüfe `softMeadow()`, die Blüten in beiden Bodenzweigen, `uMeadowDetail`, `uTime`, Feuchtigkeit und die Masken für Fels, Terrassen und Wasser. Berücksichtige `uSoftMeadow` in `indirectLight.ts`. Der bestehende Zoomwert wird bislang nur bei aktivem „Samtiger Boden“ aktualisiert.
- Verankere die Struktur in Weltkoordinaten. Nutze die vorhandene Windstärke, zeitabhängige Uniforms und kameragerechte Detailausblendung gegen Flimmern. Keine zusätzlichen Draw-Calls für den Rasen, keine Einzelhalme als Meshes, keine CPU-Animation pro Feld, keine Three.js-Objekte in reaktiven Vue-Refs. Ziel sind weiterhin 60 FPS.
- In `src/engine/InstancedPropManager.ts` koppelt `setVegetationVisibility()` derzeit `grass`, `silverGrass` und `reedPlumes` an die globale Vegetationssichtbarkeit. Trenne diese Abhängigkeit auch bei Initialisierung, Neuaufbau und Kartenwechsel. Prüfe `src/engine/builders/dreamVegetationBuilder.ts`, `src/App.vue` und `src/components/HudOverlay.vue`.

## Kurze Prüfung und Pause

Führe `npx tsc --noEmit` und `npm run build` aus. Halte den Browsertest kurz. Vergleiche dieselbe Kamera am Fluss vor und nach der Änderung, einmal in der Übersicht und einmal näher am Ufer. Prüfe insbesondere „Landpflanzen aus, Ufer an“, danach „beides aus“ und die Rückkehr zur bisherigen bepflanzten Ansicht. Kontrolliere beim Zoomen kurz auf Flimmern. Keine langen Messreihen.

Zeige mir zwei aussagekräftige Vergleichsbilder, nenne die geänderten Dateien und offene Punkte. Danach bitte pausieren.
