# Schritt 1 · Vorher-Stand vom 12. Dezember 2026

[Vorlage des Nutzers](Vorlage.png) · [Morgen](vorher/morgen.jpg) · [Tag](vorher/tag.jpg) · [Gold](vorher/gold.jpg) · [Dämmerung](vorher/daemmerung.jpg) · [Nacht](vorher/nacht.jpg) · [Nebel und Bloom](vorher/daemmerung-nebel-bloom.jpg) · [Brücke](vorher/bruecke.jpg) · [Becken](vorher/becken.jpg) · [Terrasse](vorher/terrasse.jpg) · [Bergtal](vorher/bergtal.jpg) · [Seeufer](vorher/seeufer.jpg)

Gold verbindet warme Fassaden mit kühlem Wasser. Am deutlichsten fehlt der Bezug zwischen Ufer und Wasser unter der Brücke und am nächtlichen Leuchtturm. Auf dem See dominieren gleichmäßig verteilte Glanzpunkte. Die Spiegelung sollte diese an einzelnen Stellen ablösen und dunkle Flächen zwischen den Lichtstreifen stehen lassen. Die hellen Nebelbänke überdecken in der Dämmerung stellenweise den schmalen Fluss.

## Ausgangswerte

Chrome 158, headless, NVIDIA Quadro T1000 über ANGLE D3D11, 1902 × 852, DPR 1. Frisches Flusstal mit 192 Einträgen in der Gebäudeliste. Die [Vorlage](Vorlage.png) zeigt einen anderen, dichter bebauten Spielstand mit 313 Draw-Calls und 60 FPS. Keine direkte Leistungsvergleichbarkeit mit der Vorlage.

| Ansicht | FPS Lauf 1 / 2 | Frameabstand Median / p95 | Maximum Lauf 1 / 2 | Draw-Calls Median (Bereich) |
| --- | --- | --- | --- | --- |
| Gold, Zoom 1,35 | 57,93 / 56,48 | 16,7 / 16,9 ms | 333,1 / 516,4 ms | 131 (127–143) |
| Dämmerung, Nebel und Bloom, Zoom 1,35 | 60,03 / 58,36 | 16,7 / 16,9 ms | 17 / 50 ms | 145 (145–157) |
| Brücke, Dämmerung, Nebel und Bloom, Zoom 3,55 | 60,03 / 60,03 | 16,7 / 16,9 ms | 17,1 / 17,1 ms | 107 (107–119) |

Je Ansicht 3 s Aufwärmen und 9 s echte Animation. Gemessen wurden Browser-Frameabstände, keine GPU-Zeiten. Das erste Messfenster zeigt einzelne deutliche Aussetzer. Für Bilder wurde anschließend die Shaderzeit fixiert. Bewegliche Figuren können abweichen. [Rohdaten](vorher/messung.json) und [Wiederholung](vorher/kontrolle.json) enthalten Kamera und Einstellungen. Keine Browserfehler. Vorhandene Shaderwarnungen X3595 und X4000. TypeScript und Build erfolgreich, Vite meldet ein großes JavaScript-Bundle.

## Technische Anknüpfungspunkte im Ausgangsstand

- `SceneManager.ts` steuert orthografische Kamera, Pixelraster, bedarfsgesteuerte Schatten, maximal sechs Nachtlichter und HDR mit zwei Tiefentexturen. RenderPass → GroundMistPass → DreamGTAOPass → DreamBloomPass → Farbkorrektur → OutputPass → FXAA. Auch `captureScreenshot` rendert direkt. `renderer.info.reset()` vor alle gezählten Pässe legen.
- `terrainBuilder.ts` erzeugt die Wasserfläche bei y = 0, Terrassengräben mit `waterSurfaceY` und Wasserfälle. Die RG-Flusskarte wird bei Änderungen aktualisiert. Feuchtigkeit, Wasseranteil, Ufertiefe und Kontaktschatten teilen eine RGBA-Textur. `dreamWaterShader.ts` hat Weltkoordinaten, eigene Normalen, Strömung und einen prozeduralen Himmel in `sampleReflection`. Höhere Gräben über `RAISED_STREAM` sowie separate Poolmaterialien in `liminalBuilders.ts` und `poolBuilders.ts` brauchen eigene Höhenbehandlung.
- `dreamMoods.ts` interpoliert fünf Stimmungen bei 0, 0,25, 0,5, 0,75 und 1. `cloudShadow.ts` und die geteilten Uniforms in `buildingBuilders.ts` verbinden Terrain, Materialien und Licht. `architectureGlass.ts` liefert geriffeltes Glas und tiefe Fenster. `BuildingBatches.ts` fasst kompatible Meshes zusammen, Schatten nutzen vereinfachte Geometrie. Instanzen in `InstancedPropManager.ts` erhalten.
- `groundMist.ts` rekonstruiert den orthografischen Sichtstrahl und nutzt Tiefe sowie eine Höhen- und Wasserkarte. Transparentes Wasser schreibt keine Tiefe. Für Licht am Ufer die Wasserhöhe gesondert beachten.
- `AtmosphereParticles.ts`, `AmbientMotion.ts` und `Dreamers.ts` animieren Lichtkugeln, Blüten, Blasen und Figuren. `src/engine/AudioManager.ts` berücksichtigt Stimmung, Wasseranteil und Heiligtum. Bestehende Zeit- und Stimmungsquellen gemeinsam nutzen.
- `src/state/worldState.ts` und `worldPresets.ts` verwalten Karte, Änderungen und Spielstände. `src/App.vue` lädt die Grafikoptionen, `src/components/HudOverlay.vue` zeigt sie an. Nur einfache Einstellungswerte reaktiv halten.

## Vergleich wiederholen

Vite auf Port 5173 und Chrome vorausgesetzt. Separates Testprofil und separate Testabhängigkeit. Pro Lauf einen neuen Zielordner verwenden.

~~~powershell
$qa = Join-Path $env:TEMP 'dreamcore-test'
npm install --prefix $qa --no-save playwright-core@1.58.2
$env:NODE_PATH = Join-Path $qa 'node_modules'
node docs/the-fold/referenz.cjs (Join-Path $qa 'vergleich-01')
~~~
