# Optik-Änderungen: Grafik-Feinschliff (10.12.2026)

Diese Datei listet jede Änderung an der Optik mit altem und neuem Wert, damit sie
einzeln zurückgenommen werden kann. Ausgangsstand ist Commit `df08da8`.

## Schnell abschalten, ohne Code

Im Panel „Atmosphäre“ (aufklappen) gibt es zwei neue Schalter:

- **Traumfarben**: schaltet das Rosa-Violett-Grading ab (Punkt 1).
- **Lichtstrahlen**: schaltet die Lichtbahnen ab (Punkt 2).

Der Himmel (Punkt 3) hat keinen Schalter, dafür stehen unten die alten Werte.

## 1. Traumfarben: Rosa-Violett-Grading

Datei: `src/engine/shaders/dreamGradeShader.ts`

- Neu: Uniforms `uSplitTone`, `uShadowTint`, `uHighlightTint`.
- Neu im Shader, direkt vor `col *= uTint;`: der Block „Dream colours“.
  Dunkle Bildteile werden mit `uShadowTint` multipliziert, helle mit `uHighlightTint`.
- Werte:
  - `uSplitTone` = 1 (an) bzw. 0 (aus)
  - `uShadowTint` = (0.88, 0.80, 1.20): Schatten violett
  - `uHighlightTint` = (1.12, 0.96, 0.95): Lichter rosé-pfirsich
  - Maske im Shader: Schatten `1 - smoothstep(0.05, 0.9, lum)`, Lichter `smoothstep(0.25, 1.3, lum)`
- Abschwächen statt abschalten: Werte näher an 1.0 setzen, z. B. Schatten (0.95, 0.92, 1.10) und Lichter (1.05, 0.98, 0.97).

Zurücknehmen: Block „Dream colours“ und die drei Uniforms entfernen.

## 2. Lichtstrahlen

Datei: `src/engine/shaders/dreamGradeShader.ts`

- Neu: Uniforms `uRays` (Stärke), `uRayDir` (Richtung auf dem Bildschirm), `uRayColor`.
- Neu: Funktion `noise1` und der Block „Light shafts“ vor `col *= uTint;`.
  Er zeichnet weiche, langsam wandernde Lichtbahnen, die auf der Sonnenseite des
  Bildes am stärksten sind.

Datei: `src/engine/dreamMoods.ts`

- Neues Feld `rays` in `MoodLook` und `MoodKey`, interpoliert in `moodLook()`.
- Stärke je Stimmung (Feld `rays`; höher = stärker, im Shader direkt als Faktor):

| Stimmung | `rays` |
|---|---|
| Pastell-Morgen | 0.15 |
| Heller Traumtag | 0.075 |
| Goldene Stunde | 0.18 |
| Dämmerung | 0.1 |
| Tiefe Nacht | 0.04 |

Datei: `src/engine/SceneManager.ts`

- `applyAtmosphere()`: `uRays` = `look.rays` (0, wenn der Schalter aus ist), `uRayColor` = Sonnenfarbe der Stimmung.
- `animate()`: Nach `gradeUniforms.uTime` wird `uRayDir` jedes Bild aus der Lichtrichtung
  und dem Kamerawinkel berechnet (Feld `rayDir3`).

Zurücknehmen: die beiden Blöcke in `SceneManager.ts` entfernen, Feld `rays` aus
`dreamMoods.ts` entfernen, Shader-Block und Uniforms entfernen.

## 3. Violetterer Himmel

Datei: `src/engine/dreamMoods.ts`. Nur zwei Stimmungen geändert, die übrigen waren schon violett.

| Stimmung | Feld | alt | neu |
|---|---|---|---|
| Pastell-Morgen (`MORNING`) | `skyTop` | `0x8fa8e0` | `0x9a9ee2` |
| Heller Traumtag (`DAY`) | `skyTop` | `0x7fa4e8` | `0x8f98e6` |
| Heller Traumtag (`DAY`) | `skyBottom` | `0xd8d4f4` | `0xe0d2f4` |

Hinweis: Das Wasser spiegelt den Himmel, es wird bei Tag dadurch ebenfalls etwas lavendelfarbener.

## 4. Neue Schalter

- `src/engine/SceneManager.ts`: `DEFAULT_GRAPHICS_OPTIONS` hat zusätzlich
  `dreamGrade: true` und `lightRays: true`; `setGraphicsOption()` behandelt beide.
- `src/components/HudOverlay.vue`: zwei Einträge in `graphicsControls`
  („Traumfarben“, „Lichtstrahlen“).

## 5. Penthouses, Laden-Wintergärten und gestapelte Glashallen

Alle drei Builder waren vorher unverändert im Commit `df08da8`. Komplett zurück:
`git checkout df08da8 -- src/engine/builders/penthouseBuilder.ts src/engine/builders/glassHallBuilder.ts`
und in `src/engine/AdjacencyResolver.ts` die Felder `penthouseOnShop` und die Ladenmodul-Bedingung bei `penthouse` entfernen (siehe 5b).

### 5a. Zusammenhängende Penthouses (`src/engine/builders/penthouseBuilder.ts`)

| Was | alt | neu |
|---|---|---|
| Blickrichtung der Terrasse | jede Einheit nach ihrer eigenen Drehung | sobald Einheiten verbunden sind: erste offene Seite in der Reihenfolge S, O, W, N, damit die ganze Reihe gleich schaut |
| Pool, Orb, Liege, Sonnenschirm | auf jeder Einheit | nur auf der ersten Einheit der Reihe (ohne verbundenen Nachbarn auf der „Minus“-Seite) |
| Übrige Einheiten der Reihe | — | abwechselnd zwei Liegen oder ein Pflanztrog |
| Schornstein auf dem Dach | auf jeder Einheit | nur auf der ersten Einheit |
| Bullauge in der Rückwand | auf jeder Einheit | nur auf der ersten Einheit |
| Sofa und Stehlampe innen | auf jeder Einheit | nur auf der ersten Einheit, sonst eine Zimmerpflanze |
| Eckpfosten an verbundener Kante | doppelt (von beiden Einheiten) | nur einer |
| Lichtleiste unter dem Vordach | 60 % der Breite, mittig | läuft über verbundene Kanten durch, an freien Enden 0,14 eingerückt |
| Pflanzkübel an den Terrassenecken | an jeder Einheit | nur an den Enden der Reihe |

### 5b. Glashalle auf Ladenmodul

- `src/engine/AdjacencyResolver.ts`: `penthouse` gilt jetzt auch, wenn darunter ein Ladenmodul ist (vorher nur Wohnmodul); neues Feld `penthouseOnShop`.
- Vorher wurde darauf eine normale Glashalle mit Tonnendach gebaut, jetzt ein zurückgesetzter Wintergarten wie beim Penthouse.
- Unterschiede zum Wohn-Penthouse (`penthouseBuilder.ts`, `onShop`):

| Was | Wohn-Penthouse | auf Ladenmodul |
|---|---|---|
| Terrassenboden | `0xc9a183` | `0xd9c8b4` |
| Rückwand ohne Hausfarbe | Flieder | `0xf2dcc8` |
| Terrasse | Pool, Orb, Liege, Schirm | Bistrotische mit Hockern, jeder zweite mit kleinem Schirm |
| Innen | Sofa und Lampe | Zimmerpflanze |
| Schornstein | ja (erste Einheit) | nein |

### 5c. Gestapelte Glashallen (`src/engine/builders/glassHallBuilder.ts`)

| Stelle | alt | neu |
|---|---|---|
| Kante zwischen zwei Geschossen | dunkler Rahmenstreifen 0,021 hoch | heller Steinstreifen (Sockelfarbe `0xe8dbc4`) 0,05 hoch, 0,012 vorstehend |
| Oberkante unter dem Dach | dunkler Rahmenstreifen | heller Gesimsstreifen 0,036 hoch |
| Oberkante, wenn noch etwas daraufsteht | dunkler Rahmenstreifen | unverändert |
