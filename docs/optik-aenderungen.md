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

## 6. Test-Looks: Hausfarben, Zypressen, Terrassenwände

> **Entschieden, alle drei Schalter entfernt:**
> - Hausfarben: die neuen Töne sind fester Standard (siehe 6a).
> - Zypressen und Kiefern: **dunkel**. Hell machen ohne Schalter: in `src/engine/builders/natureBuilder.ts` `LIGHT_CONIFERS = true` setzen (wirkt auf Hain und Wiesenbäume, Werte siehe 6b).
> - Felsnadeln und Findlinge am Rand: **fest hell** `0xc4aab8` (in `InstancedPropManager.ts`, vorher `0x7d7a8a`), unabhängig von den Zypressen.
> - Terrassenwände: **dunkel**; der Code für helle Terrassen (`uRockLift`) ist entfernt. Wiederherstellen: in `dreamTerrainShader.ts` nach `vec3 rock = …` die Zeile `rock = mix(rock, vec3(0.56, 0.40, 0.45) * (0.8 + 0.4 * rockTex.g), inPlayable);` einfügen.
>
> Die Abschnitte unten beschreiben den früheren Stand mit Schaltern.

Drei Schalter im Atmosphäre-Panel. „Neue Hausfarben“ ist standardmäßig **an**, die anderen **aus**. Ausgeschaltet sieht alles genau aus wie vorher; die Einstellung wird wie die anderen Grafik-Schalter gespeichert (`dreamcore_graphics_v1`). Umschalten wirkt sofort, ohne Neuladen.

| Schalter | Option | was sich ändert |
|---|---|---|
| Neue Hausfarben | `vividHouses` | Farbpalette der Wohnmodule (und damit verschmolzener Läden und Penthouses über Häusern) |
| Helle Zypressen | `lightConifers` | Zypressen und Kiefern auf der Wiese, im Hain, am Weg und auf Schwebefelsen; Felsnadeln und Findlinge am Rand |
| Helle Terrassen | `lightTerraces` | steile Terrassenwände innerhalb der Baufläche (der Inselrand bleibt dunkel) |

### 6a. Neue Hausfarben (`src/engine/builders/houseModuleBuilder.ts`, `buildingBuilders.ts`)

> **Stand jetzt: fester Standard, Schalter entfernt.** Die neuen Töne gehören fest zur Palette (`WALL_COLORS` = alte acht + Himmelblau, Fliederblau, Aqua; Familien alt + neu). `vividHouses`, `houseTonesEnabled` und `setVividHouseWalls` gibt es nicht mehr. Zurück zur alten Palette: in `houseModuleBuilder.ts` `WALL_COLORS = OLD_WALL_COLORS` und `families = OLD_WALL_FAMILIES` setzen. Die Beschreibung des früheren Schalters steht unten zum Nachlesen.

Alle alten Pastelltöne bleiben; dazu kommen drei kühle Pastelltöne. Weil die Palette dann länger ist, würfelt jedes Haus seine Farbe neu aus: Häuser können also eine andere (alte oder neue) Farbe bekommen als vorher. Umschalten baut die Gebäude neu auf. Ausgeschaltet ist die Palette genau die alte, jedes Haus hat wieder seine alte Farbe.

| neuer Ton | Wert |
|---|---|
| Himmelblau | `0x95c3ec` |
| Fliederblau | `0xa3aef0` |
| Aqua | `0x8fd6d0` |

| Palette | alt | mit Schalter an |
|---|---|---|
| Einzelhäuser (`wallColors()`) | Mint, Senf, Pfirsich, Rosa, Flieder, Koralle, Lachs, Rosé | dieselben acht + Himmelblau, Fliederblau, Aqua |
| Häuserreihen (Familien) | 4 Familien aus Pfirsich, Rosa, Senf, Koralle, Lachs, Flieder, Rosé, Aprikose, Mint | dieselben 4 + `[Himmelblau, Pfirsich, Flieder, Senf]`, `[Fliederblau, Mint, Rosa, Aprikose]`, `[Aqua, Koralle, Fliederblau, Pfirsich]` |

Hauswände nutzen dafür `houseWallMaterial(farbe, richtungCreme)` statt `pastelMaterial` (gleiche Farbe, eigener Materialcache). Obere Geschosse werden wie vorher bis zu 30 % Richtung Creme aufgehellt (früher in 1/24-Stufen gerundet, jetzt in 5-%-Stufen; der Unterschied ist nicht sichtbar).

Verlauf: Erster Versuch („Kräftige Hausfarben“) hat alle Töne gesättigt und Lachs, Rosé, Aprikose ersetzt; das war weniger pastellig und Orange fehlte. Jetzt werden die neuen Töne nur ergänzt. Der Schalter ist standardmäßig an.

### 6a2. Satte Hausfarben (entfernt)

Gab es kurz als eigenen Schalter (`saturatedHouses`, Tabelle `SATURATED_WALLS` in `buildingBuilders.ts`, Materialien wurden live umgefärbt). Wieder entfernt, weil es zu satt und zu wenig traumhaft wirkte. Die Werte zum Wiederherstellen:

| Ton | pastell | satt |
|---|---|---|
| Mint | `0xa9dcc0` | `0x86d6ae` |
| Senf | `0xeccb6a` | `0xf3c845` |
| Pfirsich | `0xf5ad84` | `0xf69a63` |
| Rosa | `0xf3a7bb` | `0xf48fb0` |
| Flieder | `0xc9b6e4` | `0xb398ea` |
| Koralle | `0xf1907e` | `0xec735f` |
| Lachs | `0xf7b49d` | `0xf79c7c` |
| Rosé | `0xe98fae` | `0xe7779e` |
| Aprikose | `0xf8a467` | `0xf89148` |
| Himmelblau | `0x95c3ec` | `0x7cb4ee` |
| Fliederblau | `0xa3aef0` | `0x8c9af0` |
| Aqua | `0x8fd6d0` | `0x6ccfc6` |

Dafür gibt `ensembleWallColor` den Palettenton jetzt genau zurück (vorher auf 1/24 gerundet, sichtbar kein Unterschied).

### 6b. Helle Zypressen

| Stelle | alt | neu (Schalter an) |
|---|---|---|
| Wiesenbäume (`InstancedPropManager.ts`, Material `treeMat`) | Materialfarbe 1, 1, 1 | Multiplikator 3 / 2,3 / 2,8 (linear) auf die Instanzfarben |
| Hain-Grüns (`natureBuilder.ts`) | `0x234f39`, `0x1b4231`, `0x2e5c3e`, `0x31503a` | `0x467b65`, `0x3b6d5b`, `0x51866b`, `0x537b65` |
| Felsnadeln und Findlinge (`InstancedPropManager.ts`, Material `rockMat`) | `0x7d7a8a` | `0xc4aab8` (heller Rosé-Flieder-Stein) |

Erster Versuch war heller (Multiplikator 5,5 / 4 / 5, Grüns `0x6aa892` …); auf Wunsch auf etwa die Mitte zwischen alt und hell zurückgenommen.

### 6c. Helle Terrassen (`src/engine/shaders/dreamTerrainShader.ts`, Uniform `uRockLift`)

| | alt | neu (Schalter an) |
|---|---|---|
| Fels an steilen Flächen in der Baufläche | Felstextur × `0.46, 0.44, 0.52` | gedämpfter Rosenstein `0.56, 0.40, 0.45` × (0,8 + 0,4 × Textur) |

Erster Versuch war heller (`0.80, 0.58, 0.62`); auf Wunsch dunkler.

### Ganz entfernen

Schalter aus lassen reicht. Zum Ausbauen: die drei Einträge in `DEFAULT_GRAPHICS_OPTIONS` und die drei `case`-Zweige in `SceneManager.setGraphicsOption`, die drei Einträge in `graphicsControls` (`HudOverlay.vue`), `houseTonesEnabled`/`houseWallMaterial`/`setVividHouseWalls` und die neuen Paletten-Einträge (zurück zu `pastelMaterial` in `houseModuleBuilder.ts`, `shopModuleBuilder.ts`, `penthouseBuilder.ts`), `GROVE_LIGHT`/`setLightConifers` und `uRockLift`.

## 7. Tooltip über dem Gebäude

Der Tooltip beim Überfahren lag am unteren Gebäuderand und wurde um 135 % seiner Höhe nach oben verschoben; er deckte damit das Gebäude selbst ab.

| | alt | neu |
|---|---|---|
| Anker Gebäude (`SceneManager.emitBuildingTooltip`) | Unterkante, vorne rechts, +34 px | Mitte auf Dachhöhe (gemessene Gebäudehöhe), −12 px |
| Anker Träumer | Füße, +30 px | 0,28 über den Füßen, −8 px |
| CSS `.floating-world-tooltip` (`src/style.css`) | `translate(-50%, -135%)` | `translate(-50%, -100%)`: Unterkante des Tooltips auf dem Anker |
| Begrenzung oben | 50 px | 110 px (unter der oberen Leiste) |

## 8. Riesenrad neu und Großes Riesenrad

`buildFerrisWheel` in `src/engine/builders/parkBuilders.ts` ist neu gebaut (gemeinsame Funktion `buildWheel(seed, big)`); dazu kommt `park_ferris_wheel_large` „Großes Riesenrad“ (4×3) im Vergnügungspark.

| Teil | alt | neu |
|---|---|---|
| Farben | kräftige Lackpaletten (Koralle/Aqua/Aprikose, Pink/Navy/Aqua, Aprikose/Lila/Koralle) | drei Pastellstile `WHEEL_STYLES`: cremeweißer Kranz mit rosa, himmelblauem oder mintgrünem Akzent; Gestell flieder, rosé oder pfirsich |
| Sockel | dunkelblaue Platte (`NAVY`) | helles Deck mit rosigem Rand, Einstiegsbühne, zwei Stufen |
| Gestell | vier dicke Stützen | zwei schlanke A-Böcke mit je zwei Querstreben, Achse |
| Radkranz | ein Ring je Seite, gerade Speichen, 20 Lampen | Ring + Innenring in Akzentfarbe, Zickzack-Fachwerk, Querstreben zwischen beiden Ringen, Lichterkette mit 2 Lampen je Gondel und Seite |
| Nabe | Lack-Ellipsoid | Scheibe mit Blütenkranz aus sechs Lackperlen und Licht |
| Gondeln | 10 Kugeln außen vor dem Rad | 10 hängende Kabinen zwischen den Ringen: Kuppeldach mit Lämpchen, vier Pfosten, halbhohe Brüstung (Fahrgäste sichtbar), Farben reihum aus sechs Pastelltönen |
| Fahrgäste | in jeder zweiten Gondel | klein: jede zweite; groß: jede |
| Extras | – | Kassenhäuschen mit Kegeldach, zwei Laternen an der Bühne |
| Größe | Radius 1,15, Nabe 1,57 hoch | klein Radius 1,12, Nabe 1,62; groß Radius 1,72, Nabe 2,28, 16 Gondeln, dreht langsamer |

Zurück zum alten Rad: `git checkout 721de4c -- src/engine/builders/parkBuilders.ts` (setzt nur diese Datei zurück; danach den Eintrag `park_ferris_wheel_large` aus `buildingRegistry.ts` und `AdjacencyResolver.ts` entfernen).

## 9. Hausvariante per Klick, mit Farbe

- Ein ausgewähltes Wohnmodul noch einmal anklicken wechselt seine Variante, wie bei anderen Gebäuden (vorher passierte nichts; Umschalt+Klick geht weiter). Bei Läden wechselt so die Ladenart.
- Dabei wechselt auch die Farbe, und zwar nur bei diesem einen Haus: neues Feld `colorShift` am Gebäude (zählt die Klicks). Der `AdjacencyResolver` legt am Ende von `classifyEnsemble` für jedes Haus `wallTone` fest: den bisherigen Ton des Verbunds, oder nach einem Klick reihum einen Ton aus der Hauspalette, den kein direkter Nachbar (N/O/S/W im selben Verbund) trägt. Läden und Penthäuser auf oder neben dem Haus übernehmen diesen Ton (`hostTone`).
- Der Seed des Verbunds ist `min(seed − colorShift)`: ein Klick erhöht Seed und `colorShift` gemeinsam, so bleibt der Verbund-Seed stabil, auch wenn das Haus mit dem kleinsten Seed angeklickt wird (vorher färbte sich dann der ganze Verbund um).
- Bestehende Häuser haben kein `colorShift` und behalten ihre Farbe. Zurück zum Verbund-Wechsel (alle Häuser eines Verbunds färben gemeinsam um): in `classifyEnsemble` den `wallTone`-Block entfernen und den Seed wieder als `Math.min(...seeds) + Summe(colorShift) * 7919` bilden.
- Glashallen und „Glas & Wohnen“ (unten eine Glashalle) können jetzt ebenfalls per Klick die Variante wechseln (`supportsVariantCycle` an `glass_hall`).

## 10. Karussell neu

`buildParkCarousel` in `src/engine/builders/parkBuilders.ts` ist neu gebaut, Größe bleibt 2×2.

| Teil | alt | neu |
|---|---|---|
| Farben | kräftige Lackpaletten (Koralle/Aqua/Aprikose usw.), Sockel dunkelblau | drei Pastellstile `CAROUSEL_STYLES`: Rosa, Himmelblau oder Mint mit Creme gestreift, Säule flieder/rosé/pfirsich, heller Sockel mit rosigem Rand |
| Dach | flacher Kegel in einer Farbe, 20 Lampen | steileres Zeltdach mit 12 Streifen, goldener Rand, Bogen-Volant mit einer Lampe je Bogen (24), Krone mit Kugel, goldener Spitze und Licht |
| Fahrgäste | 6 Schaukeln an Seilen | 8 galoppierende Pferdchen auf goldenen Stangen (wippen auf und ab) und innen 4 Mondsichel-Sitze, insgesamt 12 Plätze |
| Säule | einfacher Zylinder | Säule mit drei Cremeringen und Lichterkranz unter dem Dach |
| Drehen | nur der Schaukelring | ganzer Boden mit Dach dreht, etwas langsamer (0,32 statt 0,37) |

Zurück zum alten Karussell: `git checkout 721de4c -- src/engine/builders/parkBuilders.ts` (setzt dabei auch das Riesenrad zurück, siehe Abschnitt 8).

## 11. Traumkapelle (neu)

Neues Gebäude `dream_chapel` „Traumkapelle“ (Dekorationen, 2×3, Eingang an der Turmseite), Code in `src/engine/builders/chapelBuilder.ts`, eingetragen in `buildingRegistry.ts` und `AdjacencyResolver.ts` (`dream_chapel: S`). Ändert nichts an bestehenden Gebäuden.

- Kirchenschiff mit steilem Satteldach, runder Apsis hinten, Strebepfeilern und je vier hohen Bogenfenstern aus Buntglas; vorn eine Fensterrose aus sechs farbigen Blättern.
- Glockenturm vor dem Schiff: offene Tür mit warmem Licht, zwei Laternen, Glockenstube mit einer Glocke ohne Klöppel, die lautlos schwingt; Turmspitze mit leuchtender Kugel. Keine religiösen Symbole.
- Drei Stile (Rosé/Flieder, Himmelblau, Creme/Mint), umschaltbar per Klick.
- Buntglas (`stainedGlass`): eigenes Material, tags leicht schimmernd, nachts von innen leuchtend (Faktor `0.22 + smoothstep(0.12, 0.6, uGlow) * 0.75`; höher wirkt es weiß überstrahlt).
- Innen acht Plätze auf Bänken: Träumer gehen manchmal hinein und setzen sich (Ziel wie Sehenswürdigkeiten).

Entfernen: Datei löschen und die beiden Einträge herausnehmen.

## 12. Traum-Bloom nachts schwächer

Nachts war der Bloom zu stark, tagsüber passt er. Geändert in `src/engine/dreamMoods.ts` (nur die Stimmungs-Keyframes, der Tag bleibt gleich):

| Stimmung | vorher | jetzt |
|---|---|---|
| Dämmerung (`DUSK.bloomStrength`) | 0.55 | 0.45 |
| Nacht (`NIGHT.bloomStrength`) | 0.75 | 0.42 |

Rückgängig: die beiden Werte in `dreamMoods.ts` zurücksetzen (sie tragen den Kommentar „see docs 12“).

## 13. Schwimmbad (neu)

Neue Kategorie **Schwimmbad** in der Bauleiste. Rutschenturm, Rutschenrinne, Rutschenröhre, beide Auslaufbecken, Spiralrutsche und Wellenrutschen sind aus „Vergnügungspark“ hierher umgezogen (nur `category: 'pool'` in `buildingRegistry.ts`, sonst unverändert).

Neue Bauteile in `src/engine/builders/poolBuilders.ts`:

| Teil | Aussehen |
|---|---|
| **Becken** (`pool_basin`, Pinsel wie Wege) | Im Boden versenkt wirkendes Becken: Wasserspiegel knapp über der Wiese (`POOL_WATER_Y` 0.03), flacher, breiter Pastellrand (`COPING_W` 0.15, Oberkante 0.052) und eine dunklere Fliesenreihe an der Wasserlinie. Rand nur dort, wo das Becken endet. Erste Fassung war ein erhöhtes Becken (Wand 0.2 hoch, 0.08 dick, Wasser 0.165, Rand 0.13 × 0.035, außen ein Pastellband). Die alten Werte stehen als Kommentar in `poolBuilders.ts`; zum Zurückstellen auch die Rutschenhöhe in `slideNetwork.ts` (`outlet ? 0.16` → 0.26) und bei Spiral- und Wellenrutsche den Punkt bei z 1.45 (0.17 → 0.27) anpassen. Nebeneinanderliegende Kacheln auf gleicher Höhe werden ein Becken, mit einer Farbe für den Rand (Creme, Rosa, Mint oder Flieder, nach dem kleinsten Seed des Beckens). Innenecken bekommen einen Eckpfosten. Wasser: eigener Shader in Weltkoordinaten (nahtlos über alle Kacheln), türkis mit Mosaik und Lichtnetz, nachts von unten leicht beleuchtet, ohne stark zu bloomen. Ab und zu eine Chromleiter oder ein treibender Schwimmring. |
| **Sprungturm** (`pool_diving_tower`, 1×1) | Zwei Pfeiler in Pastell (Aqua, Rosa oder Flieder), Plattform mit gestreifter Zunge über dem Wasser, Chromgeländer, Leiter, Wimpel mit Lampe, seitlich ein federndes Sprungbrett. Dreht sich selbst zum Becken. |

Rutschen ins Becken (`slideNetwork.ts`, `parkBuilders.ts`):
- Eine frei gebaute Rutsche (Turm + Rinne/Röhre), deren Ende an ein Becken grenzt, mündet dort hinein (bevorzugt geradeaus) und das Wasser läuft. An der Einmündung schäumt weißes Wasser. Die Träumer gleiten bis aufs Wasser.
- Spiralrutsche und Wellenrutschen: Grenzt an ihrer Auslaufseite (Süden, beim Drehen entsprechend) ein Becken, entfällt ihr eigenes Becken und die Rutsche führt über den Rand ins Schwimmbad.

Rückgängig: `src/engine/builders/poolBuilders.ts` löschen und die Einträge `POOL_TILE`/`DIVING_TOWER` in `buildingRegistry.ts`, `BRUSH_TOOLS` (`worldState.ts`), den Tab „Schwimmbad“ in `HudOverlay.vue`, den Pool-Block in `AdjacencyResolver.ts` und den Abschnitt `outlet`/`sink` in `slideNetwork.ts` entfernen. Spiral- und Wellenrutsche: Zweig `intoPool` in `parkBuilders.ts` entfernen.

## 14. Bahnübergang (Gleis über Weg)

Gleise dürfen Wege kreuzen: Ein Bahngleis auf einem Traum-Pfad oder ein Pfad über einem Gleis macht aus der Kachel einen **Bahnübergang**. Beide Teile bleiben erhalten (der Weg liegt in `coveredPaths` des Gleises, wie bei Bank und Parktor); der Zug fährt unverändert, die Träumer queren die Schienen.

Aussehen (`layCrossing` in `src/engine/builders/railBuilders.ts`, Pflaster über `addPaving` aus `dreamPathBuilder.ts`):
- Das Weg-Pflaster läuft unter den Schienen durch; Bordstein nur dort, wo der Weg an der Kachelkante endet.
- Zwischen und neben den Schienen liegen helle Platten (`0xb9a9ae`) auf Schienenhöhe.
- An beiden Kanten, wo die Schienen das Pflaster verlassen, laufen Warnstreifen in Creme und Koralle.
- Vier kleine Warnpfosten (Creme, korallenes Band, leuchtende Kuppe) an den Ecken, nachts schwaches Licht.
- Läuft die Strecke an dieser Stelle auf dem Viadukt, fährt sie einfach über den Weg: Pflaster darunter, keine Platten, keine Pfosten, kein Pfeiler.

Regeln (`railPlacementProblem` in `railNetwork.ts`, mit deutschen Hinweistexten): nur gerade Gleise im rechten Winkel zum Weg. Eine Kurve auf dem Weg oder ein Gleis, das längs auf einem Weg läuft, wird abgelehnt; Bahnhöfe stehen nicht auf Wegen. Zu Fuß geht man nur quer über die Schienen (`crossingPathSides`, wirkt auf Wegenetz und Anschluss der Nachbarpfade); Treppen führen nicht zu einem Übergang.

Abriss: Klick nimmt das Gleis weg (der Weg bleibt), **Umschalt + Klick** nimmt den Weg weg (das Gleis bleibt). Alte Spielstände laden unverändert, nur der Pfad-Speicher der Gleise ist neu.

Rückgängig: `layCrossing` samt dem Zweig `ctx?.railCrossing` in `buildRailTrack` entfernen, `railCrossing` in `AdjacencyResolver.ts` und den `export` vor `addPaving` zurücknehmen. Soll das Kreuzen komplett verboten sein, `RAIL_TRACK` in `coversPaths` (`worldState.ts`) und in `isPathTile` (`buildingRegistry.ts`) streichen.

## 15. Glasbahnhof pastellig und warm leuchtend

Der Bahnhof (`rail_station`) mit Glashalle war ein dunkelgraues Käfig-Tonnengewölbe, nachts fast schwarz. Jetzt ist er ein pastelliger Glaspalast im Stil der Häuser, der Traumkapelle und der Glashallen. Geändert sind nur `src/engine/builders/stationArchitecture.ts` und die Funktion `buildRailStation` in `src/engine/builders/railBuilders.ts`. Fußabdruck, Drehung, Gleise, Bahnsteig, Zug, Haltepunkte und Sitzanker sind unverändert (der Zug hält und nimmt Träumer mit wie zuvor). Weil auch die angebaute Glashalle (`glassHallBuilder.ts`, Bahnhofshalle) dieselben Hilfsfunktionen nutzt, bekommt sie das neue Gewölbe, die Farben und das Glas automatisch mit; dort ist keine Datei angefasst.

| Teil | alt | neu |
|---|---|---|
| Eisenwerk (`stationFrame`) | dunkles Grün `0x465b57` | Pastellmint `0xb7dccb` |
| Messing (`stationBrass`) | Bronze `0xa58c65` | Champagnergold `0xe3c27f` |
| Stein/Boden (`stationStone`) | Grau-Rosa `0xc9bec0` | Perlrosa `0xf3e3dd` |
| neue Farben | – | `stationRose` `0xf1bdcd`, `stationLilac` `0xcfbcee`, `stationCream` `0xfaf0de` |
| Material der Farben | `pastelMaterial` | eigenes Material `lit()`: wie `pastelMaterial` (Stuck, Wolkenschatten), dazu ein warmer Eigenglanz, der mit `uGlow` aufzieht (`smoothstep(0.2, 0.75, uGlow) * 0.4`), damit das Eisenwerk nachts nicht schwarz wird |
| Glas (`stationGlazing`) | `createRibbedGlass(..., station = true)`: graugrün, gerippt, `alpha 0.15 + 0.30 * grazing` | eigener Shader: tags luftiger Schleier von Himmelblau zu Rosé (`alpha 0.10 + 0.26 * fres + 0.05 * sheen`), nachts warmes Bernstein/Rosé von innen (`alpha 0.20 + 0.28 * fres + 0.08 * sheen`); keine Rippen mehr |
| Rippen im Gewölbe | je ein Rohr, Radius 0.014 | Rohr Radius 0.016/0.017 (Mitte mint, Fugenrippen golden) plus zweiter, tieferer Bogen und Zickzack-Fachwerk; goldene Perlen auf dem Mittelbogen |
| Firstpfette / Traufen | gleiche dunkle Balken | Traufen mint (0.03 stark), Firstbalken golden (0.02), zwei goldene Knospen auf dem First |
| Traufkante | glatt | rosa Bogenfries (8 Bögen je Seite, `stationScallops`) mit einer Lichterkette: je Bogen eine Lampe (`sharedLampMaterial`) |
| Giebel am offenen Ende | nur Glasfläche (in der Halle) beziehungsweise offen (am Bahnhof) | am Bahnhof jetzt auch verglast; Rosette (Goldring, Rosenring, acht Speichen mit Perlen), goldener Zapfen oben, Lichterkette am Bogen (`addStationGableTrim`) |
| Säulen (4 Ecken) | eckiges dunkles Pfostenstück, Sockel aus Bahnsteigmaterial | runde Säule auf gestuftem Sockel (Perlrosa/Rosé), goldenes Kapitell mit Deckplatte (`addStationColumn`) |
| Arkadenbögen | – | Zierbogen (Creme, goldener Schlussstein und Perlen) mit Balken zwischen den Säulen auf jeder Seite, an der keine Halle angebaut ist (`addStationArcade`); Durchfahrt der Bahn bleibt frei (Scheitel 0.54, Zug 0.33) |
| Laternen | nur die Lampen der Park-Variante | zwei Hängelaternen im Gewölbe (Schnur, goldene Kappe, leuchtende Glaskugel, Tropfen, `addStationLantern`) |
| Uhr am Bahnsteig | schwebte unter dem Gewölbe an einer 6 cm kurzen Schnur | hängt an einer goldenen Stange von der Pfette (Gewölbe) oder weiter an der kurzen Schnur (flaches Dach); Goldrand, cremefarbenes Zifferblatt (Position im Gewölbe Querabstand 0.29 oder 0.34 statt 0.24) |
| Uhrenturm | grüner Kasten, Kupfer-Pyramide, Zeiger grün | Rosé-Sockel, Creme-Schaft mit Mint-Pilastern und Fialen, vier Zifferblätter mit rosa Punkten statt Ziffern und pflaumenfarbenen Zeigern, Glockenstube mit vier leuchtenden Bogenfenstern, fliederfarbene Zwiebelkuppel mit Goldring, Kugel und Wetterfahne |
| Bank | rosa Sitz mit niedriger Lehne | rosa Sitz mit Eisenwangen und goldenen Knäufen, zwei Lehnenlatten; im Bahnhof mit Halle/ohne Hochbahnsteig eine zweite Bank bei +0.24; je ein Blumentopf (flieder, drei Blüten) bei ±0.41 |
| Bahnsteigkante | Gelb `0xf2e3a8` | Honiggelb `0xf6dca0` |
| flaches Dach (ohne Halle) | grüngraue Platte `0x798e89`, violette Pfosten `0x6d5f86`, Bahnsteig `0xe8d8c8` | Flieder-Platte mit zwei Cremestreifen und goldenem Mittelstreifen, rosa Bogenfries mit Lichterkette (9 Bögen), goldene Kugeln auf den Pfosten (Pfosten pastellflieder `0xc3b2e0`, Rosé-Fuß), zwei Hängelaternen, Bahnsteig `0xf0dfd4` |
| Nachtlicht | nur mit Park-Eingang | zusätzlich für jeden Bahnhof ein warmes Nachtlicht (`nightLightOffset`, Farbe `0xffc49b`, Priorität 1.2 mit Halle, 0.8 ohne), wenn nicht der Park-Eingang schon eines setzt |

Zeichenaufrufe: die Dinge laufen weiter über `StaticGeometryBatcher`; neue Materialien sind `stationRose`, `stationLilac`, `stationCream` (je ein Aufruf mehr pro Bahnhof), die Glasfläche bleibt ein Mesh (Dach und Giebel werden zusammengelegt).

Rückgängig: Der Stand vor dieser Änderung (Glasbahnhof mit dunklem Gewölbe) war nie committet, `stationArchitecture.ts` ist sogar eine neue, unversionierte Datei. Deshalb steht der alte Code unten. Beides zurückspielen, danach `npx tsc --noEmit`:

1. `src/engine/builders/stationArchitecture.ts` komplett durch den alten Inhalt unten ersetzen.
2. In `railBuilders.ts` in `buildRailStation` die Stellen aus dem zweiten Block zurücksetzen (Import in Zeile 8, Materialien, Dach-/Gewölbezweig, Lampenband/Uhr/Bank). Die neuen Imports (`mergeGeometries`, `addStationArcade` usw.) dabei entfernen. `git checkout 721de4c -- src/engine/builders/railBuilders.ts` geht hier nicht: Das ist der Stand vor der Bahnhofshalle, und es würde auch die Gleiskreuzungen (Abschnitt 14) wieder entfernen.

<details><summary>Alter Inhalt von <code>stationArchitecture.ts</code></summary>

```ts
import * as THREE from 'three';
import { createRibbedGlass } from '../shaders/architectureGlass';
import { dreamFxUniforms, pastelMaterial, type StaticGeometryBatcher } from './buildingBuilders';

export const STATION_EAVE = 0.59;
export const STATION_HALF_WIDTH = 0.48;
const CROWN = 0.29;

export const stationFrame = () => pastelMaterial(0x465b57);
export const stationBrass = () => pastelMaterial(0xa58c65);
export const stationStone = () => pastelMaterial(0xc9bec0);

let glass: THREE.ShaderMaterial | undefined;
export function stationGlazing(): THREE.ShaderMaterial {
  return glass ??= createRibbedGlass(dreamFxUniforms.uTime, dreamFxUniforms.uGlow, true);
}

function profile(across: number): number {
  return CROWN * Math.cos(across / STATION_HALF_WIDTH * Math.PI / 2);
}

/** Identical geometry at the seam for the concourse and the platform roof. */
export function stationVault(batch: StaticGeometryBatcher, side: number, ribAt: number[]): THREE.PlaneGeometry {
  const axisX = side % 2 !== 0;
  const point = (across: number, along: number) => {
    const y = STATION_EAVE + profile(across);
    return axisX ? new THREE.Vector3(along, y, across) : new THREE.Vector3(across, y, along);
  };
  const roof = new THREE.PlaneGeometry(STATION_HALF_WIDTH * 2, 1, 16, 4);
  const points = roof.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const p = point(points.getX(i), points.getY(i));
    points.setXYZ(i, p.x, p.y, p.z);
  }
  roof.computeVertexNormals();
  for (const along of ribAt) {
    const arch = new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) =>
      point(STATION_HALF_WIDTH * (i / 8 - 1), along)));
    batch.add(along === 0 ? stationFrame() : stationBrass(), new THREE.TubeGeometry(arch, 20, 0.014, 6), {});
  }
  for (const across of [-STATION_HALF_WIDTH, -0.29, 0, 0.29, STATION_HALF_WIDTH]) {
    const thickness = Math.abs(across) === STATION_HALF_WIDTH ? 0.029 : 0.014;
    batch.add(stationFrame(), new THREE.BoxGeometry(axisX ? 1 : thickness, thickness, axisX ? thickness : 1), {
      pos: point(across, 0).toArray()
    });
  }
  return roof;
}

export function stationGable(): THREE.ShapeGeometry {
  const shape = new THREE.Shape().moveTo(-STATION_HALF_WIDTH, 0);
  for (let i = 1; i <= 16; i++) {
    const across = STATION_HALF_WIDTH * (i / 8 - 1);
    shape.lineTo(across, profile(across));
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/** A small copper lantern on the ridge, with a dial facing each side of the diorama. */
export function addStationClockTower(batch: StaticGeometryBatcher): void {
  const ridge = STATION_EAVE + CROWN;
  const green = stationFrame(), brass = stationBrass();
  const copper = pastelMaterial(0x68877d);
  const dial = pastelMaterial(0xf0e3c9);
  const box = (mat: THREE.Material, w: number, h: number, d: number, y: number) =>
    batch.add(mat, new THREE.BoxGeometry(w, h, d), { pos: [0, ridge + y, 0] });
  box(green, 0.30, 0.078, 0.30, -0.02);
  box(brass, 0.29, 0.016, 0.29, 0.024);
  box(green, 0.235, 0.205, 0.235, 0.13);
  box(brass, 0.267, 0.016, 0.267, 0.238);
  const dialY = ridge + 0.135;
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (const [radius, depth, material] of [[0.091, 0.120, brass], [0.077, 0.127, dial]] as const) {
      batch.add(material, new THREE.CylinderGeometry(radius, radius, 0.008, 24).rotateX(Math.PI / 2), {
        pos: [dx * depth, dialY, dz * depth], rot: [0, yaw, 0]
      });
    }
    // Both hands pivot at the dial centre, showing ten past ten.
    for (const [angle, length] of [[Math.PI / 3, 0.041], [-Math.PI / 3, 0.061]]) {
      const hand = new THREE.BoxGeometry(0.009, length, 0.004)
        .translate(0, length / 2, 0).rotateZ(angle).rotateY(yaw);
      batch.add(green, hand, { pos: [dx * 0.135, dialY, dz * 0.135] });
    }
  }
  const cap = new THREE.CylinderGeometry(0.048, 0.22, 0.101, 4).rotateY(Math.PI / 4);
  batch.add(copper, cap, { pos: [0, ridge + 0.296, 0] });
  batch.add(brass, new THREE.SphereGeometry(0.023, 10, 8), { pos: [0, ridge + 0.363, 0] });
}
```

</details>

<details><summary>Alter Code aus <code>buildRailStation</code> in <code>railBuilders.ts</code></summary>

```ts
// ---- imports (line 8) ----
import { STATION_EAVE, addStationClockTower, stationBrass, stationFrame, stationGlazing, stationStone, stationVault } from './stationArchitecture';

// ---- in buildRailStation: materials ----
  const platform = station?.halls ? stationStone() : pastelMaterial(0xe8d8c8);
  const trim = station?.halls ? stationFrame() : pastelMaterial(0x6d5f86);
  ...
  batch.add(pastelMaterial(0xf2e3a8), new THREE.BoxGeometry(...size(length, 0.006, 0.03)), { pos: at(centre, 0.2, deckY + 0.003) });

// ---- in buildRailStation: canopy (between the "stairs" block and `if (station) { const back = ...`) ----
  if (station?.vaultSide !== undefined) {
    const side = station.vaultSide;
    const joined = (1 << side) | (station.halls & (1 << ((side + 2) % 4)));
    const farSide = (side + 2) % 4;
    const ribs = [0, COASTER_SIDES[side][0] * 0.5 + COASTER_SIDES[side][1] * 0.5];
    if (!(joined & (1 << farSide))) ribs.push(-ribs[1]);
    const canopy = new THREE.Mesh(stationVault(batch, side, ribs), stationGlazing());
    canopy.name = 'Bahnhofshalle';
    canopy.userData.noAO = true;
    root.add(canopy);
    if (ctx?.showStationClock) addStationClockTower(batch);
    for (const x of [-0.45, 0.45]) {
      for (const z of [-0.45, 0.45]) {
        batch.add(trim, new THREE.BoxGeometry(0.033, STATION_EAVE, 0.033), { pos: [x, STATION_EAVE / 2, z] });
        batch.add(platform, new THREE.BoxGeometry(0.075, 0.085, 0.075), { pos: [x, 0.0425, z] });
        batch.add(stationBrass(), new THREE.BoxGeometry(0.045, 0.037, 0.045), { pos: [x, STATION_EAVE - 0.035, z] });
      }
    }
  } else {
    for (const along of [-0.36, 0.36]) {
      batch.add(trim, new THREE.BoxGeometry(0.025, 0.42, 0.025), { pos: at(along, 0.4, deckY + 0.21) });
    }
    batch.add(pastelMaterial(0x798e89), new THREE.BoxGeometry(...size(1.04, 0.035, 0.46)), { pos: at(0, 0.3, deckY + 0.43) });
    batch.add(trim, new THREE.BoxGeometry(...size(1.06, 0.02, 0.48)), { pos: at(0, 0.3, deckY + 0.405) });
  }

// ---- in buildRailStation: lamp strip, clock, bench (after the `if (station) { ... }` block, before batch.flushInto(root)) ----
  batch.add(sharedLampMaterial, new THREE.BoxGeometry(...size(0.6, 0.01, 0.02)), { pos: at(0, 0.3, deckY + 0.39) });
  // Clock without numbers hanging from the canopy
  batch.add(trim, new THREE.CylinderGeometry(0.004, 0.004, 0.06, 5), { pos: at(0, 0.24, deckY + 0.37) });
  const face = new THREE.CylinderGeometry(0.05, 0.05, 0.02, 18);
  face.rotateX(Math.PI / 2);
  if (fx !== 0) face.rotateY(Math.PI / 2);
  batch.add(pastelMaterial(0xfdf6e8), face, { pos: at(0, 0.24, deckY + 0.3) });
  // Bench
  const benchAlong = station ? -0.26 : -0.12;
  batch.add(pastelMaterial(PASTEL.rose), new THREE.BoxGeometry(...size(0.24, 0.02, 0.07)), { pos: at(benchAlong, 0.42, deckY + 0.05) });
  batch.add(pastelMaterial(PASTEL.rose), new THREE.BoxGeometry(...size(0.24, 0.06, 0.015)), { pos: at(benchAlong, 0.46, deckY + 0.08) });
```

</details>

## 16. Träumer in Achterbahn, Karussells und Gondeln besser sichtbar

Datei: `src/engine/Dreamers.ts` (nur dort).

- **Fahrgäste größer.** Wer in einem Fahrgeschäft-Sitz (`pose: 'ride'`: Achterbahnwagen, Karussellpferde und Mondsicheln, Kettenkarussell, Teetassen) sitzt, wird mit `RIDER_SCALE = 1.45` gezeichnet (Höhe 0.88 davon, also leicht gedrungen sitzend) statt in normaler Größe. Vorher verschwanden sie fast im Wagen bzw. hinter dem Pferd. Riesenrad-Gondeln (`pod`) bleiben bei 0.8, die Kabine ist nicht höher.
- **Sitzmatrix aktuell.** Vor dem Zeichnen wird `seat.object.updateWorldMatrix(true, false)` aufgerufen, damit die Figur nicht ein Bild hinter dem bewegten Sitz herhinkt.
- **Mehr Fahrgäste (Verhalten):** `rideAppeal()` gewichtet Fahrgeschäfte als Ziel stärker (Grundwert 4, plus 1 je Mitfahrer/Wartendem bis 5), `maxOutside()` erlaubt pro Fahrgeschäft etwas mehr Träumer draußen (+1,5, höchstens +6), und die Sitzdauer an ungetakteten Fahrten ist länger (Karussell 22–34 s statt 14–22 s, Gondeln 28–42 s statt 22–34 s).

Rückgängig: in `Dreamers.ts` `RIDER_SCALE` auf `1` setzen (und im Zeichenzweig `if (ride) …` wieder `s * (pod ? 0.8 : 1), s * 0.8` verwenden), `rideAppeal()` auf `return 1` stellen, den `rides`-Zuschlag in `maxOutside()` entfernen und `d.timer` im Fall `'boarding'` wieder auf `22 + this.rng() * 12 : 14 + this.rng() * 8` setzen.

## 17. Okulus-Sanktuarium (neu, 4×4)

Neues Wahrzeichen unter „Dekorationen“ (`oculus_sanctuary`, 4×4, Land), gebaut nach dem Konzeptbild `docs/reference_lodge_temple.webp`. Code: `src/engine/builders/templeBuilder.ts`, Eintrag in `buildingRegistry.ts`, Zugänge auf allen vier Seiten in `AdjacencyResolver.ts` (`oculus_sanctuary: 15`). Ohne Figuren und Sitzplätze. Es ersetzt den kurz ausprobierten „Tempel der Stille“ (`dream_temple`), der nie in einem echten Spielstand stand.

- **Sockel:** drei quadratische Stufen aus mattem Pfirsichstein mit Reliefplatten und kleinen Rautenintarsien, vier Freitreppen an den Achsen und Pflanzkübel an den Ecken.
- **Pyramide:** ein Trapez mit kreisrundem Loch (`shape.holes`), extrudiert und zur Spitze hin verjüngt, das ergibt eine vierseitige Pyramide mit Tunnel. Dazu ein Rahmen um beide Öffnungen, ein Goldband und ein heller Deckstein. Der Tunnel ist mit einem Zylinder ausgekleidet, der genauso verjüngt ist. Er leuchtet unbeleuchtet türkis und wird an den Öffnungen golden, mit einem langsamen Wirbel. Nachts wird er etwas heller, aber nur knapp bis zur Bloom-Schwelle.
- **Kugel:** schwebt vorne in der Öffnung, atmet langsam (auf und ab, Leuchtkraft). Mittig im Tunnel wäre sie aus der schrägen Spielkamera verdeckt; zum Zurücksetzen `sphereZ` auf 0.
- **Varianten per Klick:**
  1. Türkis-goldene Kugel, Pfirsichstein.
  2. Korallenrosa Kugel, etwas höher schwebend, mit vier größeren Begleitkugeln über dem Graben.
  3. Perlmuttweiße, schillernde Kugel in einem langsam drehenden Goldring.
- **Ringsum:**
  - ein Säulengang aus vier Bogenreihen, an den Achsen offen
  - an jeder Öffnung zwei schlanke Obelisken
  - Zypressen zwischen Säulengang und Graben sowie an den Außenecken
  - ein spiegelnder Wassergraben mit Steinkanten und vier kleinen Bogenbrücken
- **Atmosphäre:** sechs Nebelschwaden ziehen langsam über den Graben, und zehn winzige Lichtkugeln schweben darüber.
- **Leistung:** Statische Teile werden pro Material mit dem `StaticGeometryBatcher` zusammengefasst (Schatten an). Einzeln bleiben nur Wasser, Tunnel, Kugel, Ring, Kugeln und Nebel.

Rückgängig: den Eintrag `oculus_sanctuary` in `buildingRegistry.ts` und `AdjacencyResolver.ts` entfernen und `templeBuilder.ts` löschen.

## 18. Achterbahn als schwebende Pastell-Monorail (Surreal-Test)

Datei: `src/engine/builders/surreal/surrealCoaster.ts` (nur dort). Zu sehen nur, wenn „Gebäude-Redesign“ im Grafikmenü auf „Surreal-Test“ steht; auf „Original“ zeichnet weiter `buildRollerCoaster` aus `parkBuilders.ts`. Typ (`park_coaster`), Größe (4×3), Drehung und Spielstände bleiben gleich, nur das 3D-Bild wechselt.

- **Schiene:** statt rotem Stahlgerüst mit Stützen eine einzige glatte Lackschiene, die ohne jede Stütze in der Luft hängt. Auf ihrem Rücken läuft ein schmaler, leicht leuchtender Gleitstreifen. Die Strecke folgt der alten Runde mit zwei sanften Hügeln (Gipfel je nach Seed 2,05–2,41), etwas weicher geschwungen und in den Kurven leicht nach innen geneigt.
- **Farben je Seed:** Korallenschiene mit mintfarbenem Streifen, Mintschiene mit korallenem Streifen oder Perlmuttschiene mit korallenen Kapseln. Die Ringe wechseln immer zwischen Koralle und Mint.
- **Ringe:** sechs schwebende Leuchtringe auf der Strecke, ein feinerer Ring hinter dem Gipfel und ein Tor-Ring direkt vor der Station, durch den der Zug abfährt. Ein langsames Lichtwogen läuft durch alle Ringe (im Shader über die Position, ohne eigene Animation).
- **Kapseln:** drei perlmuttfarbene bzw. lackierte Lichtkapseln mit fliederfarbenem Sitz, einem Leuchtband darunter (wie ein Schwebelicht) und einem kleinen Halo am Heck; die vordere hat ein Bugleuchten. Sie schweben ein paar Millimeter über der Schiene und atmen leicht auf und ab.
- **Station:** ein cremefarbenes, schwebendes Oval am Südrand mit leuchtendem Rand, drei Lichtperlen darunter und zwei schlanken Leuchtpfosten. Der Zug hält dort wie beim Original.
- **Träumer:** dieselbe Station und Taktung wie beim Original (9 s Halt, davon 6,5 s Einstieg, dann eine Runde). Jede Kapsel hat einen Sitz mit `pose: 'ride'` und `gate`, die Fahrgäste gehen zur wartenden Kapsel, sitzen während der Runde darin (mit `RIDER_SCALE`, neigen sich mit) und steigen nach der Rückkehr aus.
- **Licht:** Ringe, Streifen und Perlen nutzen ein eigenes Leuchtmaterial, das tagsüber nur schwach glimmt und nachts über `dreamFxUniforms.uGlow` heller wird, wie die Kapellenfenster. Es bleibt knapp unter der nächtlichen Bloom-Schwelle.
- **Leistung:** Alles Statische geht durch den `StaticGeometryBatcher` (vier Meshes: Schiene samt Pfosten, zwei Leuchtfarben, Station). Jede Kapsel hat vier Meshes. In der Teststadt zeigt die Draw-Call-Anzeige 491 statt 484 mit dem Original.

Rückgängig: in `surrealCoaster.ts` den Körper von `buildSurrealCoaster` wieder auf `return buildRollerCoaster(seed);` setzen (mit `import { buildRollerCoaster } from '../parkBuilders';`), oder im Grafikmenü „Gebäude-Redesign“ auf „Original“ stellen.

## 19. Karussell, Traumkapelle und Wassersäule neu (Surreal-Test)

Dateien: `src/engine/builders/surreal/surrealCarousel.ts`, `surrealChapel.ts` und `surrealWaterColumn.ts` (nur dort). Zu sehen nur, wenn „Gebäude-Redesign“ im Grafikmenü auf „Surreal-Test“ steht; auf „Original“ zeichnen weiter `buildParkCarousel` (`parkBuilders.ts`), `buildDreamChapel` (`chapelBuilder.ts`) und `buildWaterColumnMesh` (`liminalBuilders.ts`). Typen (`park_carousel`, `dream_chapel`, `water_column`), Größen, Drehung, Seeds und Spielstände bleiben gleich, nur das 3D-Bild wechselt. Alle drei Varianten kommen aus `seed % 3` (der Varianten-Klick ändert den Seed). Keine Figuren in den Modellen.

**Karussell: liminaler Säulen-Pavillon (2×2)**
- Statt Zirkusdach mit Pferden ein schlichter runder Pavillon: zwei Sockelstufen, zehn schlanke Pastellsäulen und ein offenes, dreistufiges Ringdach. Darunter läuft ein dünner Leuchtring.
- In der offenen Mitte kreisen langsam eine Kugel, ein Oktaeder und ein kleiner Edelstein; dazu ein feiner, leicht kippender Ring. Alles über `group.userData.animateRide`.
- Vier niedrige Bänke innen, je zwei Plätze (`addSeat(..., pose: 'sit')`, Blick zur Mitte). Träumer können also weiter sitzen, aber nicht mehr reiten (keine `ride`-Sitze).
- Varianten: Flieder und Creme, Koralle und Pfirsich, Himmelblau und Mint (mit anderen Farben für die schwebenden Körper).

**Traumkapelle: Echo-Monolith (2×3)**
- Statt Giebelkapelle ein hoher, fensterloser Monolith in Rosa, Pfirsich bzw. Korallenrosa auf einem dreistufigen Sockel mit Stufen zur Südseite, wie beim Original-Eingang. Er hat einen Rücksprung im oberen Teil, eine Deckplatte und feine senkrechte Rippen an allen Seiten (an der Vorderseite neben dem Portal ausgespart).
- Südseite: ein hohes Rundbogenportal mit erhabenem Rahmen, von innen warm orange leuchtend (eigener Shader, tagsüber gedämpft, nachts nur etwas heller, unter der Bloom-Schwelle), mit Schwelle, zwei kleinen Lichtpfosten und weichem Lichtfleck auf dem Vorplatz (`spillMaterial`).
- „Echo“: rechts und links je zwei niedrigere Platten, die stufenweise abfallen. Über der Spitze schweben ein dünner Ring und eine kleine Kugel.
- Stil wie `monolith_arch` und `oculus_sanctuary`. Es gibt keine Sitzplätze mehr (die Bänke im Inneren der Kapelle entfallen).

**Wassersäule: gerippter Spiegel-Leuchtturm (1×1, auf Wasser)**
- Statt Glasröhre mit Wolke ein schlanker Turm wie der Spire-Turm: Fuß im Wasser, drei gerippte Abschnitte aus gestapelten Ringen (je schlanker) mit roségoldenen Spiegelringen dazwischen, Galerie mit Geländer, Laterne und Nadel.
- An der Spitze schwebt eine warm leuchtende Kugel mit leichtem Auf und Ab. Sie dreht sich langsam (Bänder im Shader machen es sichtbar) und trägt zwei dünne, dazu quer drehende Ringe. Dazu ein warmer Schein auf dem Wasser.
- Varianten: Rosa (2,6 hoch), Flieder (2,8), Lachs (3,0), mit leicht verschiedener Kugelfarbe.

**Licht und Leistung (alle drei):** Eigene Leucht-Materialien lesen `dreamFxUniforms.uGlow` wie die Kapellenfenster (schwach am Tag, nachts sanft stärker). Statisches geht durch den `StaticGeometryBatcher` und wird pro Material zusammengefasst; einzeln bleiben nur die bewegten Teile und die Leuchtflächen. Nachtlicht je Gebäude wie bei den Originalen.

Rückgängig: in den drei Dateien den Körper der Funktion wieder durch `return buildParkCarousel(seed);`, `return buildDreamChapel(seed);` bzw. `return buildWaterColumnMesh(seed);` ersetzen (mit dem jeweiligen Import aus `../parkBuilders`, `../chapelBuilder`, `../liminalBuilders`). Schneller: im Grafikmenü „Gebäude-Redesign“ auf „Original“ stellen.

## 20. Gebäude-Redesign-Umschalter und Traum-Standard

- **Umschalter:** Im Atmosphäre-Panel gibt es den Knopf „Gebäude-Redesign: Surreal-Test / Original“, Standard ist Surreal-Test. Er ist eine Grafikoption (`surrealRedesign` in `DEFAULT_GRAPHICS_OPTIONS`, gespeichert in `dreamcore_graphics_v1`). Welche Typen anders gezeichnet werden, steht in `src/engine/redesigns.ts`. `SceneManager` holt jeden Builder über `meshBuilder(def)` und nimmt den Modus in den Neubau-Schlüssel auf. Spielstand, Typen, Positionen und Seeds bleiben unberührt, die Original-Builder auch.
- **Bodennebel** ist jetzt standardmäßig an (`App.vue`, `storedGraphics.mist ?? true`). Wer ihn schon einmal umgeschaltet hat, behält seine Einstellung. Bloom, Traumfarben, Lichtstrahlen und die goldene Stunde waren schon Standard.

Der Schalter selbst steht inzwischen in `src/engine/surrealFlag.ts` (`surrealMode()`), ohne eigene Importe, damit Builder ihn lesen können, ohne einen Import-Kreis über `redesigns.ts` zu bilden. `redesigns.ts` reicht ihn nur weiter.

Rückgängig: in `surrealFlag.ts` `let surreal = false` setzen, oder die Einträge aus `REDESIGNS` nehmen. Für den Nebel `?? false` zurücksetzen.

## 21. Mystisches Riesenrad und Teetassen (Surreal-Test)

Gemeinsame Bausteine in `src/engine/builders/surreal/mysticKit.ts`:
- der matte Pastellputz der Stadt
- gerippte Schäfte wie beim Spire-Turm
- mattes Gold und getöntes Glas (Deckkraft 0.45, leicht schimmernd)
- ruhige Lichter mit Emissive 1.25
- drei gedämpfte Paletten: Rosé, Flieder, Pfirsich (Variante per Klick)

- **„Mondrad“** (`surrealFerrisWheel.ts`, für `park_ferris_wheel` und `park_ferris_wheel_large`): Größe, Achse, Gondelzahl und Sitzplätze sind wie beim Original.
  - Ein breiter, flacher Steinkranz mit Goldkanten.
  - Goldene Speichen und ein Lichterkranz.
  - In der Nabe ein Mond, der langsam atmet und nachts etwas heller wird.
  - Gehalten wird das Rad von zwei gerippten Türmen vor und hinter dem Rad, statt von A-Böcken.
  - Die Gondeln sind Glaskugeln mit Goldring, in denen man die Träumer stehen sieht.
  - Statt Laternen kleine gerippte Obelisken an den Ecken des Podests.
  - Es dreht sich etwas langsamer (0.08 bzw. 0.11 statt 0.1 bzw. 0.14).
- **„Mondschalen“** (`surrealTeacups.ts`, für `park_teacups`): gleicher Fahrzyklus, gleiche Sitzplätze und gleiches Einsteigen.
  - Auf einem Steinpodest mit Goldkante und 16 kleinen Lichtern dreht sich ein heller Boden mit Goldringen und fünf Goldstrahlen.
  - Statt Tassen fünf breite Pastellschalen, die leicht über dem Boden schweben und wippen.
  - In der Mitte schwebt ein Kristall (Oktaeder) über einem gerippten Sockel, ein schräger Goldring kreist um ihn.
  - Gerippte Obelisken in den Ecken.
- `rideCycle` in `flatRideBuilders.ts` ist dafür jetzt exportiert. Sonst ist dort nichts geändert.

Rückgängig: die drei Einträge `park_ferris_wheel`, `park_ferris_wheel_large` und `park_teacups` aus `REDESIGNS` in `redesigns.ts` nehmen.

## 22. Tempel-Vorschläge A und B (neu, 3×3)

Zwei einfachere Tempel, die die Formensprache des Spire-Turms aufnehmen (`src/engine/builders/templeProposals.ts`). Sie stehen unter „Dekorationen“ und sind neue Typen, an bestehenden ändert sich nichts. Varianten per Klick: Rosa, Lachs und ein sanftes Aprikose (`0xf4bc9a`, weil `PASTEL.apricot` auf dem Ring zu orange wirkte). Beide stehen auf einem cremefarbenen Sockel mit Rippenband und vier schlanken Eckspitzen wie die Spire.

- **A „Rippen-Pyramide“** (`rib_pyramid`, Eingang Süden):
  - Eine Pyramide aus 22 gestapelten quadratischen Trommeln mit hellen Rippen.
  - Eine goldene Spitze.
  - Vorne ein kleines, zur Schräge geneigtes rundes Portal, das innen warm orange glüht (wie der Monolith-Bogen), mit Goldrahmen.
  - Davor schwebt eine Kugel, die langsam atmet.
  - Vorne eine Treppe.
- **B „Säulenrund“** (`pillar_rotunda`, Zugang von allen Seiten):
  - Eine runde Plattform mit Goldringen.
  - Sechs gerippte Säulen tragen einen flachen Ring.
  - In der Mitte schwebt eine Kugel mit kreisendem Goldring über einem gerippten Sockel.
  - Sechs Steinbänke mit je zwei Sitzplätzen, auf die sich die Träumer zur Mitte gewandt setzen.
  - Auf jeder Seite eine kurze Treppe.

Rückgängig: die Einträge `rib_pyramid` und `pillar_rotunda` in `buildingRegistry.ts` und `AdjacencyResolver.ts` entfernen und `templeProposals.ts` löschen.

## 23. Zweite Runde Surreal-Test: Portalbahn-Stil für alle, Karussell und Kettenkarussell neu, Wassersäule und Leuchtturm getrennt

Die Portalbahn (Abschnitt 18) ist die Vorlage für alle anderen Redesigns.
- **Gemeinsamer Baukasten:** Ihr Satinlack (`satin`), ihr ruhiges Licht (`calmGlow`: tags nur ein Glimmen, nachts über `uGlow` tiefer, knapp unter der Bloom-Schwelle) und ihr Portalschleier (`veilMaterial`) liegen jetzt in `src/engine/builders/surreal/mysticKit.ts`. `surrealCoaster.ts` holt sie von dort und sieht unverändert aus.
- **Gleiche Lichter überall:** `mysticGlow` ist jetzt dasselbe ruhige Licht. Dadurch leuchten die kleinen Lichter von Mondrad, Mondschalen und Obelisken tagsüber schwächer als in Abschnitt 21 und nachts wie bei der Portalbahn. Rückgängig: in `mysticKit.ts` `mysticGlow` wieder als festes `MeshStandardMaterial` mit `emissiveIntensity: 1.25` anlegen.

**Karussell „Sternenkarussell“** (`surrealCarousel.ts`, ersetzt den Säulen-Pavillon aus Abschnitt 19): wieder klar ein Karussell, mit derselben Größe und Bewegung wie das Original und denselben Sitzplätzen.
- Glattes Kegeldach aus Satinlack in der Variantenfarbe (Rosé, Flieder, Pfirsich) mit zwölf feinen Goldgraten.
- Darunter ein heller Lackfries mit Goldkanten, 24 Lichtern und kleinen Goldtropfen.
- Gerippte Mittelsäule wie beim Spire-Turm.
- Acht Perlmuttpferde mit goldenem Sattel an Goldstangen, die auf und ab gehen. `buildHorse` in `parkBuilders.ts` ist dafür exportiert, sonst ist dort nichts geändert.
- Vier goldene Mondsicheln zum Sitzen.
- Auf der Spitze ein kleines aufrechtes Portal mit Schleier und einem schwebenden Licht darüber.
- Ein Steinpodest mit Goldrand und Lichtern am Fuß.
- Statt Sitzbänken wieder Reitplätze wie im Original.

**Kettenkarussell „Schwebeschaukel“** (`surrealSwingRide.ts`, neu im Umschalter für `park_swing_ride`): gleicher Fahrzyklus, gleiche Sitzplätze, gleiches Einsteigen.
- Ein gerippter Turm auf einem Steinpodest.
- Die Krone ist ein flach liegendes Portal (Steinring, Goldrand, innerer Lichtring) unter einem Satindach mit Goldgraten, darüber schwebt ein Licht.
- Statt Sesseln kleine Glaskugeln mit goldener Schale an feinen Goldketten, die beim Fahren nach außen fliegen.
- Gerippte Obelisken in den Ecken.

**Wassersäule** (Surreal-Test): wieder die alte Glasröhre mit aufsteigendem Wasser, aber ohne die Wolke oben. Stattdessen schließt ein Ring in der Zierfarbe das Glas ab. Dafür gibt es `buildPlainWaterColumn` in `liminalBuilders.ts`; `buildWaterColumnMesh` (mit Wolke, für „Original“) bleibt gleich.

**Spiegel-Leuchtturm** (neu, `mirror_lighthouse`, Wasser, 1×1, unter „Wasser“): Der gerippte Leuchtturm aus Abschnitt 19 ist jetzt ein eigenes Bauwerk. Die Datei ist von `surreal/surrealWaterColumn.ts` nach `builders/lighthouseBuilder.ts` umgezogen und heißt dort `buildMirrorLighthouse`. Er macht beim Bauen das Wassergeräusch wie die Wassersäule.

**Traumkapelle:** bleibt vorerst wie in Abschnitt 19.

Rückgängig:
- Karussell bzw. Kettenkarussell: `park_carousel` bzw. `park_swing_ride` aus `REDESIGNS` in `redesigns.ts` nehmen.
- Wassersäule mit Wolke auch im Surreal-Test: den Eintrag `water_column` dort entfernen.
- Leuchtturm: den Eintrag `mirror_lighthouse` in `buildingRegistry.ts` und `AudioManager.ts` entfernen und `lighthouseBuilder.ts` löschen.

## 24. Fremde Farben an die warme Pastellpalette angeglichen (nur Surreal-Test)

Einzelne Elemente in Mint, Teal, Navy, Dunkelbraun und Signalrot haben im Surreal-Test jetzt Pfirsich, Rosé, Creme und helles Gold. Die Builder fragen dafür `surrealMode()` ab; beim Umschalten wird alles neu gebaut. „Original“ benutzt weiter genau die alten Werte. Geändert sind nur Farben, keine Formen, Animationen, Sitzplätze, Rutschbahnen oder Gleisverläufe (einzige Ausnahme: Dach und Sitzhöhe der offenen Zugwagen, siehe „Zug“). Alle alten Farben bleiben in benannten `ORIGINAL_…`-Konstanten neben den `SURREAL_…`-Werten (Liste am Ende), damit die Originale später sauber in eigene Dateien umziehen können.

Die Listen sind alt → neu in derselben Reihenfolge, damit jedes Bauwerk seine Variante behält.

**Laternenpavillon** (`dreamLandmarks.ts`, neu `SURREAL_PAVILION_COLORS`): betrifft Walmdach und Säulen.
- `0x6daaa1` (Teal) → `0xf7bba0` (helles Pfirsich).
- `0xab87b7` und `0xd88787` bleiben.

**Bahngleise** (`railBuilders.ts`; gilt auch im Bahnhof und am Bahnübergang):

| Teil | Original | Surreal-Test |
|---|---|---|
| Schotterbett | `0x90878d` | `0xcdb9b8` |
| Schwellen (auch der Übergang hinter dem Bahnsteig) | `0x74625d` | `0xb99297` |
| Schienen | `0x777180` | `0xf2cfb4` |
| Prellbock | `0x8b625d` | `0xd59a9e` |

**Zug** (`railBuilders.ts`, alle drei Wagen samt Kupplungen):

| Teil | Original | Surreal-Test |
|---|---|---|
| Variante 1: Wagenkasten, Dach | `0x576a63`, `0x87938b` | `0xffc4cb`, `0xfff3e4` |
| Variante 2 | `0x625e70`, `0x99909e` | `0xfff1de`, `0xfac9c6` |
| Variante 3 | `0x705952`, `0x9b827a` | `0xffbfa6`, `0xfff1df` |
| Fahrgestell, Räder, Kupplungen | `0x443f49` | `0xd5a5a6` |
| Boden und Bänke | `0xa68569` | `0xe8c6ab` |
| Zierstreifen | `0xb69b72` | `0xe2a78f` |

Die warmen Fenster und die kleinen Zuglichter bleiben. Die Träumer bleiben in den offenen Wagen sichtbar.

Köpfe durchs Dach (nur Surreal-Test): Bisher ragten die Köpfe der Fahrgäste durch das Dach der beiden offenen Wagen. Das Dach liegt dort jetzt bei `0.315` statt `0.281`, die Sitze bei `0.086` statt `0.096`. Höher darf das Dach nicht, sonst stößt es an den Zackenrand des kleinen Bahnhofsdachs. Aus dem üblichen Blickwinkel verdeckt die Dachkante jetzt den oberen Teil der Köpfe. Der Triebwagen bleibt gleich. „Original“ ist unverändert (dort ragen die Köpfe weiter durch).

**Parkzaun** (`parkGateBuilders.ts`; die cremefarbenen Pfosten `0xffe6bc` bleiben):
- Sockel und Pfostenkugeln: `0xb7a6eb` (Flieder) → `0xe9cb92` (helles Gold).
- Querstangen: `0xf0a6c8` → `0xffd9d4` (sehr helles Rosé).
- Kügelchen auf den Stäben: `0xf0a6c8` → `0xeeadb8`.

**Park-Eingangstor** (`parkGateBuilders.ts`, neu `SURREAL_ENTRANCE_PALETTES`; je Variante Häuschen, Dach und Ringe, Schriftband):

| Variante | Original | Surreal-Test |
|---|---|---|
| 1 | `0xf0a6c8`, `0x74c9c4`, `0x4a4a8a` | `0xf3a7bb`, `0xf7bba0`, `0xcf8796` |
| 2 | `0x8fd6d0`, `0xe981b9`, `0x5a4684` | `0xf7b49d`, `0xeaa3b4`, `0xc98a86` |
| 3 | `0xffc08a`, `0xb7a6eb`, `0x3d5a86` | `0xffc9a0`, `0xf3a7bb`, `0xc57f94` |

- Sockel der Häuschen und Torsäulen: `0x33396b` (Navy) → `0xe9cb92`.
- Die beiden Bögen am Schriftband: `0xffe6bc` → `0xe9cb92`.

**Wasserrutschen und altes Parktor** (`parkBuilders.ts`, neu `SURREAL_RIDE_PALETTES`; betrifft Rutschenkanal, Rutschenröhre, Rutschturm, beide Zielbecken, Wendelrutsche, Wellenrutschen und `park_gate`):

| Variante | Original | Surreal-Test |
|---|---|---|
| 1 | `0xe75d50`, `0x74c9c4`, `0xffa43e` | `0xf7ae98`, `0xf3a7bb`, `0xffcdab` |
| 2 | `0xe981b9`, `0x33396b`, `0x74c9c4` | `0xf3a7bb`, `0xd98f98`, `0xf7b49d` |
| 3 | `0xffa43e`, `0xb7a6eb`, `0xe75d50` | `0xffc2a4`, `0xeaa3b4`, `0xf1a39a` |

- Stützen, Leitern, Turmsockel und Beckenwand der Rutschen: `0x33396b` → `0xf1dacd`.
- Glasdeckel der Rutschenröhre: `0x82c9de` → `0xf8c3b4`.
- Sockel des alten Parktors: `0x33396b` → `0xe9cb92`.
- Das Wasser bleibt gleich. Die alte Achterbahn in derselben Datei nutzt weiter die alten Farben (im Surreal-Test steht dort die Portalbahn).

**Sprungturm** (`poolBuilders.ts`):

| Teil | Original | Surreal-Test |
|---|---|---|
| Turm | `0x74c9c4`, `0xe981b9`, `0xb7a6eb` | `0xf7bba0`, `0xf3a7bb`, `0xf5cda6` |
| Sprungbretter und Wimpel | `0xe75d50`, `0xffa43e`, `0xe75d50` | `0xe99c9c`, `0xf2b48c`, `0xe995a8` |
| Geländer und Leiter | Chrom (`chromeMaterial`) | Pastell `0xf1d9b4` |

**Monolith-Bogen** (`buildingBuilders.ts`, neu `SURREAL_ARCH_COLORS`): `0xf3a7bb`, `0xf1907e`, `0xe98fae`, `0xf7b49d` → `0xf3b4c2`, `0xf6bfa9`, `0xeeaaba`, `0xf8c9b5`. Das warm leuchtende Portal bleibt.

**Konstanten** (Original / Surreal-Test):

| Datei | Original | Surreal-Test |
|---|---|---|
| `dreamLandmarks.ts` | `ORIGINAL_PAVILION_COLORS` | `SURREAL_PAVILION_COLORS` |
| `railBuilders.ts` | `ORIGINAL_BALLAST_COLOR` | `SURREAL_BALLAST_COLOR` |
| | `ORIGINAL_SLEEPER_COLOR` | `SURREAL_SLEEPER_COLOR` |
| | `ORIGINAL_RAIL_COLOR` | `SURREAL_RAIL_COLOR` |
| | `ORIGINAL_BUFFER_STOP_COLOR` | `SURREAL_BUFFER_STOP_COLOR` |
| | `ORIGINAL_TRAIN_PALETTES` | `SURREAL_TRAIN_PALETTES` |
| | `ORIGINAL_TRAIN_METAL_COLOR` | `SURREAL_TRAIN_METAL_COLOR` |
| | `ORIGINAL_TRAIN_WOOD_COLOR` | `SURREAL_TRAIN_WOOD_COLOR` |
| | `ORIGINAL_TRAIN_TRIM_COLOR` | `SURREAL_TRAIN_TRIM_COLOR` |
| | `ORIGINAL_TRAIN_ROOF_Y` | `SURREAL_TRAIN_ROOF_Y` |
| | `ORIGINAL_TRAIN_SEAT_Y` | `SURREAL_TRAIN_SEAT_Y` |
| `parkGateBuilders.ts` | `ORIGINAL_FENCE_TRIM_COLOR` | `SURREAL_FENCE_TRIM_COLOR` |
| | `ORIGINAL_FENCE_RAIL_COLOR` | `SURREAL_FENCE_RAIL_COLOR` |
| | `ORIGINAL_FENCE_KNOB_COLOR` | `SURREAL_FENCE_KNOB_COLOR` |
| | `ORIGINAL_ENTRANCE_PALETTES` | `SURREAL_ENTRANCE_PALETTES` |
| | `ORIGINAL_ENTRANCE_BASE_COLOR` | `SURREAL_ENTRANCE_BASE_COLOR` |
| | `ORIGINAL_ENTRANCE_EDGE_COLOR` | `SURREAL_ENTRANCE_EDGE_COLOR` |
| `parkBuilders.ts` | `ORIGINAL_RIDE_PALETTES` | `SURREAL_RIDE_PALETTES` |
| | `ORIGINAL_SUPPORT_COLOR` | `SURREAL_SUPPORT_COLOR` |
| | `ORIGINAL_TUBE_GLASS_COLOR` | `SURREAL_TUBE_GLASS_COLOR` |
| | `ORIGINAL_GATE_BASE_COLOR` | `SURREAL_GATE_BASE_COLOR` |
| `poolBuilders.ts` | `ORIGINAL_TOWER_COLORS` | `SURREAL_TOWER_COLORS` |
| | `ORIGINAL_BOARD_COLORS` | `SURREAL_BOARD_COLORS` |
| | `chromeMaterial()` | `SURREAL_RAILING_COLOR` |
| `buildingBuilders.ts` | `ORIGINAL_ARCH_COLORS` | `SURREAL_ARCH_COLORS` |

`ORIGINAL_RIDE_PALETTES` ist aus den Farbkonstanten am Dateianfang (`CORAL`, `AQUA` usw.) gebaut und wird auch von der alten Achterbahn benutzt; `ORIGINAL_ENTRANCE_EDGE_COLOR` ist `CREAM`. Beim Umzug gehören diese Grundfarben mit.

Rückgängig: „Original“ im HUD zeigt die alten Farben sofort. Dauerhaft auch für den Surreal-Test: an den Abfragen dieses Abschnitts immer die `ORIGINAL_…`-Konstante nehmen und die `SURREAL_…`-Werte entfernen. Andere Abschnitte nutzen `surrealMode()` in denselben Dateien teilweise auch, deshalb nicht pauschal alle Abfragen löschen.

## 25. Ruhigere Lichter und Perle (Surreal-Test)

Damit die Stadt ruhiger wirkt, sind die hellsten Stellen gedämpft. Das gilt **nur im „Surreal-Test“**; mit „Original“ sieht alles aus wie vorher. Der HUD-Knopf schaltet sofort um. Die Punktlichter am Boden (`nightLightOffset`), der Bloom und die Fensterlichter sind unverändert.

**Gemeinsame Kurve** (die der Portalbahn, `calmGlow`): `s = smoothstep(0.12, 0.6, uGlow)`. Am Tag (`uGlow` 0,1) ist `s` 0, morgens (0,3) rund 0,32, ab der Goldenen Stunde fast 1.

**Umschalter:** `dreamFxUniforms.uSurreal` in `buildingBuilders.ts` liest `surrealMode()`. `redesigns.ts` ist dafür nicht geändert.

**a) Laternen und Leuchtkugeln** (`calmInSurreal` in `buildingBuilders.ts`), für `sharedLampMaterial` (Laternenköpfe, Poller, Lichtleisten) und alle `orbMaterial`-Farben (Schwebekugel, Pfadkugeln, Schilder und andere Leuchtteile):
- Eigenleuchten: Lichtfarbe × (0,2 + s × 0,72) × 0,92, also 0,18 am Tag bis 0,85 nachts. Original: Lampen 0,6 + 2,8 × `uGlow`, Kugeln 3,2 × (0,55 + 0,6 × `uGlow`).
- Grundfarbe: × mix(Weiß, Lichtfarbe, 0,5) × 0,75. Aus Weiß wird Champagner bzw. Pfirsich oder Rosé.
- Nachts bleibt das unter der Bloom-Schwelle: die Kugeln und Laternen haben keinen Lichthof mehr.

**b) Treibende Lichter in der Luft** (16 Stück, `AtmosphereParticles.ts`), die am Tag am stärksten weiß glühten:
- Deckkraft 0,3 + 0,55 × s (Original: deckend). Dafür `transparent` an und `depthWrite` aus.
- Farbe × (0,9 + 0,25 × s), ohne Pulsieren der Helligkeit (Original: × (1,4 + 2,2 × `uGlow` × Puls)). Die Größe pulsiert weiter.

**c) Versunkene Perle** (`pearlMaterial` in `liminalBuilders.ts`):
- Grundfarbe × mix((0,74 / 0,58 / 0,54), (0,92 / 0,80 / 0,78), s): am Tag Rosé, nachts hell Champagner-Rosé.
- Seifenblasen-Schimmer: zu 70 % mit (1,0 / 0,72 / 0,62) getönt, Stärke × mix(0,35, 0,65, s).
- Der Programm-Schlüssel heißt jetzt `dream-pearl-film-v2` (ändert am Aussehen nichts).

Rückgängig:
- Laternen: die Zeile `calmInSurreal(sharedLampMaterial);` löschen.
- Leuchtkugeln: in `orbMaterial` die Zeile `calmInSurreal(mat);` löschen.
- Treibende Lichter: in `AtmosphereParticles.ts` `const calm = surrealMode();` durch `const calm = false;` ersetzen.
- Perle: in `liminalBuilders.ts` den Block `if (uSurreal > 0.5) { … }` löschen.

**Original-Werte als Konstanten** (für später, wenn der Umschalter entfällt und die Original-Varianten in eigene Dateien wandern; die Werte sind unverändert):
- `buildingBuilders.ts` (exportiert, `SceneManager.ts` nutzt die Tagesverlauf-Werte): `ORIGINAL_LAMP_COLOR`, `ORIGINAL_LAMP_EMISSIVE`, `ORIGINAL_LAMP_EMISSIVE_INTENSITY`, `ORIGINAL_LAMP_GLOW`, `ORIGINAL_ORB_COLOR`, `ORIGINAL_ORB_EMISSIVE_INTENSITY`, `ORIGINAL_ORB_GLOW`. Die Lichtfarbe der Kugeln kommt wie bisher vom Aufrufer.
- `liminalBuilders.ts`: `ORIGINAL_PEARL_COLOR`, `ORIGINAL_PEARL_FILM`.
- `AtmosphereParticles.ts`: `ORIGINAL_DRIFT_ORB_TRANSPARENT`, `ORIGINAL_DRIFT_ORB_OPACITY`, `ORIGINAL_DRIFT_ORB_BRIGHTNESS`, `ORIGINAL_DRIFT_ORB_GLOW_BOOST`.

## 26. Ruhigere Häuser: alte Hausfarben, warme Reihen, weniger Dachteile (Surreal-Test)

Gilt **nur im „Surreal-Test“** (`surrealMode()` aus `src/engine/redesigns.ts`); mit „Original“ sieht alles aus wie vorher. Der HUD-Knopf „Gebäude-Redesign“ baut alle Gebäude neu auf. Geometrie, Türen, Fenster, Sitzplätze, Tooltips und Nachtlichter (`nightLightOffset`) bleiben; die Zufallszahlen werden in beiden Modi gleich oft gezogen, damit Außentreppen und Fassaden an derselben Stelle bleiben.

### 26a. Hausfarben (`houseModuleBuilder.ts`)

| Was | Original | Surreal-Test |
|---|---|---|
| Einzelhäuser und kleine Ensembles (`wallColors()`) | `WALL_COLORS` = alte acht + Himmelblau `0x95c3ec`, Fliederblau `0xa3aef0`, Aqua `0x8fd6d0` | `OLD_WALL_COLORS`: Mint, Senf, Pfirsich, Rosa, Flieder, Koralle, Lachs, Rosé (Werte siehe 6a2) |
| Ungleiches Geschoss in kleinen Ensembles (`altWall`, etwa jedes 9. Geschoss) | ein anderer Palettenton | keins, das Geschoss hat die Hausfarbe |
| Häuserreihen ab 3 Häusern (`ensembleWallColor` mit Slot) | 4 alte + 3 neue Familien | `CALM_WALL_FAMILIES` (unten) |

Die Reihen-Familien sind das, was im Stadtbild als gelbe, grüne, türkise, blaue und rote Bänder entlang der Erdgeschosse auffiel: jedes Modul einer Reihe trägt einen anderen Familienton. Im Surreal-Test stammen sie aus einer warmen Familie, 25 % Richtung Creme genommen:

| Ton | Wert | Herkunft |
|---|---|---|
| Pfirsich weich `SOFT_PEACH` | `0xf5bc98` | Pfirsich `0xf5ad84` 25 % Richtung Creme |
| Rosa weich `SOFT_PINK` | `0xf4b8c2` | Rosa `0xf3a7bb` |
| Lachs weich `SOFT_SALMON` | `0xf7c1ab` | Lachs `0xf7b49d` |
| Aprikose weich `SOFT_APRICOT` | `0xf7b683` | Aprikose `0xf8a467` |
| Warmes Creme `WARM_CREAM` | `0xf4dcc6` | neu |
| Gedämpftes Salbei `MUTED_SAGE` | `0xc3ceb4` | neu, nur in einer Familie |

Familien (je Slot 0–3): `[Pfirsich, Rosa, Aprikose, Creme]`, `[Lachs, Rosa, Creme, Aprikose]`, `[Rosa, Pfirsich, Salbei, Lachs]`, `[Aprikose, Lachs, Rosa, Creme]` (alle „weich“).

Läden und Penthouses, die mit einem Haus verschmelzen, übernehmen den Hauston wie bisher (`hostTone` aus dem `AdjacencyResolver`, der `wallColors()` und `ensembleWallColor` aufruft). Ein per Klick umgefärbtes Haus wählt im Surreal-Test aus den alten acht Tönen.

### 26b. Akzente und Ladenfronten (warme Bandfamilie `CALM_BANDS`, exportiert aus `houseModuleBuilder.ts`)

| Name | Wert |
|---|---|
| `cream` | `0xf6ead6` (= `PASTEL.cream`) |
| `blush` | `0xecbcc3` |
| `peach` | `0xf3c6ab` |
| `apricot` | `0xf2cb9f` |
| `sage` | `0xbfcab2` |
| `dustyRose` (Rahmen) | `0xcf9fa3` |
| `taupe` (Rahmen) | `0xc2a491` |

**Haus-Akzent** (Haustür, Wandfeld der „blinden“ Fassade, Tür ins Nichts): Original `ORIGINAL_ACCENTS` = Creme, Creme, Koralle, Flieder, Senf, Rosé; Surreal `CALM_ACCENTS` = Creme, Creme, blush, peach, apricot.

**Läden** (`shopModuleBuilder.ts`, `themesNow()` liefert im Surreal-Test einmalig gebaute ruhige Themen, sonst `THEMES`):

| Teil | Original | Surreal-Test |
|---|---|---|
| Café Rahmen | `0x6b3f3c` | `0xcf9fa3` |
| Café Markise, Stuhlsitze | `0xcd6872` | `0xecbcc3` (Streifen weiter Elfenbein `0xf5dfb9`) |
| Blumenladen Wand | `0xe5f1e4` | `0xf1efe3` |
| Blumenladen Sprossen, Rahmen | `0x4f8f73` | `0xa7b39b` |
| Blumenladen Markise | `0x63ac8d` | `0xbfcab2` |
| Kiosk Wand | `0xd7dcf3` | `0xf5e3d4` |
| Kiosk Rahmen | `0x3d4a7a` | `0xc2a491` |
| Kiosk Markise, Werbetafel | `0x637cba` | `0xf2cb9f` |
| Kiosk Schild-, Kühlschrank- und Tafelleuchten | `0xa6e7dc` | `0xffd4b2` |
| Kiosk Nachtlichtfarbe | `0xb7e6dc` | `0xffcfa6` |
| Kiosk Rollladen | `0x9aa0b8` | `0xd2c0b5` |
| Blendenband oben an jedem Laden-Geschoss (0,066 hoch, ohne Haus) | Rahmenfarbe | Markisenfarbe (pastell) |
| Schildplatte am Geschäftshaus (0,34 × 0,05) | Rahmenfarbe | Markisenfarbe |

Café-, Blumen- und Kiosk-Waren, Tische, Kreidetafel und Metallstühle sind unverändert. Wände verschmolzener Läden haben ohnehin den Hauston.

### 26c. Dachteile

Zweite Runde nach Rückmeldung: Korall-Sonnenschirme und Terrakotta-Kübel passen zur warmen Palette und sind zurück, aber je Dach nur einer. Störend waren die **dunklen** Teile (schwarze Rohre, dunkle runde Luken) und **kühle** Teile (Mint-Kugeln, blauer Teich).

**Hausmodul** (`houseModuleBuilder.ts`), Material `roofTone = houseWallMaterial(Hauston, 0.45)` (Hauswand 45 % Richtung Creme):

| Teil | Original | Surreal-Test |
|---|---|---|
| Dachkante (Brüstungslippe) | Akzentfarbe (u. a. Koralle, Senf, Rosé) | `roofTone` |
| Terrassengeländer | Handlauf + 4 Pfosten (`ORIGINAL_RAIL_POSTS` = −0,42 / −0,14 / 0,14 / 0,42) | Handlauf + 2 Pfosten (`CALM_RAIL_POSTS` = −0,42 / 0,42) |
| Terrasse | Wurf > 0,45: Korall-Schirm mit Creme-Stuhl (`terraceParasol`), sonst Pfirsich-Kübel 0,16 × 0,08 (`terracePlanter`) | genauso, also genau ein Teil je Terrasse |
| Flachdach, Wurf < 0,22 / < 0,1 | Wassertank in Akzentfarbe, r 0,1, h 0,18, Creme-Deckel | Wurf < 0,1: Tank in `roofTone`, r 0,09, h 0,12, Creme-Deckel r 0,1 |
| Flachdach, Oberlicht | Wurf 0,22–0,42: Creme-Kasten 0,22 × 0,07 × 0,16 mit **dunklem** Fensterglas | Wurf 0,1–0,18: Kasten 0,22 × 0,06 × 0,16 in `roofTone`, Deckel hell `CALM_HATCH` = `0xd8c6b2` (leuchtet nachts nicht) |
| Flachdach, warmes Teil | – | Wurf 0,18–0,25: Korall-Schirm mit Stuhl (fest bei 0,08 / −0,06); Wurf 0,25–0,3: Pfirsich-Kübel |
| Flachdach sonst | leer | leer (etwa 70 % der Module) |
| Dachgarten (2×2-Block) | Teich `0x8fd3e0` (`ORIGINAL_ROOF_POND`), Pfirsich-Kübel mit Rosa- und mit **Mint**-Kugel, Stange, Korall-Schirm | Rasenbeet `0xbfcab2` statt Teich, ein Pfirsich-Kübel mit Rosa-Kugel, Stange, Korall-Schirm; keine Mint-Kugel |

**Laden-Dach** (`shopModuleBuilder.ts`):

| Laden | Original | Surreal-Test |
|---|---|---|
| Café | Ziegelschornstein `0xb8746a` 0,075 × 0,17, **dunkle** Kappe `0x5b4a4e`, Wandkasten | Schornstein 0,07 × 0,13 im Wandton (`houseWallMaterial(Hauston, 0.2)`, ohne Haus `0xf3c6ab`), Creme-Kappe 0,085 × 0,016, Wandkasten bleibt |
| Blumenladen | Glaslaterne + 3 Blumenbüschel | nur die Glaslaterne (Rahmen salbei) |
| Kiosk | Werbetafel | Werbetafel bleibt, Farben aus 26b |

**Penthouse** (`penthouseBuilder.ts`):

| Teil | Original | Surreal-Test |
|---|---|---|
| Pfosten, Sprossen, Geländerpfosten | `0x3d3a4f` (fast schwarz) | warmes Taupe `0x9a8682` |
| Runde Dachluke auf dem Pavillon | auf **jeder** Einheit, dunkles Fensterglas (in Reihen 4–6 dunkle Punkte) | nur auf der ersten Einheit einer Reihe, Deckel hell `CALM_HATCH` |
| Kaminrohr auf dem Pavillon | dunkel, auf der ersten Einheit | entfällt |
| Korall-Sonnenschirm am Pool | ja | ja (der eine Schirm der Terrasse) |
| Terrakotta-Kübel an den vorderen Deck-Ecken | ja | entfallen |
| Sofa, Liegenauflage, Bistrohocker | Rosé / **Mint** / Flieder | blush `0xecbcc3` / peach `0xf3c6ab` / Creme |
| Bistroschirme über Läden (einer je zwei Tische) | Koralle / **Mint** / Rosé | Koralle / Pfirsich / Rosé |

### 26d. Namen für die spätere Aufteilung

Damit die Original-Variante beim Abschaffen des Umschalters sauber in eigene Legacy-Dateien wandern kann, steht jeder umgeschaltete Wert bzw. Teil in einer benannten Konstante oder Funktion:

| Datei | Original | Surreal-Test |
|---|---|---|
| `houseModuleBuilder.ts` | `ORIGINAL_WALL_COLORS`, `ORIGINAL_WALL_FAMILIES` (= `OLD_WALL_FAMILIES` + `NEW_WALL_FAMILIES`), `ORIGINAL_ACCENTS`, `ORIGINAL_RAIL_POSTS`, `ORIGINAL_ROOF_POND`, `originalRoofGarden()`, `originalRoofLife()` | `CALM_WALL_COLORS` (= `OLD_WALL_COLORS`), `CALM_WALL_FAMILIES` (mit `SOFT_PEACH`, `SOFT_PINK`, `SOFT_SALMON`, `SOFT_APRICOT`, `WARM_CREAM`, `MUTED_SAGE`), `CALM_ACCENTS`, `CALM_BANDS`, `CALM_HATCH`, `CALM_RAIL_POSTS`, `calmRoofGarden()`, `calmRoofLife()` |
| gemeinsam (beide Looks) | `terraceParasol()`, `terracePlanter()` | |
| `shopModuleBuilder.ts` | `ORIGINAL_THEMES` (früher `THEMES`), `ORIGINAL_SHUTTER`, `ORIGINAL_LANTERN_BUNCHES`, `originalCafeChimney()` | `calmThemes()`, `CALM_SHUTTER`, `CALM_LANTERN_BUNCHES`, `calmCafeChimney()` |
| `penthouseBuilder.ts` | `ORIGINAL_FRAME`, `ORIGINAL_SOFA_COLORS`, `ORIGINAL_BISTRO_SHADES`, `originalPavilionRoof()`, `originalDeckPlanters()` | `CALM_FRAME`, `CALM_SOFA_COLORS`, `CALM_BISTRO_SHADES`, `calmPavilionRoof()` |

Noch als Ausdruck im Code (keine eigenen Werte): Laden-Blendenband und Schildplatte (`calm ? awning : frame`), Dachkante (`calm ? roofTone : accent`), das ungleiche Geschoss (`altWall`, `|| surrealMode()`), der Penthouse-Schirm (in beiden Looks gleich) und `wallColors()` / `ensembleWallColor()` / `themesNow()` als Weichen.

### Rückgängig

- Sofort: „Original“ im HUD.
- Dauerhaft auch für den Surreal-Test, alles in den drei Dateien:
  - `houseModuleBuilder.ts`: `wallColors` wieder `() => ORIGINAL_WALL_COLORS`; in `ensembleWallColor` `families = ORIGINAL_WALL_FAMILIES`; bei `altWall` `|| surrealMode()` entfernen; `const calm = surrealMode();` durch `const calm = false;` ersetzen (schaltet Akzente, Dachkante, Geländer, Dachgarten und Dachteile zurück). Danach können die `CALM_…`- und `SOFT_…`-Werte, `calmRoofGarden`, `calmRoofLife`, `roofTone` und der Import von `surrealMode` weg. `CALM_BANDS` und `CALM_HATCH` erst entfernen, wenn Laden und Penthouse sie nicht mehr nutzen.
  - `shopModuleBuilder.ts`: `const calm = surrealMode();` durch `false` ersetzen, `themesNow` durch `() => ORIGINAL_THEMES` ersetzen, beim Rollladen `ORIGINAL_SHUTTER` fest einsetzen.
  - `penthouseBuilder.ts`: `const calm = surrealMode();` durch `const calm = false;` ersetzen.

## 27. Fahrgeschäfte kräftiger statt filigran (Surreal-Test)

Achterbahn, Riesenräder und Kettenkarussell wirkten neben den kompakten Häusern, Spire und Tempeln wie Drahtzeichnungen. Die Entwürfe bleiben, aber die Hauptformen bekommen Masse.

**Baukasten** (`src/engine/builders/surreal/mysticKit.ts`):
- **Tieferer Ton je Variante** `deep` in `MYSTIC_STYLES`: Rosé `0xe4aab4`, Flieder `0xcbb6e6`, Pfirsich `0xedbf9e`. Er gilt für Schiene, Radkranz und Portalring, damit sie sich vom hellen Pflaster abheben. Ein erster, dunklerer Versuch (`0xd99aa6`, `0xb89fd4`, `0xe2a982`) wirkte braun-violett.
- **Perlmuttschale** `pearlOrb()`: Gondeln, Wagen und Sitze sind unten eine feste Perlmuttschale (`PEARL = 0xfbf1e8`, Satinlack) mit Goldrand. Glas gibt es nur noch oben, die Träumer sieht man darin weiter.
- **Gold heller:** `MYSTIC_GOLD` = `0xf0d29a`, metalness 0.3, roughness 0.34, statt `ORIGINAL_MYSTIC_GOLD` = `0xe2bd74`, metalness 0.7, roughness 0.3. Das alte Gold wirkte an dickeren Speichen dunkelbraun. Betrifft alle mystischen Bauten, auch die Tempel-Vorschläge.

**Achterbahn** (`surrealCoaster.ts`):
- Schiene im tiefen Ton statt `accent`, Radius `RAIL_R` 0.062 statt 0.04.
- Goldfaden 0.013 statt 0.009, Lichtlinie 0.011 statt 0.008.
- Portale: Ring im Schienenton, Wulst 0.058 statt 0.034 (z-Skalierung 0.55), Radius 0.3/0.28 statt 0.27/0.25. Gold- und Lichtring sind mitgewachsen.
- Wagen schweben höher (`ORB_Y` 0.215 statt 0.188) und sind etwas größer (`ORB_R` 0.14 statt 0.132).
- Pylonen: Obelisk-Radius 0.05 statt 0.034.
- Station: Platte 1.44×0.09×0.42 statt 1.36×0.06×0.34, Unterbau 1.2×0.07×0.3 statt 1.1×0.04×0.22, Obelisken etwas größer.

**Riesenräder** (`surrealFerrisWheel.ts`):
- Kranz im tiefen Ton, Wulst `tube × 2.6` statt `× 1.7`.
- Speichen 0.017 statt 0.01, Querstreben 0.014 statt 0.008, Innenringe kräftiger.
- Türme mit Radius 0.12/0.1 statt 0.085/0.07, Achse 0.05 statt 0.035.
- Podest 0.16 statt 0.12 hoch.
- Gondeln als Perlmuttschale.

**Kettenkarussell** (`surrealSwingRide.ts`):
- Turmfuß 0.26–0.32 statt 0.2–0.25, Schaft Radius 0.15 statt 0.11 (1.28 statt 1.38 hoch, damit er nicht durchs Dach sticht).
- Kronennabe 0.19 statt 0.16.
- Portalring im tiefen Ton, Wulst 0.07 statt 0.045.
- Ausleger 0.014 statt 0.009, Ketten 0.007 statt 0.004.
- Sitze als Perlmuttschale.

Rückgängig: Die alten Werte stehen oben jeweils hinter „statt“. Fürs Gold in `mysticGold()` `ORIGINAL_MYSTIC_GOLD` statt `MYSTIC_GOLD` verwenden. Für reine Glaskugeln `pearlOrb` durch eine `SphereGeometry` mit `mysticGlass` ersetzen, wie vorher.

## 28. Riesenrad und Achterbahn gebaut wie die Stadt (Surreal-Test)

Die mystischen Entwürfe (Mondrad, Portalbahn) waren aus Linien, Satinlack, Gold und Glas. Die Stadt ist aus Körpern in mattem Putz. Riesenrad und Achterbahn sind deshalb neu gebaut, im Material und in den Farben der Häuser. Die bisherigen Entwürfe bleiben unverändert als eigene Dateien erhalten.

**Neue Dateien:**
- `src/engine/builders/surreal/builtKit.ts`: gemeinsame Teile.
  - `BUILT_STYLES`: drei Farbfamilien nach Seed, Wand/tiefer Ton/Akzent: Lachs/Koralle/Salbei, Pfirsich/Terrakotta-Pfirsich/Rosé, Rosa/Rose/Aprikose.
  - `stucco()` (= `pastelMaterial`) und `roofTone()` (Wandfarbe zu 45 % Richtung Creme, wie die Hausdächer).
  - `plinth()`: Sockel wie bei den Häusern.
  - `ribbedTower()`: eckiger Rippenturm mit wenigen, schmalen Rippen; dichtere Rippen sahen wie Ziegel aus.
  - `pillar()`: schlichter eckiger Pfeiler mit Fuß und Kapitell.
  - `sweepBox()`: Schienenbalken mit rechteckigem Querschnitt.
  - `annulus()`: flacher, breiter Ring.
- `src/engine/builders/surreal/builtFerrisWheel.ts`: „Bogenrad“ für beide Riesenrad-Größen.
  - Zwei breite Putzringe in Wandfarbe mit Cremerand und runden Fenstern, die nachts wie Hausfenster leuchten.
  - Innenring im tiefen Ton, wenige kräftige Speichen.
  - Zwei eckige Rippentürme mit Pyramidendach tragen die Achse.
  - Kleine offene Putzkabinen mit Dachplatte hängen an einem Bügel unter dem Kranz.
  - Hausartiger Sockel mit Stufen und Kassenhäuschen; Mondkugel an der Nabe.
  - Gleiche Größe, Achse, Kabinenzahl, Drehzahl und Sitzplätze wie vorher.
- `src/engine/builders/surreal/builtCoaster.ts`: „Turmbahn“.
  - Eine Acht um einen Torturm in Hausoptik: Der Turm ist um 45° gedreht, mit vier Eckpfeilern, Fensterstockwerken, Dachterrasse und Korallenschirm. Die Bahn fährt unten durch den offenen Torbogen und weiter oben durch das offene Obergeschoss.
  - Ebener Putz-Schienenbalken (0.13 × 0.08) mit Cremeabdeckung, getragen von schlichten Pfeilern (alle 0.6).
  - Bahnhof an der Westseite mit Bahnsteig, Stufen, Dach auf Pfosten und Lichtern; Kassenhäuschen in der Südwestecke.
  - Drei kleine Putzwagen, der vordere mit Licht.
  - Kein Sockel unter der Bahn (Wunsch: „braucht man den Boden unten drunter?“). Pfeiler, Turm und Bahnhof stehen direkt auf dem Rasen.
  - Wartezeit, Fahrtempo und Einsteigen wie vorher.

**Geändert:** `src/engine/redesigns.ts`: `park_coaster` → `buildBuiltCoaster`; `park_ferris_wheel` und `park_ferris_wheel_large` → `buildBuiltFerrisWheel` und `buildBuiltGrandFerrisWheel`.

Rückgängig: In `redesigns.ts` wieder `buildSurrealCoaster` aus `./builders/surreal/surrealCoaster` und `buildSurrealFerrisWheel` / `buildSurrealGrandFerrisWheel` aus `./builders/surreal/surrealFerrisWheel` eintragen. Die drei neuen Dateien können dann bleiben oder gelöscht werden.

## 29. Teetassen, Karussell und Kettenkarussell gebaut wie die Stadt (Surreal-Test)

Gleicher Stil wie Abschnitt 28: matter Putz in den Hausfarben (`BUILT_STYLES`), Cremekanten, kein Gold, kein Glas, kein Satinlack. Gestreifte Dächer wie die Markisen der Läden. Die bisherigen Entwürfe bleiben unverändert erhalten: Mondschalen in `surrealTeacups.ts`, Sternenkarussell in `surrealCarousel.ts`, Schwebeschaukel in `surrealSwingRide.ts`.

**Neue Bausteine in `builtKit.ts`:**
- `disc()`: flache runde Scheibe.
- `stripedCone()`: Kegeldach aus abwechselnden Streifen in zwei Putztönen, mit cremefarbener Unterseite.
- `valance()`: Zackenbehang (kleine Halbkreise in zwei Tönen) unter einer Dachkante.

**Neue Dateien:**
- `builtTeacups.ts`: „Teehaus-Tassen“.
  - Runder Putzsockel mit Cremekanten; der Drehboden ist im Dachton, innen mit einem Ring im tiefen Ton.
  - Fünf matte Putztassen in Lachs, Pfirsich, Rosé, Aprikose und Salbei, mit Cremerand, Fuß und Henkel.
  - In der Mitte ein kleiner runder Pavillon auf sechs Pfeilern unter einem gestreiften Dach mit Behang; darunter ein ruhiges Licht.
  - Laternenpfeiler in den Ecken.
  - Die Tassen schweben nicht mehr, sie stehen auf dem Boden.
- `builtCarousel.ts`: „Markisenkarussell“.
  - Klassisches Karussell: gestreiftes Kegeldach (16 Streifen), Putzband mit 20 Lichtern, Zackenbehang, Mitteltrommel mit Cremeringen und eine Krone mit Licht.
  - Pferde in Creme und Hausfarben an cremefarbenen Stangen.
  - Vier kleine Putzsitze mit Lehne im inneren Ring.
  - Runder Sockel mit Stufen.
- `builtSwingRide.ts`: „Markisen-Kettenflieger“.
  - Eckiger Rippenturm auf rundem Putzsockel; die Krone gleitet am Turm hoch, wenn sie steigt.
  - Krone: Trommel, gestreiftes Dach mit Behang, 20 Lichter darunter.
  - Kleine Putzstühle mit Lehne hängen an cremefarbenen Ketten.
  - Laternenpfeiler in den Ecken.

Alle drei behalten Größe, Bewegung, Fahrzyklus, Sitzplätze und Einsteigen der Vorgänger.

**Geändert:** `src/engine/redesigns.ts`: `park_teacups` → `buildBuiltTeacups`, `park_carousel` → `buildBuiltCarousel`, `park_swing_ride` → `buildBuiltSwingRide`.

Rückgängig: In `redesigns.ts` wieder `buildSurrealTeacups`, `buildSurrealCarousel` und `buildSurrealSwingRide` aus den jeweiligen `surreal…`-Dateien eintragen.

## 30. Perlmutt-Variante für beide Riesenräder (Surreal-Test)

Das Bogenrad hat eine vierte, helle Variante im Variantenwechsel: Perlmutt / Seide.

- `builtKit.ts`: neues `PEARL_STYLE` = Wand `0xf8eee4` (warmes Perlweiß), tiefer Ton `0xe6d3bd` (Champagner), Akzent `0xf1d2cc` (Rosé). `BuiltStyle` ist jetzt ein eigener Typ statt aus `BUILT_STYLES` abgeleitet.
- `builtFerrisWheel.ts`: Die Varianten sind `[...BUILT_STYLES, PEARL_STYLE]` und werden nach `seed % 4` gewählt, vorher `seed % 3`. Die Reihenfolge im Variantenwechsel ist Lachs, Pfirsich, Rosa, Perlmutt. In der Perlmutt-Variante sind die Kabinen Rosé, Champagner und Creme statt Wand, Akzent und Creme.
- Durch `% 4` statt `% 3` kann ein schon gebautes Riesenrad eine andere Farbe zeigen als vorher. Ein Klick auf Variante wechselt weiter.
- Getestet und wieder verworfen: dunklere Stützen in Taupe-Rosé (`0xd6b6a3`, Spitze `0xc99d8b`) nur für die Perlmutt-Variante. Türme und Spitzen bleiben in der Variantenfarbe.

Rückgängig: in `builtFerrisWheel.ts` wieder `const style = BUILT_STYLES[seed % BUILT_STYLES.length];` und die Kabinenfarben `[style.wall, style.accent, CREAM]`.

## 31. Neues Bauwerk: Traum-Spielplatz (beide Ansichten)

Ein neues Bauwerk im Vergnügungspark und keine Umgestaltung. Es erscheint deshalb in Original und Surreal-Test gleich. Alte Spielstände sind nicht betroffen.

- **Neue Datei** `src/engine/builders/playgroundBuilder.ts` (`buildPlayground`), 2×2. Gebaut im Putz-Stil der Fahrgeschäfte (`builtKit.ts`, Varianten Lachs/Pfirsich/Rosa nach Seed):
  - salbeigrüner Boden (`0xc6d0b6`) mit niedriger Putzeinfassung und Cremekante, nach Süden offen
  - Kletterturm im Nordwesten: vier Pfeiler, Deck, Brüstung mit Rundfenster, gestreiftes Zeltdach, Leiter im Westen, geschwungene Rutsche nach Süden
  - Schaukel im Nordosten: zwei A-Gestelle und ein Querbalken, zwei Sitze an Cremeketten, die leicht schwingen
  - Wippe im Südwesten, wippt langsam
  - Sandkasten im Südosten mit Sandhügel, Eimer und Schaufel
  - zwei Bänke an Ost- und Westseite, eine Laterne mit ruhigem Nachtlicht
- **Träumer:** Sitzplätze auf beiden Schaukeln (`ride`), an beiden Enden der Wippe (`ride`) und vier Plätze auf den Bänken (`sit`). Da der Spielplatz zur Kategorie `park` gehört, steuern ihn Träumer als Parkziel an.
- **Registrierung:** `buildingRegistry.ts` mit Eintrag `park_playground` „Traum-Spielplatz“ (Variantenwechsel an, keine Bodendeko). `AdjacencyResolver.ts`: Eingang Süd.
- **`builtKit.ts`:**
  - `stripedCone()` hat optionale Parameter `x`, `z` für die Position (vorher immer mittig).
  - `sweepBox()` hat einen Parameter `closed` für offene Kurven wie die Rutsche.

Rückgängig: Eintrag `park_playground` aus `buildingRegistry.ts` und `AdjacencyResolver.ts` entfernen und die Datei löschen. Gebaute Spielplätze verschwinden dann beim Laden.

## 32. Riesenrad: „Lichterrad“ als Zwischending aus Original und Bogenrad (Surreal-Test)

Rückmeldung: Das Original war leichter und schöner, das Bogenrad zu schwer, „fast wie ein Maschinenrad“. Das Lichterrad nimmt die Form des Originals und das Material der neuen Fahrgeschäfte. Das Bogenrad (`builtFerrisWheel.ts`) und das Mondrad (`surrealFerrisWheel.ts`) bleiben als Dateien erhalten.

**Neue Datei** `src/engine/builders/surreal/lightFerrisWheel.ts` (`buildLightFerrisWheel`, `buildLightGrandFerrisWheel`):
- **Form wie das Original:** schräge A-Stützen mit zwei Querstreben je Seite, schlanker Doppelring (Wulst 0.042 groß / 0.034 klein), Innenring bei 86 %, feine Speichen (0.012), Zickzack-Fachwerk, Querstege, Lichterkette am Außenrand, frei schaukelnde Gondeln. Größe, Achse, Kabinenzahl und Drehzahl (0.1 / 0.14) wie im Original.
- **Material wie die neuen Fahrgeschäfte:**
  - matter Putz (`builtKit.ts`); eckige Stützen in Wandfarbe (0.048 / 0.04)
  - cremefarbene Fußkappen, Querstreben und Achskappen
  - hausartiger Sockel mit Cremekante, Bühne, Treppe und Kassenhäuschen mit gestreiftem Dach
  - Laternen an der Bühne
- **Gondeln:** Form wie im Original, aber mit gestreiftem Markisendach statt Lackkuppel, Cremepfosten und warmem Bauchband.
- **Mondkugel** an der Nabe (aus dem Mondrad), nachts heller.
- **Farbkontrast** (nach Rückmeldung „zu wenig Farbkontraste“):
  - Außenring im tiefen Ton der Variante (Koralle, Terrakotta-Pfirsich, Rose; bei Perlmutt Champagner)
  - Innenring und Fachwerk im Akzent (Salbei, Rosé, Aprikose)
  - Speichen und Querstege Creme
  - Gondeln kräftiger: `0xee9c8c`, `0xf2b48e`, `0xeca5b8`, `0xa9b996`, `0xf0c27e`, `0xf6e6d4`; bei Perlmutt `0xeab9b2`, `0xdcc2a6`, `0xf3dcd0`, `0xe8c6c2`
  - Erster Versuch mit Creme-Ring war zu blass.
- **Varianten:** vier wie beim Bogenrad (Lachs, Pfirsich, Rosa, Perlmutt; `seed % 4`).

**Geändert:** `redesigns.ts`: `park_ferris_wheel` und `park_ferris_wheel_large` → Lichterrad.

Rückgängig: in `redesigns.ts` wieder `buildBuiltFerrisWheel` / `buildBuiltGrandFerrisWheel` (Bogenrad) oder `buildSurrealFerrisWheel` / `buildSurrealGrandFerrisWheel` (Mondrad) eintragen.

**Nachtrag zu 32 (Feinschliff Lichterrad):**
- **Kein großer Sockel mehr.** Der 4×3- bzw. 3×2-Sockel wirkte wie ein helles Tablett. Er ist ersetzt durch:
  - eine kompakte Einstiegsbühne unter dem Rad (Breite 1.2 / 0.9, von z = −(gap+0.16) bis halfD−0.3, Höhe 0.14) mit Cremekanten, Belagstreifen, zwei Stufen und zwei Laternen
  - das Kassenhäuschen auf eigener Platte neben der Bühne
  - kleine Fundamente (Dachton, Cremekappe, 0.07 hoch) unter den vier Stützenfüßen
  - Der Rest ist Rasen.
- **Gondeln größer:** Radius ×1.18, Höhe ×1.15. Das Markisendach ist auf `gap − tube − 0.008` begrenzt, damit es beim Vorbeidrehen nicht in die Ringe ragt.
- **Speichen aufgeräumt** (Rückmeldung „die Speichen gefallen mir noch nicht“):
  - Zickzack-Fachwerk zwischen Innenring und Außenring entfernt
  - eine klare Speiche pro Gondel von der Nabe (r 0.16) bis zum Ring, etwas kräftiger (0.017 / 0.015 statt 0.012)
  - Querstege nur noch an den Gondelstiften (halb so viele)
  - Der Innenring bleibt als Farblinie.

## 33. Riesenrad-Vorschau und Original-Rad mit anderen Speichen

Damit du dich entscheiden kannst, gibt es eine eigene Vorschauseite: `riesenrad-vorschau.html` (im Dev-Server unter `/riesenrad-vorschau.html`). Code: `src/preview/wheelPreview.ts`.
- Sie zeigt alle sechs Riesenräder nebeneinander:
  - Original
  - Original mit Wirbel-Speichen
  - Original mit Paar-Speichen
  - Lichterrad
  - Bogenrad
  - Mondrad
- Für jedes Rad gibt es einen Knopf für die Farbvariante (◀ ▶) und einen Knopf „Ansehen“.
- Man kann zwischen groß und klein und zwischen Tag und Nacht umschalten.
- Die Kamera dreht man mit der Maus.
- Die Seite liest und schreibt keinen Spielstand.

**Geändert, nur für die Vorschau:** In `parkBuilders.ts` hat `buildWheel` einen optionalen Parameter `spokes` (Standard `'classic'`). Neu exportiert ist `buildWheelWithSpokes(seed, big, spokes)`.
- `'classic'`: unverändert das Original mit geraden Speichen und Zickzack-Fachwerk. Das Spiel nutzt nur diese Form, die Original-Ansicht sieht also exakt gleich aus.
- `'swirl'` (Wirbel): eine sanft geschwungene Speiche pro Gondel. Sie ist eine Bézier-Kurve von der Nabe (r 0.17, eine Gondel-Teilung zurück) zum Ring, Rohr 0.012. Kein Zickzack.
- `'pairs'` (Paar): zwei gerade Speichen pro Gondel von beiden Seiten der Nabe (±0.55 Teilung, r 0.16), die sich am Gondelpunkt des Rings treffen, Stärke 0.01. Kein Zickzack.

Rückgängig: `riesenrad-vorschau.html` und `src/preview/` löschen; in `parkBuilders.ts` den Parameter `spokes`, den Typ `WheelSpokes` und `buildWheelWithSpokes` entfernen und die zwei Original-Zeilen der Speichenschleife wiederherstellen.

**Nachtrag zu 33 (vierte Speichenform):** `'bold'` (Kräftige Speichen), angelehnt an das Bogenrad:
- halb so viele Speichen, nur eine an jeder zweiten Gondel (8 groß, 5 klein)
- Lackrohr 0.03 groß / 0.025 klein statt 0.011, von der Nabe (r 0.15) zum Ring
- ein kleiner Innenring im Akzentton bei 36 % des Radius (Wulst = Ring × 0.9), der die Speichen zusammenhält
- kein Zickzack

In der Vorschau als „Original · Kräftige Speichen“. Die Räder stehen jetzt in 4 Spalten (Abstand 5.6 × 7.5), damit sie sich beim Heranfahren nicht verdecken.

**Nachtrag zu 33 (Lichterrad mit kräftigen Speichen):** In `lightFerrisWheel.ts` hat `buildLightWheel` einen optionalen Parameter `spokes` (`'fine'` = Standard, so wie im Spiel; `'bold'`). Neu exportiert ist `buildLightWheelWithSpokes(seed, big, spokes)`.

`'bold'`:
- eine Cremespeiche an jeder zweiten Gondel (8 groß, 5 klein)
- eckig, 0.036 groß / 0.03 klein statt 0.017 / 0.015, von der Nabe (r 0.15) zum Ring
- ein kleiner Innenring im Akzentton bei 36 % des Radius (Wulst = Ring × 0.85)

In der Vorschau als „Lichterrad · Kräftige Speichen“. Das Spiel nutzt weiter `'fine'`.

## 34. Blütenrad: Farbpalette in Hausfarben

`src/engine/builders/surreal/blossomWheel.ts` (Blütenrad, nicht von mir gebaut, nur in der Riesenrad-Vorschau zu sehen). Nur die Palette ist geändert, Form und Material bleiben gleich.

Die alte Palette (Koralle, Petrol, Violett, Champagner) bleibt als `ORIGINAL_BLOSSOM_PALETTES` erhalten.

Neue Palette `palettes` (Ring / Bögen und Sockel / Kabinen / Glas):
| Variante | Ring | Bögen und Sockel | Kabinen | Glas |
|---|---|---|---|---|
| Lachs | `0xf0a090` | `0xf6cbbb` | `0xbccfb0` (Salbei) | `0xfff1e2` |
| Pfirsich | `0xf4b890` | `0xf8dcc4` | `0xf2b8c0` (Rosé) | `0xfff3e4` |
| Rosa | `0xe8a4b4` | `0xf5d0d4` | `0xf6d09e` (Honig) | `0xffeef0` |
| Perlmutt | `0xe6d0bc` | `0xfaf2ea` | `0xefc6be` | `0xf6eef6` |

- Petrol und Violett sind entfernt, weil sie im Park sonst nirgends vorkommen.
- Der Ring ist eine Stufe kräftiger als die Bögen.
- Die Kabinen haben je eine sanfte Gegenfarbe.
- Das Glas ist warm und hell getönt, damit die Kabinen nicht dunkel wirken.
- Ein erster Versuch mit tieferen Ringtönen wirkte durch den Satinglanz bräunlich.

In der Vorschau heißen die Farben jetzt Lachs, Pfirsich, Rosa und Perlmutt.

Rückgängig: in `blossomWheel.ts` die Werte aus `ORIGINAL_BLOSSOM_PALETTES` wieder in `palettes` eintragen, in `wheelPreview.ts` die Farbnamen auf „Koralle, Salbei, Flieder, Perlmutt“ zurücksetzen.

## 35. Neues Riesenrad „Laternenrad“ (beste Bogenrad-Version, nur Vorschau)

Neue Datei `src/engine/builders/surreal/lanternWheel.ts` (`buildLanternFerrisWheel`, `buildLanternGrandFerrisWheel`, `LANTERN_STYLES`). Bogenrad und Ufer-Rad (`builtFerrisWheel.ts`) bleiben unverändert. Das Spiel nutzt das Laternenrad noch nicht; es ist in der Riesenrad-Vorschau zu sehen (`riesenrad-vorschau.html#laterne`).

**Was vom Bogenrad bleibt:** Putzring mit runden Fenstern, wenige kräftige Speichen, zwei Rippentürme an der Achse, kastenförmige Putzkabinen, gleiche Größe, Achse und Kabinenzahl.

**Was besser ist:**
- **Ring:**
  - heller Ring mit Cremerand außen (0.026) und dünnem tiefen Rand innen (0.016), Band 0.12 / 0.095 statt 0.14 / 0.11
  - Laternenfenster mit Cremerahmen, die nachts warm leuchten (`calmGlow`, Radius band × 0.31)
- **Speichen:** 8 / 5 Cremespeichen (0.034 / 0.028) und ein kleiner Innenring in der Gegenfarbe bei 34 % des Radius.
- **Türme:**
  - schlank und hell, mit Rippen in der Farbe (Radius 0.105 / 0.085 statt 0.14 / 0.115)
  - enden kurz über der Achse mit Cremeplatte, kleinem Pyramidendach und Laternenkugel
  - Fundament im Rippenton mit Cremekappe
- **Mond** außen am Turm in einem farbigen Rahmen, mit Perlmuttglanz; nachts heller.
- **Kein Sockel-Tablett:**
  - nur eine kompakte Bühne zwischen den Türmen (1.3 / 0.96 breit, 0.12 hoch) mit Stufen links und rechts und zwei Laternen
  - Kassenhäuschen vorn seitlich mit gestreiftem Dach
- **Kabinen:**
  - größer (0.26 / 0.21 breit, 0.25 / 0.2 hoch)
  - Pyramidendach im tiefen Ton, Cremegesims, Brüstung 40 %
  - vier Farben im Wechsel

**Farben (`LANTERN_STYLES`):**
| Variante | Turm | Rippen | Ring | Rand innen | Innenring | Kabinen |
|---|---|---|---|---|---|---|
| Lachs | `0xf7e1d4` | `0xeea896` | `0xf8dccf` | `0xe0857a` | `0xb7c8a8` | `0xee9c8c`, `0xb7c8a8`, `0xf6e6d4`, `0xf0c27e` |
| Pfirsich | `0xf9e7d6` | `0xf0b48e` | `0xfae3cf` | `0xe39672` | `0xeeb0b8` | `0xf2b48e`, `0xeeb0b8`, `0xf6e6d4`, `0xa9c2a0` |
| Rosa | `0xf8e2e2` | `0xeaa6b4` | `0xf8dade` | `0xd88a9c` | `0xf2c58f` | `0xeca5b8`, `0xf2c58f`, `0xf6e6d4`, `0xc9b8dc` |
| Perlmutt | `0xfcf6f0` | `0xecc9c0` | `0xfdf6f0` (Perlmuttschimmer) | `0xe6b4ae` | `0xd8c6ea` | `0xf2c2bd`, `0xd9c8ec`, `0xcfe4d8`, `0xf6d5ba` |

- Perlmutt hat als einzige Variante einen Ring mit Perlmuttschimmer (`nacreMaterial`: matt, Irisieren 0.75, rosa Sheen) und einen stärker irisierenden Mond.
- Ein erster Perlmutt-Versuch in reinem Elfenbein/Champagner wirkte grau.
- Die Ringe waren im ersten Versuch eine Stufe dunkler und mit tiefem Außenrand; das wirkte zu schwer.

Rückgängig: `lanternWheel.ts` löschen und den Eintrag „Laternenrad“ (Import, Modell, `#laterne`) aus `src/preview/wheelPreview.ts` entfernen.

## 36. Riesenräder im Spiel: Original, Blütenrad und Ufer-Rad (beide Ansichten)

Entscheidung: Im Spiel gibt es drei Riesenrad-Designs, jedes groß und klein.

- **Riesenrad / Großes Riesenrad** (`park_ferris_wheel`, `park_ferris_wheel_large`): jetzt auch im Surreal-Test wieder das Original. In `redesigns.ts` sind die Einträge für die Riesenräder entfernt (vorher Lichterrad). Bestehende Riesenräder im Spielstand zeigen damit in beiden Ansichten das Original.
- **Neu: Blütenrad / Großes Blütenrad** (`park_blossom_wheel` 3×2, `park_blossom_wheel_large` 4×3):
  - Builder `buildBlossomFerrisWheel` / `buildBlossomGrandFerrisWheel` in `blossomWheel.ts`
  - Farben wie in Abschnitt 34
- **Neu: Ufer-Rad / Großes Ufer-Rad** (`park_waterside_wheel` 3×2, `park_waterside_wheel_large` 4×3):
  - Builder `buildWatersideFerrisWheel` / `buildWatersideGrandFerrisWheel` in `builtFerrisWheel.ts`
  - Neue fünfte Farbvariante **Perlmutt** in `watersideStyles`:
    - Türme und Sockel Elfenbein `0xf7eee6`
    - Ring `0xfdf6f0` mit Perlmuttschimmer (`nacreMaterial`)
    - Innenring und Turmspitzen Flieder `0xc9b6de`
    - Kassenhäuschen und Kabinen Rosé `0xeeb6b0` / Flieder
    - Bullaugen leuchten blassrosé `0xffe8e4`
  - Klick-Wechsel: Seeglas → Aprikose → Lavendel → Muschel → Perlmutt.
- Alle vier neuen Typen:
  - Kategorie Vergnügungspark, Land, Farbwechsel per Klick, eigenes Symbol
  - Eingang Süden (`AdjacencyResolver`)
  - gleicher Bau-Klang wie das Riesenrad (`AudioManager`)
  - gleich in Original und Surreal-Test
- `nacreMaterial` ist von `lanternWheel.ts` nach `builtKit.ts` umgezogen (gemeinsam genutzt).
- Studien bleiben als Dateien und in der Vorschau:
  - Lichterrad (`lightFerrisWheel.ts`)
  - Laternenrad (`lanternWheel.ts`, laut Rückmeldung zu viele Ringe und Speichen)
  - Bogenrad
  - Mondrad

Rückgängig:
- In `buildingRegistry.ts` die vier Einträge `park_blossom_wheel*` / `park_waterside_wheel*` und ihre Imports entfernen, ebenso die Typen in `AdjacencyResolver.ts` und `AudioManager.ts`.
- Für das Lichterrad im Surreal-Test in `redesigns.ts` wieder `park_ferris_wheel: buildLightFerrisWheel, park_ferris_wheel_large: buildLightGrandFerrisWheel` eintragen.
- Achtung: Gesetzte Blüten- oder Ufer-Räder verschwinden aus dem Spielstand, wenn ihre Typen entfernt werden.

## 37. Bauform-Auswahl im Baumenü (Riesenrad, Achterbahn) und Bogenrad statt Ufer-Rad

Abschnitt 36 ist damit überholt: Blütenrad und Ufer-Rad sind keine eigenen Bauwerke mehr, sondern Bauformen von Riesenrad und Achterbahn.

**Neu: Bauformen pro Bauwerk.**
- `BuildingDefinition.designs` (in `buildingRegistry.ts`): Liste `{ id, label, buildMesh }`; die erste Bauform ist der Standard.
- `PlacedBuilding.design` (in `worldState.ts`) speichert die gewählte Bauform. Sie gilt in Original und Surreal-Test gleich.
- Ein Klick auf ein gebautes Bauwerk ändert nur die Farbe (`seed`), die Bauform bleibt.
- Bauwerke ohne `design` (ältere Spielstände) sehen aus wie bisher.
- `meshBuilder(def, design)` (in `redesigns.ts`) nimmt die Bauform vor dem Surreal-Test-Ersatz.

Die Bauformen:
- **Riesenrad und Großes Riesenrad:** `original` (Riesenrad), `blossom` (Blütenrad), `arch` (Bogenrad: `buildBuiltFerrisWheel`, alte Hausfarben Lachs, Pfirsich, Rosa, Perlmutt)
- **Achterbahn:** `tower` (Turmbahn, `buildBuiltCoaster`), `portal` (Portalbahn, `buildSurrealCoaster`)

**Spielstand:**
- Die kurzzeitigen eigenen Typen `park_blossom_wheel*` und `park_waterside_wheel*` werden beim Laden zu Riesenrad mit Bauform `blossom` / `arch`.
- Die Bauform `waterside` wird zu `arch`.
- Die vier Typen sind aus Registry, `AdjacencyResolver` und `AudioManager` wieder entfernt.

**Baumenü (`HudOverlay.vue`, `style.css`):**
- Karten mit Bauformen zeigen unter dem Namen die gewählte Bauform und rechts einen kleinen Pfeil.
- Ein Klick auf die Karte (oder den Pfeil) klappt darüber ein kleines Menü „Bauform · …“ auf, mit Vorschaubild und Namen je Bauform.
- Die Wahl schließt das Menü, gilt für neue Bauwerke und wird pro Browser gemerkt (`localStorage` `dreamcore_design_choices_v1`, in `App.vue`).
- Die Vorschau beim Platzieren und der Hinweistext zeigen die Bauform.
- Die Vorschaubilder rendert `src/engine/designThumbnails.ts` einmal pro Bauform mit einem kleinen eigenen Renderer (168×124, doppelte Auflösung, Blick wie im Spiel) und gibt ihn danach wieder frei.

**Riesenrad-Vorschau:**
- „Ufer-Rad · Leicht“ (helleres Seeglas und Muschel, kleine Bühne statt Sockel) und „Bogenrad · Leicht“ (Hausfarben, kleine Bühne statt Sockel, `buildArchLightWheel`) sind neu als Studien dazugekommen. In `buildArchWheel` gibt es dafür den Schalter `compact`.
- Die Räder stehen jetzt in einem Raster mit 5 pro Reihe, das mitwächst (vorher fest 2×5, dadurch Überlappungen).

Rückgängig:
- Die `designs` aus den drei Registry-Einträgen entfernen.
- Den Parameter `design` in `meshBuilder` und `placeOrUpgradeBuilding` sowie das Feld `PlacedBuilding.design` entfernen.
- Das Menü in `HudOverlay.vue` / `style.css` und `designThumbnails.ts` entfernen.

**Nachtrag zu 37:**
- **Mondrad als vierte Bauform** für Riesenrad und Großes Riesenrad (`moon`, `buildSurrealFerrisWheel` / `buildSurrealGrandFerrisWheel`).
- **Aus der Riesenrad-Vorschau entfernt:**
  - „Original · Wirbel-Speichen“
  - „Original · Paar-Speichen“
  - „Original · Kräftige Speichen“
  - „Laternenrad“
- Der Code bleibt: Die Speichenformen sind weiter in `parkBuilders.ts` (`buildWheelWithSpokes`), das Laternenrad in `lanternWheel.ts`.
- In der Vorschau steht bei den Rädern, die im Spiel wählbar sind, „Im Spiel: …“.

## 38. Karte „Breites Bergtal“: Fluss durchgehend

**Problem:** An beiden Enden (etwa |z| 14 bis 20) schwenkt der Bergtal-Fluss pro Feldreihe um 1,5 bis 2 Felder zur Seite und ist dort nur ein Feld breit. Weil jede Reihe nur in ihrer Mitte geprüft wurde, berührten sich die Wasserfelder dort nur über Eck oder gar nicht, und der Fluss riss ab.

**Änderung in `src/state/worldPresets.ts`:**
- Neu `riverDistanceAt(x, z, preset)`.
  - Im Bergtal nimmt sie den ganzen Bereich, den die Flussmittellinie innerhalb der Reihe (z − 0,5 bis z + 0,5) überstreicht, und misst den Abstand dazu.
  - Benachbarte Reihen überlappen dadurch immer, und der Fluss ist über Kanten verbunden.
  - Andere Karten rechnen unverändert mit `|x − Mitte|`.
- `isNaturalWaterAt` nutzt `riverDistanceAt` statt `Math.abs(x - river)`.
- Der alte Test bleibt als `ORIGINAL_isMountainRiverAt(x, z)` erhalten.
- Breite in den geraden Abschnitten unverändert; an den Schwenks ist der Fluss jetzt 2 bis 4 statt 1 bis 2 Felder breit. Talmitte, Hangplateaus und der Bergsee bleiben unverändert.

**Änderung in `src/engine/builders/terrainBuilder.ts`:** Das Fließrichtungs-Feld rechnet mit `riverDistanceAt`, damit auch die neuen Randfelder strömen statt still zu stehen. Die unbenutzte Variable `centre` ist entfernt.

**Wirkung:**
- Gilt für neu erzeugte Bergtal-Karten, die Kartenvorschau und den Flusslauf im Inselrand außerhalb des Baugitters.
- Schon gespeicherte Bergtal-Karten behalten ihr gespeichertes Wasser. Auf 5173 gibt es keine solche Karte.

**Rückgängig machen:** In `isNaturalWaterAt` wieder `Math.abs(x - getRiverCenterWorldX(z, preset)) <= getRiverHalfWidth(z, preset)` verwenden, und im Fließfeld wieder `Math.abs(x - centre) / width` mit `const centre = getRiverCenterWorldX(z, preset)`.

## 39. Blütenkarussell als zusätzliche Bauform

Das Karussell (`park_carousel`) hat jetzt eine Bauform-Auswahl wie Riesenrad und Achterbahn (siehe 37). Neu ist das **Blütenkarussell** nach `docs/the-fold/Gebaeude.md`, Abschnitt 6 → Karussell. Die vorhandenen Karussell-Builder sind unverändert.

**Neue Datei `src/engine/builders/surreal/blossomCarousel.ts`** (`buildBlossomCarousel`, Palettenliste `BLOSSOM_CAROUSEL_PALETTES`):
- **Dach:** flache Blüte aus 12 Blütenblättern, abwechselnd Creme und Rosé, als geschlossene dünne Schale (Ober- und Unterseite, Außenkante). Rand auf Höhe 1,28, Anstieg zur Mitte nur 0,24 (gestreiftes Original: 0,5). Jedes Blatt ist in der Mitte leicht gewölbt, die Spitze ragt 0,075 über den Rand und biegt sich etwas nach oben.
- **Mittelpunkt:** kleine opale Halbkuppel (`nacreMaterial(0xf7eef2)`) in einem feinen roségoldenen Ring statt Krone, Kugel und Spitze.
- **Unter dem Dachrand:** unter jedem Blatt ein einzelner leuchtender Bogen (`calmGlow` in der Lichtfarbe der Palette) an einem feinen Goldhänger, mit zwei Goldtropfen an den Füßen. Die Bögen hängen so tief, dass man sie aus der Spielkamera unter der Blattspitze sieht.
- **Mittelsäule:** schlanker Satinschaft in Creme, der sich oben wie ein Blütenstiel in Rosé zum Dach öffnet, mit zwei roségoldenen Ringen.
- **Sockel:** cremefarbener Fuß, Trommel im Sockelton der Palette, feine roségoldene Kante, zwei cremefarbene Stufen. Der Drehboden hat einen Goldring.
- **Unverändert wie bei den anderen Karussells:** 8 Pferde auf Goldstangen (Sattel `mysticGold`, Mähne im dunkleren Ton), 4 Mondsicheln mit kleinem Licht darüber, 12 Sitze über `addSeat`, Drehung und Auf und Ab über `userData.animateRide`. Der Builder ruft `animateRide(0)` auf.
- **Nachtlicht:** `nightLightOffset` (0, 1,08, 0), `nightLightColor` = Lichtfarbe der Palette, `nightLightPriority` 1. Keine Punktlichter im Builder, keine neuen globalen Effekte.
- **Materialien:** `satin(farbe)` für Blätter, Säule, Mondsicheln und Mähnen. `mysticGold()` für Stangen, Hänger und Tropfen. Für die roségoldenen Kanten `moonBrass()` aus `stationArchitecture.ts`, das Roségold des Mondhauses. `stucco()`/`pastelMaterial` für Sockel und Boden. `calmGlow` für das Licht. Perlmutt läuft über `nacreMaterial` mit `withCloudShadow` und `withMaterialShimmer(…, 'ceramic')` und wird je Farbe einmal angelegt. Statische Teile über `StaticGeometryBatcher` (`add`, dann `flushInto`).

**Farbvarianten** (Klick auf ein gebautes Blütenkarussell schaltet über `seed` weiter, die Bauform bleibt):

| Nr. | Name | Creme-Blätter | Rosé-Blätter | Sockel/Boden | Mähne | Mondsicheln | Licht | 2. Fellfarbe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | Rosenblüte | `#F8EBDC` | `#EFB7C0` | `#F4D8CF` | `#D994A2` | `#F5D99C` | `#FFE2C8` | `#F3C6AB` |
| 1 | Aprikosenblüte | `#F6E6D1` | `#F3BFA6` | `#F6DCC6` | `#DF9F86` | `#F4D590` | `#FFE0B4` | `#EFB7C0` |
| 2 | Altrosa | `#F6E6D1` | `#CF9FA3` | `#EAD0CB` | `#B78089` | `#F2D6A6` | `#FFDCD2` | `#F6E6D1` |
| 3 | Salbeigarten | `#F7ECDD` | `#EAB3B8` | `#D3DCC6` | `#A9BBA0` | `#F4DBA0` | `#FFF0D6` | `#BFCAB2` |
| 4 | Perlmutt | `#FAF3EC` | `#F0D5D6` | `#F3E8DF` | `#DCC0BC` | `#F3E3C6` | `#F4E6FF` | `#E9DCEF` |

Bei Perlmutt sind beide Blattfarben Perlmutt (`nacreMaterial`) statt Satin.

**Geänderte Datei `src/engine/buildingRegistry.ts`** (nur Eintrag `park_carousel` und Imports):
- Neue Imports: `buildBlossomCarousel`, `buildBuiltCarousel`, `buildSurrealCarousel`, `surrealMode` (aus `surrealFlag.ts`).
- `designs` für das Karussell:
  1. `classic` „Karussell“: genau das, was bisher gebaut wurde. Im Surreal-Test ist das das Markisenkarussell (`buildBuiltCarousel`), in Original das gestreifte Original (`buildParkCarousel`). Diese Bauform hängt als einzige von der Ansicht ab, damit neue Karussells mit der Standardwahl genauso aussehen wie vorher.
  2. `star` „Sternenkarussell“ (`buildSurrealCarousel`, bisher nur als Datei vorhanden)
  3. `blossom` „Blütenkarussell“ (`buildBlossomCarousel`)
- Die Beschreibung hat einen Satz zum Blütenkarussell dazubekommen.
- `buildMesh: buildParkCarousel` und `REDESIGNS.park_carousel = buildBuiltCarousel` in `redesigns.ts` sind unverändert. Karussells aus älteren Spielständen haben kein `design` und sehen deshalb weiter genauso aus wie vorher, in beiden Ansichten.

**Rückgängig machen:**
- In `buildingRegistry.ts` beim Karussell die Zeile `{ id: 'blossom', … }` aus `designs` entfernen und den Import von `buildBlossomCarousel` löschen. Danach `src/engine/builders/surreal/blossomCarousel.ts` löschen.
- Gebaute Blütenkarussells haben dann eine unbekannte Bauform. `validDesign` verwirft sie beim Laden, und sie erscheinen wie Karussells ohne Bauform (Markisenkarussell bzw. Original).
- Soll die ganze Auswahl weg: zusätzlich die komplette `designs`-Liste und die Imports `buildBuiltCarousel`, `buildSurrealCarousel`, `surrealMode` entfernen und den Satz zum Blütenkarussell aus der Beschreibung streichen. Dann ist alles wie vor dieser Änderung.

## 40. Achterbahn: Schienenband und Torbögen

Umsetzung von „6 · Fahrgeschäfte behutsam verfeinern“ (Achterbahn) aus `docs/the-fold/Gebaeude.md`. Betrifft alle drei Achterbahnen: Turmbahn, Portalbahn und die frei gebaute Strecke (Station, Schiene, Looping). Die neue Optik gilt nur im **Surreal-Test**. In **Original** zeichnen die Builder weiter die bisherige Schiene über die `ORIGINAL_…`-Funktionen. Der Schalter ist damit zugleich der A/B-Vergleich.

**Unverändert:** Fahrkurven, Streckenlogik (`coasterNetwork.ts`), Loopingkurve, Zeitablauf, Wagen, Sitzplätze der Träumer, Turm der Turmbahn, Ringe der Portalbahn, Bahnhöfe. Die Wagen fahren oben auf dem Band. Die Torbögen stehen darunter und verdecken sie nicht.

**Neue Datei `src/engine/builders/surreal/coasterRibbon.ts`** (gemeinsamer Baukasten):
- `addRibbon()`: durchlaufendes Band, gezogen entlang der Fahrkurve mit dem Rahmen des jeweiligen Builders (eben, mit Kurvenneigung oder mit festem Seitenvektor im Looping). Querschnitt ist ein abgerundetes Rechteck (Eckradius 32 % der kleineren Kante), darauf eine schmalere, helle Oberkante (Eckradius 45 % ihrer Höhe, 35 % ihrer Höhe eingesenkt). Offene Stücke bekommen Endkappen.
- Farben des Bands nach Seed, `RIBBON_ROSES`: Rosé `0xdc94a2`, Rosé-Malve `0xd28ca8`, Rosé-Pfirsich `0xe29c98`. Oberkante `RIBBON_CAP` `0xfbf1e8` (das Perlmutt der Wagen). Beides `satin(farbe)` aus `mysticKit.ts`, also Satinlack mit `withMaterialShimmer(…, 'ceramic')`.
- `addGateArch()`: schlanker Torbogen quer zur Fahrtrichtung. Zwei Beine und ein runder Kopf als ein extrudierter Umriss mit weicher Fase (0.01). Maße `SLIM_ARCH`: halbe lichte Weite 0.13, Bein- und Kopfstärke 0.042, Tiefe 0.05. Dazu eine feine `mysticGold()`-Linie (Torus 0.0055) entlang der Öffnung auf beiden Seiten und helle Füße (0.082 × 0.045 × 0.09, `stoneOf(ARCH_FOOT)` = `0xf5dfcd`). Standardmaterial des Bogens: `satin(ARCH_PORCELAIN)` = `0xf6e6dc`. Der Bogenkopf greift 0.012 in die Unterseite des Bands.
- `archFits()`: Ein Bogen entsteht nur, wenn über dem Boden mindestens 0.22 Bein bleibt, sonst bleibt die alte Stütze.
- `pairHighSupports()`: fasst benachbarte hohe Stützen paarweise zusammen. Ein Bogen steht in der Mitte zweier bisheriger Stützen. Ausgelassene Stellen (Turm, Bahnhof) trennen die Paare.
- `addSlimPost()`: schlanke Porzellanstütze (Radius 0.02 oben, 0.028 unten) mit hellem Fuß und kleiner Goldmanschette, für niedrige Stellen der frei gebauten Strecke.
- `addArchPearl()`: kleine ruhige Lichtperle (`calmGlow`, 0.022) für die Portalbahn.
- Keine Punktlichter, keine neuen globalen Effekte. Alles läuft über `StaticGeometryBatcher`, die Materialien sind zwischengespeichert. Pro Achterbahn kommen höchstens etwa fünf Draw-Calls dazu (Band, Oberkante, Bogen, Gold, Fuß).

**Turmbahn** (`src/engine/builders/surreal/builtCoaster.ts`):
- Band `TURM_RIBBON`: 0.13 × 0.08 (wie der alte Balken, damit die Wagen gleich aufsitzen), Oberkante 0.118 × 0.017. Eben ohne Neigung, 520 Abschnitte.
- Pfeiler alle 0.6 wie bisher. Sind sie höher als `TURM_ARCH_FROM` = 0.85, werden je zwei zu einem Torbogen zusammengefasst. Beim Standardsitz der Strecke werden aus acht hohen Pfeilern an der Ostschleife fünf Bögen. Die Bögen sind in der Putzfarbe der Turmbahn (`stucco(style.wall)`) mit Goldlinie, passend zu Turm und Pfeilern. Niedrige Pfeiler bleiben unverändert.
- Turm, Durchfahrten, Bahnhof und Wagen sind unverändert.
- Neu als Konstanten/Funktionen: `TRACK_W`, `TRACK_H`, `PILLAR_STEP` (Modulebene, gleiche Werte), `pillarKind()`, `addRibbonTrack()`.
- **Alte Fassung:** `ORIGINAL_addBuiltCoasterTrack()` (Putzbalken 0.13 × 0.08 in Wandfarbe, breitere Cremeabdeckung 0.16 × 0.016, tiefer Unterstreifen, Pfeiler alle 0.6).

**Portalbahn** (`src/engine/builders/surreal/surrealCoaster.ts`):
- Band `PORTAL_RIBBON`: 0.15 × 0.09, Mitte 0.005 über der Fahrlinie, Oberkante 0.13 × 0.02. Es neigt sich mit der bestehenden Kurvenneigung (`axesAt`), 360 Abschnitte. Die Oberkante endet 0.065 über der Fahrlinie, die schwebenden Kapseln (Unterseite bei 0.086) bleiben frei.
- Die Pfeiler-Positionen stehen jetzt als `ORIGINAL_PORTAL_PIERS` = 0.12, 0.265, 0.39, 0.56, 0.69, 0.865. Ist die Strecke dort höher als `PORTAL_ARCH_FROM` = 1.0 (0.265, 0.39, 0.56), entstehen daraus zwei Porzellanbögen: einer zwischen 0.265 und 0.39, einer bei 0.56. Die übrigen drei Pfeiler bleiben unverändert.
- Wie bei den Pfeilern schwebt das Band über den Bögen. Zwischen Bogenkopf und tiefster Bandkante bleibt `PORTAL_ARCH_GAP` = 0.075 frei, darin sitzt eine Lichtperle.
- Ringe (Rahmen, Goldring, Lichtringe), Bahnhof und Kapseln sind unverändert.
- **Alte Fassung:** `ORIGINAL_addPortalRail()` (Satinrohr `0xab5f72`, Radius 0.072, zwei goldene Laufkanten mit Radius 0.016).

**Frei gebaute Strecke** (`src/engine/builders/coasterBuilders.ts`):
- Band `TILE_RIBBON`: 0.16 × 0.05, Mitte 0.028 unter der Fahrlinie, Oberkante 0.148 × 0.012 (endet knapp unter dem Wagenboden). Es läuft ohne Unterbrechung über Station, Schienen und Looping (im Looping mit 72 Abschnitten und dem festen Seitenvektor).
- Wo bisher ein A-Bock stand (Strecke höher als `TILE_ARCH_FROM` = 0.75), steht jetzt ein Porzellan-Torbogen, pro Feld einer. Niedrigere Stützen werden zur schlanken Porzellanstütze.
- Die Laterne auf jeder vierten Schiene hängt unter einem Bogen in der Öffnung (0.045 unter dem Scheitel), sonst wie bisher.
- Looping: Kurve und die zwei schrägen Stützen bleiben gleich. Im Surreal-Test sind sie in Porzellan (`satin(0xf6e6dc)`) mit hellen Füßen statt Lack und Marineblau.
- Station, Dach, Zug und Fahrplan sind unverändert.
- **Alte Fassung:** `ORIGINAL_laytrack()` (zwei Lackschienen, Rückgrat, Schwellen, Stützen und A-Böcke). `laytrack()` ruft sie im Original-Modus auf.

**Rückgängig machen:**
- Nur ansehen: Grafikmenü „Gebäude-Redesign“ auf **Original**.
- Dauerhaft für alle drei Bahnen:
  - In `builtCoaster.ts` statt der `surrealMode()`-Weiche immer `ORIGINAL_addBuiltCoasterTrack(…)` aufrufen.
  - In `surrealCoaster.ts` `const surreal = false` setzen. Dann laufen `ORIGINAL_addPortalRail` und `ORIGINAL_PORTAL_PIERS.forEach(pierAt)`.
  - In `coasterBuilders.ts` am Anfang von `laytrack()` immer `ORIGINAL_laytrack(…)` aufrufen. Am Looping wieder `lacquer(PALETTES[…][1])` und `pastelMaterial(NAVY)` verwenden.
  - `coasterRibbon.ts` kann danach bleiben oder gelöscht werden.
- Wird der Surreal-Test-Schalter einmal abgeschafft, die `ORIGINAL_…`-Funktionen in Legacy-Dateien verschieben, nicht löschen.

## 41. Mondarkaden: Reihen aus eingeschossigen Mondhäusern

**Wann:** Mindestens drei eingeschossige Mondhäuser (`pastel_house`, Bauform „moon“, `level` 1, ohne gemischte Geschosse) stehen in einer geraden Reihe auf derselben Terrasse. Alle anderen Häuser und Reihen bleiben unverändert.

**`src/engine/AdjacencyResolver.ts`:**
- Neues Kontextfeld `moonArcade?: { front, centre }`.
- In `classifyEnsemble` stehen `moonRow`, `moonOrder` und `moonCentre`, das Ensemble-Label heißt dann „Mondarkaden“.
- Ohne Weg zeigt die Arkade bei Mondarkaden nach Süd bzw. West (bisherige Zeile bei Gleichstand: Süd bzw. Ost, gilt für Pastellzeilen weiter).

**`src/engine/builders/moonHouse.ts`:** neu `addMoonArcade` und `addMoonArcadeLip`.
- **Bogenfront:** heller Putz `0xfbf0e4` (`ARCADE_PLASTER`), 0,05 tief (`ARCADE_FACE`).
- **Bögen:** ein Bogen pro Feld mit halber Breite 0,31 (`ARCH_HALF`), Kämpfer 0,17, Stich 0,17. In der Mitte halbe Breite 0,33, Kämpfer 0,21, Stich 0,205, mit Goldrand (`TubeGeometry`).
- **Roségoldlinie:** `moonBrass` auf Höhe 0,44, 0,015 hoch, durchgehend.
- **Reihenenden:** voller Endpfeiler bis zur zurückgesetzten Wand.
- **Unter den Bögen:**
  - Bogentür in der Palettenakzentfarbe, Oberlicht `sharedWindowMaterial` und Laterne `sharedLampMaterial` (Radius 0,02).
  - In der Mitte stattdessen Mondauge (`0x814969`, `stationRose`, Goldring 0,162), offener Goldring 0,105 und Lichtperle `orbMaterial(0xffbb95)`, Radius 0,058, schwebend.
- **Dachkante:** vorn und hinten, Putz, 0,034 hoch und 0,028 tief, endet 0,13 vor gerundeten Reihenecken.

**`src/engine/builders/houseModuleBuilder.ts`:** nur wenn `moonArcade` gesetzt ist.
- Die Wand wird mit `moonSlab(e, STOREY)` ohne Rundfenster gebaut, das Mondauge (`addMoonRoom`) entfällt.
- Keine Arkadensäulen, keine Fenster auf der Arkadenseite.
- Das Oberlicht auf dem Dach bleibt nur in der Mitte.
- Nachtlicht unter dem Bogen.

**Rückgängig:** In `classifyEnsemble` die Zeile `if (moonRow) ctx.moonArcade = …` entfernen. Dann greift nichts davon mehr, und die Reihe zeigt wieder die bisherige Zeile mit Säulen und einzelnen Mondhäusern. Für die alte Arkadenrichtung auch die Zeile `if (moonRow && towards(a) === towards(b)) …` entfernen.

**Nachtrag zu 40 (Schienenband als eigene Bauform, deutlicher):**
- **Nicht mehr an den Surreal-Test gekoppelt.** Turmbahn, Portalbahn und frei gebaute Strecken zeigen in beiden Ansichten wieder die bisherige Schiene.
  - Das Schienenband gibt es als zusätzliche Bauformen `tower_ribbon` „Turmbahn · Schienenband“ (`buildBuiltRibbonCoaster`) und `portal_ribbon` „Portalbahn · Schienenband“ (`buildSurrealRibbonCoaster`).
  - Die Achterbahn-Station hat die Bauformen `classic` „Klassische Schiene“ und `ribbon` „Schienenband“. `CoasterRoute.ribbon` in `coasterNetwork.ts` überträgt die Wahl der Station auf alle Schienen und Loopings ihres Rundkurses.
  - In den Buildern steht statt `surrealMode()` jetzt der Parameter `ribbon`.
- **Deutlicher sichtbar** (`coasterRibbon.ts` → `addRibbon`):
  - kräftigere Rosétöne `RIBBON_ROSES = [0xd9708c, 0xc56fa4, 0xe07a7e]` (alte als `ORIGINAL_RIBBON_ROSES`)
  - Band 1,5-mal so breit (`RIBBON_WIDEN`), die Oberkante bleibt auf der Höhe der Wagen
  - helle Oberkante nur noch als schmaler Mittelstreifen (36 % der bisherigen Breite), damit das Band von oben rosé wirkt
  - Goldlinie (`mysticGold`) an beiden oberen Kanten
  - Lichterkette aus Perlen (`calmGlow(0xffe4cc)`, Radius 0,021) alle 0,24 an beiden Seiten
- **Turmbahn mit Schienenband:** weiße Porzellanstützen (`addSlimPost`) und Porzellanbögen statt Putzpfeilern in Wandfarbe.
- **Rückgängig:** Bauformeinträge in `buildingRegistry.ts` entfernen; für den schwächeren Look in `addRibbon` `RIBBON_WIDEN` = 1, `RIBBON_ROSES` = `ORIGINAL_RIBBON_ROSES`, Goldlinie und Perlenschleife entfernen.

## 42. Neue Achterbahn „Mondspirale“ (Bauform `moon_spiral`)

**Neu:** `src/engine/builders/surreal/moonSpiralCoaster.ts` (`buildMoonSpiralCoaster`). Eingetragen als fünfte Bauform von `park_coaster` in `buildingRegistry.ts`. 4 × 3 Felder wie die anderen Achterbahnen.

- **Mond:** großer Perlmutt-Mond (`nacreMaterial(0xf4cfe0)`, Radius 0,42, Höhe 1,22) auf einer schlanken Porzellansäule (`satin(ARCH_PORCELAIN)`) mit hellem Steinfuß und Roségoldring. Um den Mond liegt ein offener Roségoldring (`moonBrass`, 1,55 π, geneigt), daneben schwebt eine Lichtperle (`orbMaterial(0xffbb95)`).
- **Strecke:**
  - Station am Südrand, dann anderthalb Windungen um den Mond von 0,5 auf 1,95 Höhe (Radius 0,95), danach ein weiter Bogen nach Westen hinab und zurück.
  - Schienenband aus `addRibbon` (0,13 × 0,07, verbreitert).
  - Die Spirale hängt an Porzellanarmen (Radius 0,014, Goldknopf am Ende) vom Mond bzw. seiner Säule, ohne Stützen in den Windungen.
  - Außerhalb: schlanke Porzellanstützen, über 0,75 Höhe Torbögen.
- **Bahnhof im Stil des Mondhauses:** Bahnsteig in der Wandfarbe aus `moonPalette(seed)` mit cremefarbener Kante und Goldlinie. Darüber ein gerundetes Dach in der Dachfarbe auf sechs Porzellansäulen, mit opaler Kuppel (`stationRose`) und offenem Roségoldring. Drei Laternen, Treppe im Osten.
- **Wagen:** gerundet, in Wand- und Akzentfarbe der Palette, mit cremefarbenem Rand und Goldlinie, der erste mit Bugleuchte. Drei Wagen mit Sitzen für Träumer (`addSeat`, `pose: 'ride'`), Fahrt und Wartezeit wie bei der Turmbahn.
- **Farben:** Ein Klick wechselt durch die zwölf Mondhaus-Paletten. Das Band nimmt einen der drei Rosétöne.
- **Rückgängig:** Bauformeintrag `moon_spiral` und Import in `buildingRegistry.ts` entfernen, Datei löschen.

## 43. Neues Kettenkarussell „Mondwiege“ (Bauform `moon`)

**Idee:**
- **Von weitem:** ein schlanker, hoher Turm mit einer großen opalen Mondsichel, die schräg wie eine Wiege auf einem roségoldenen Kelch ruht. Darunter eine offene Krone ohne Dach, nur ein schmaler Porzellanring. Darunter zehn Blütenkelche über einer Blütenbühne mit zehn Blättern. Die bisherigen Fassungen haben alle ein geschlossenes Kegeldach.
- **Aus der Nähe:** In der Höhlung der Mondsichel ruht eine leuchtende Perle. Die Sichel wiegt sich langsam (±0,32 rad). Zwischen den Ketten hängen feine Goldgirlanden mit je einem Licht am tiefsten Punkt. Jeder Sitz ist ein Kelch aus fünf nach außen geöffneten Blütenblättern auf einem roségoldenen Fruchtknoten.

**Dateien:**
- Neu: `src/engine/builders/surreal/moonSwingRide.ts` (`buildMoonSwingRide`, `cradlePalette`).
- Geändert: `src/engine/buildingRegistry.ts`, nur im Eintrag `park_swing_ride`: `designs` und ein Satz in der Beschreibung. Dazu die Imports von `buildBuiltSwingRide`, `buildSurrealSwingRide` und `buildMoonSwingRide`.
- Die alten Builder (`flatRideBuilders.ts`, `builtSwingRide.ts`, `surrealSwingRide.ts`) und `redesigns.ts` sind unverändert.

**Bauformen von `park_swing_ride`:**
1. `classic` „Kettenkarussell“: genau das Bisherige. Im Surreal-Test der Markisen-Kettenflieger (`buildBuiltSwingRide`), im Original das Lackmodell (`buildSwingRide`). Spielstände ohne `design` gehen weiter über `meshBuilder` → `REDESIGNS`/`buildMesh` und sehen unverändert aus.
2. `float` „Schwebeschaukel“ (`buildSurrealSwingRide`), bisher nur als Datei vorhanden.
3. `moon` „Mondwiege“ (`buildMoonSwingRide`): sieht in beiden Ansichten gleich aus, nicht an den Surreal-Test gekoppelt. Darum nur modusunabhängige Materialien (kein `orbMaterial`, dessen Leuchten am Surreal-Schalter hängt).

**Farben und Materialien:**
- **Varianten:** 13 über `seed % 13`. Die zwölf Mondhaus-Paletten aus `moonPalette(i)` (Vanille bis Mitternacht), dazu als 13. Variante „Perlmutt“. Ein Klick auf ein gebautes Karussell schaltet weiter, die Bauform bleibt.
- **Bühne:** Palettenwandfarbe (`pastelMaterial`), Mitte Creme `0xfaf0e2`, Roségoldlinie `moonBrass()`.
- **Turm:** Palettendachfarbe (`satin`), Roségoldringe am Fuß und oben.
- **Krone:** Ring, Hülse und fünf Speichen in Porzellan `satin(0xfbf3ea)`. Goldene Innenkante `mysticGold()`, Roségoldringe an der Hülse.
- **Sitze:** Blütenblätter abwechselnd in Wandfarbe und Porzellan. Kelch und Polster in der Akzentfarbe (`satin`), Ring und Knopf in `moonBrass`, Ketten in `mysticGold` (Radius 0,0045).
- **Mond:** Perlmutt (`nacreMaterial(0xfff1e6)` mit schwachem Eigenleuchten 0,16, Wolkenschatten und Keramikschimmer).
- **Licht:** Perle `calmGlow(0xffd6b0)`, Girlandenlichter `calmGlow(0xffd9b4)`.
- **Perlmutt-Variante:** Bühne, Turm, Ring und Sitze aus `nacreMaterial` (Wand `0xeed2dc`, Dach `0xfaf3ec`, Akzent `0xc9a9b8`), Lichter fliederweiß `0xeedcff` / `0xf1e4ff`.
- **Nachtlicht:** `nightLightOffset` (0, 2,38, 0) an der Mondperle, Farbe `0xffd2b0` (Perlmutt `0xe6d8ff`), Priorität 1. Keine eigenen Punktlichter.

**Maße (lokale Einheiten, 2 × 2 Felder):**
- **Bühne:** Blüte mit 10 Blättern, Radius 0,765 ± 0,06 (bis 0,84 mit Fase), 0,077 hoch. Creme-Mitte Radius 0,6.
- **Turm:** Drehkörper, Fuß Radius 0,2, Schaft 0,088 → 0,064, Höhe 2,08 (`TOWER_TOP`).
- **Mondsichel:** Außenkreis 0,38, Innenkreis 0,315, versetzt um 0,165, 0,07 tief mit 0,03 Fase, 0,5 rad geneigt, ruht ab 2,14. Gesamthöhe etwa 2,85. Die Fläche zeigt entlang einer lokalen Achse. So erscheint sie aus jeder diagonalen Spielansicht unter 45°, nie hochkant.
- **Perle:** Radius 0,09.
- **Ring:** innen 0,49, außen 0,6, 0,075 hoch, gerundeter Querschnitt, 40 senkrechte Rippen. Fünf Speichen, Hülse Radius 0,115.
- **Fahrt:** Aufhängung 0,52, Kette 1,0, Ruhehöhe 1,46, Hub 0,34, Auslenkung 0,42 rad (+0,035 Welle). Fahrzyklus `rideCycle(seed, 3.5, 12, 4)` wie bisher.
- **Abstände (gemessen über 60 s Fahrt):** Sitzpunkt höchstens 0,972 von der Achse, mit Kelch etwa 1,03 (bisherige Fassungen 0,945 bzw. etwa 1,02). Tiefster Sitzpunkt 0,43. Ringoberkante bei voller Höhe 1,84, Hülse 1,9, Turmkopf 2,08, Mond ab 2,14.
- **Girlanden:** hängen 0,12 durch, Licht Radius 0,03.
- **Sitze:** zehn Träumer-Plätze (`addSeat`, `pose: 'ride'`), wie bisher.
- **Meshes:** etwa 50 je Karussell. Die bisherigen haben 37 bzw. 49.

**Rückgängig machen:**
- Nur die neue Bauform entfernen: in `buildingRegistry.ts` die Zeile `{ id: 'moon', … }` und den Import von `buildMoonSwingRide` löschen. Gespeicherte Mondwiegen fallen dann über `validDesign` auf das Standard-Kettenkarussell zurück. `moonSwingRide.ts` kann bleiben oder gelöscht werden.
- Ganz auf den Stand ohne Bauform-Auswahl: zusätzlich den ganzen `designs`-Block, die Imports von `buildBuiltSwingRide` und `buildSurrealSwingRide` und den Satz zur Mondwiege in der Beschreibung entfernen.

**Nachtrag 2 zu 40 (Mittellinie des Schienenbands verfeinert):** gilt für alle Bahnen mit Schienenband (Turmbahn · Schienenband, Portalbahn · Schienenband, Stationen mit Bauform „Schienenband“ samt Schienen und Loopings, Mondspirale). In `coasterRibbon.ts`:
- **Farbe:** warmes Perlmuttweiß `RIBBON_CAP = 0xf8e4d6` statt reinem Creme `0xfbf1e8` (jetzt `ORIGINAL_RIBBON_CAP`).
- **Breite:** `RIBBON_LINE_SHARE = 0.27` von `capWidth`, mindestens `RIBBON_LINE_MIN = 0.026` (vorher 0,36 und mindestens 0,035).
- **Sanftes Leuchten am Abend:** neues Material `pearlLineMaterial()`.
  - Tagsüber kein Eigenleuchten.
  - Mit dem Abendglühen (`dreamFxUniforms.uGlow`, `smoothstep(0.18, 0.7)`) leuchtet die Linie leicht in `0xffd8c2` (Stärke 0,55), mit einem langsamen Schimmer, der an der Strecke entlangläuft.
  - Kein Punktlicht, unter der Bloom-Schwelle.
- **Rückgängig:** in `ribbonMaterials` wieder `cap: satin(ORIGINAL_RIBBON_CAP)` verwenden (fertig als `ORIGINAL_ribbonMaterials`) und `RIBBON_LINE_SHARE = 0.36`, `RIBBON_LINE_MIN = 0.035` setzen.

**Nachtrag 3 zu 40 (Baumenü der Achterbahn ausgedünnt, Entscheidung des Nutzers):** Die Turmbahn bleibt ohne Schienenband, die Portalbahn gibt es nur noch mit Schienenband.
- **Im Baumenü** (`park_coaster.designs` in `buildingRegistry.ts`) stehen nur noch `tower` „Turmbahn“, `portal_ribbon` „Portalbahn“ (bisher „Portalbahn · Schienenband“) und `moon_spiral` „Mondspirale“.
- **Neue Option `hidden` an `BuildingDesign`.**
  - `portal` (jetzt „Portalbahn · klassische Schiene“) und `tower_ribbon` („Turmbahn · Schienenband“) sind damit ausgeblendet.
  - Das Menü filtert sie heraus (`HudOverlay.vue`), und `SceneManager.designFor` nimmt sie für neue Bauten nicht mehr.
  - `validDesign` kennt sie weiter: Bereits gebaute Bahnen mit diesen Bauformen behalten ihr Aussehen. Der Code bleibt vollständig erhalten.
- Die Beschreibung der Achterbahn nennt jetzt Turmbahn, Portalbahn mit Schienenband und Mondspirale.
- **Rückgängig:** `hidden: true` an den beiden Einträgen entfernen und die alten Bezeichnungen wieder eintragen.

**Nachtrag zu 42 (Mondspirale überarbeitet nach `docs/the-fold/Opus-Mondspirale.md`):** nur `moonSpiralCoaster.ts`. Bauform `moon_spiral`, 4 × 3 Felder, die zwölf Paletten, Band und Bandmaterialien bleiben gleich. Die erste Fassung liegt unverändert als `ORIGINAL_buildMoonSpiralCoaster` in `legacyMoonSpiralCoaster.ts` (nicht im Menü).

**Strecke**
- Nicht mehr eine Catmull-Rom-Kurve durch 20 Handpunkte. Der Grundriss entsteht aus der Krümmung entlang der Bogenlänge, in dieser Folge:
  1. Bahnsteiggerade 0,86
  2. Klothoide 0,7
  3. sich verengende Spirale, Radius 1,0 → 0,86, 1,36 Windungen
  4. Klothoide 0,55
  5. Gerade an der Nordseite (gelöst, ca. 0,8)
  6. Klothoide 0,55
  7. weiter Bogen über die Westseite (Radius gelöst, ca. 0,95)
  8. Klothoide 0,65 zurück auf die Gerade
- **Nur Linkskurven, kein Gegenbogen, keine Sprünge im Radius.** Die Runde schließt ein kleiner Newton-Löser über die Länge der Nordgeraden und den Radius des Westbogens.
- **Höhe getrennt vom Grundriss:**
  - Bahnsteig eben auf 0,3.
  - Gleichmäßiger Anstieg auf 2,0 mit weichem Beginn und Ende (`easedRamp`).
  - Kurzes fast ebenes Gleiten am Scheitel hinter dem Mond.
  - Eine Abfahrt über die ganze Nordgerade und den Westbogen, die vor dem Bahnsteig wieder eben ausläuft.
  - Steigung höchstens ca. 29 %, Gefälle ca. 44 %.
- Band, Stützen und Wagen nutzen dieselbe Kurve (Kontrollpunkte alle 0,05, `arcLengthDivisions` 4000, 720 Bandschritte). Die Kurve wird einmal pro Spielsitzung berechnet (`moonSpiralTrack()`).

**Mond freigestellt**
- Größer und höher: Radius 0,45, Mitte auf 1,92. Er steht über den vorderen Windungen, der Zug gleitet am Scheitel hinten auf seiner Höhe vorbei.
- Er ruht auf einem schlanken Porzellanstiel in einem Roségoldkelch, mit kleiner Fuge. Die Säule über dem Mond entfällt.
- Die Lichtperle schwebt jetzt über dem Mond statt seitlich.
- Der offene Roségoldbogen bleibt (1,45 π, vom Betrachter weg geneigt).

**Träger**
- Statt 13 radialer Arme gibt es einen gleichmäßigen Takt von Stützen alle 0,8: schlanke Pfosten, Torbögen nur über 1,25 Höhe.
- Eine Stütze darf um bis zu 0,16 ausweichen und steht nur dort, wo im Umkreis von 0,24 (Bogen: 0,37) keine tiefere Strecke liegt.
- Wo das nicht geht, trägt nur an der Rückseite der Spirale ein kurzer Arm vom Mond. Die Vorderseite zur üblichen Kamera bleibt frei.

**Station**
- Kürzer passend zur Geraden: Bahnsteig 1,12 lang.
- Vier statt sechs schlankere Säulen, nach dem Opallicht-Pavillon.
- Dach etwas flacher, Treppe nach Süden am Westende, zwei Laternen.
- Opales Oberlicht mit Roségoldring bleibt.

**Fahrt**
- Zeitprofil ab dem tatsächlichen Haltepunkt (behebt den Versatz zwischen `lapTimes` und `startU`).
  - sanftes Anfahren
  - gleichmäßiger Lift 0,42
  - weiches Abbremsen am Scheitel auf 0,27
  - Tempo aus der Fallhöhe, bis ca. 1,1
  - weiches Abbremsen bis zum Halt
- Die Runde beginnt und endet im Stand am selben Punkt.
- Die drei Wagen halten auf der Geraden. Gemessen: mindestens 0,4 Abstand zum Mond und 0,75 Höhe zwischen kreuzenden Strängen.

**Bilder:** `docs/the-fold/mondspirale-vorher-*.jpg`, `mondspirale-nachher-*.jpg`, `mondspirale-viertel-daemmerung.jpg`.

**Rückgängig:** in `buildingRegistry.ts` für `moon_spiral` `ORIGINAL_buildMoonSpiralCoaster` aus `legacyMoonSpiralCoaster.ts` eintragen.

## 44. Natur selbst setzen: keine automatische Landvegetation mehr

- Entfallen sind die Schalter „Automatische Vegetation“, „Traumvegetation“ und „Sanfte Vegetation“ samt der zufälligen Verteilung (Randwald, Wiesenbäume, Büsche, Lichtblüten, Pflanzen neben Häusern). Die weiche Form gilt jetzt immer. Felsen, Gelände und Gebäude sind unverändert.
- Neu unter „Natur“: Zypresse (4 Varianten), Pinie (3), Trauerweide (3), je 1×1. Der Blütenbaum hat zusätzlich drei gestaffelte Kronen. Code: `singleTrees.ts`.
- „Ufergräser“ zeigt die bisherige Mischung aus Gras, Silberhalmen und Schilfspitzen.

**Bilder:** `docs/the-fold/natur-menue.jpg`, `natur-pavillon-am-fluss.png`.

**Rückgängig:** Die harten Formen und die alte Zufallsverteilung stehen im Git-Stand `ab98528` (`natureBuilder.ts`, `InstancedPropManager.ts`). Die nie committete Traumvegetation liegt als Kopie in `docs/legacy/dreamVegetationBuilder.ts.txt`.

## 45. Bogenrad: Farben der Mondhaus-Paletten und Perlmutt

**Datei:** `src/engine/builders/surreal/builtFerrisWheel.ts`. Gilt für die Bauform `arch` „Bogenrad“ von `park_ferris_wheel` und `park_ferris_wheel_large`.

**Vorher:** vier Farben nach `seed % 4`, aus `BUILT_STYLES` (Lachs, Pfirsich, Rosa) und `PEARL_STYLE` (heller Putz, kein echtes Perlmutt).

**Jetzt:** dreizehn Farben nach `seed % 13` (neue Funktion `archWheelStyle`), wie bei Mondwiege und Mondspirale. Ein Klick auf ein gebautes Rad schaltet eine Farbe weiter.
- **0–11, die zwölf Mondhaus-Paletten aus `moonPalette`:** hell gehalten wie die Dächer, ohne die dunkle Akzentfarbe. Eine erste Fassung mit dunklen Akzenten war dem Nutzer zu dunkel.
  - Ringe in der hellen Dachfarbe
  - Innenring, Turmspitzen und jede zweite Gondel in der Wandfarbe, um 30 % zur Dachfarbe gezogen
  - Türme und Sockel in der Dachfarbe, zu Creme aufgehellt (`roofTone(roof, 0.45)`)
  - übrige Gondeln und Kassenhäuschen ebenso (`roofTone(roof, 0.3)`)
  - Bullaugen mit warmem Licht (`calmGlow(0xffdfac)`)
- **12, Perlmutt:**
  - Ringe in roséfarbenem Perlmutt (`nacreMaterial(0xf0d4df)`)
  - Innenring und Turmspitzen in fliederfarbenem Perlmutt (`nacreMaterial(0xc8b0d8)`)
  - Türme in Elfenbein `0xf8efe8`
  - Gondeln und Kassenhäuschen in Blush `0xf2d9e1` und Flieder
  - Bullaugen mit blassem Roséschein
- **Bestehende Bogenräder** bekommen durch ihren Seed eine der neuen Farben.

**Rückgängig:** In `buildBuiltFerrisWheel` und `buildBuiltGrandFerrisWheel` wieder `buildArchWheel(seed, big)` ohne Stil aufrufen. Die alten Farben sind fertig als `ORIGINAL_buildBuiltFerrisWheel` und `ORIGINAL_buildBuiltGrandFerrisWheel` vorhanden.

## 46. Neuer Spielplatz „Kindheitsgarten“ (Bauform `garden`)

**Dateien:**
- neu: `src/engine/builders/surreal/dreamPlayground.ts` mit `buildDreamPlayground` und `gardenStyle`
- `src/engine/buildingRegistry.ts`: `park_playground` hat jetzt Bauformen
  - `classic` „Traum-Spielplatz“: das Bisherige, unverändert
  - `garden` „Kindheitsgarten“: neu

**Idee:** Der Spielplatz soll klar ein Kindheitsspielplatz bleiben, in der weichen Formsprache des Mondhauses, mit nur einem einzigen Mond.

**Von weitem:** ein Spielturm mit runder Kuppel und gewellter Rutsche, ein Schaukelgerüst, eine Wippe, ein runder Sandkasten und eine Drehscheibe. Alles steht auf einem hellen Boden mit runden Ecken (1,82 × 1,82, Eckradius 0,24), umgeben von einem niedrigen Rand. Der Rand ist im Süden in der Mitte offen und hat dort zwei Torpfosten mit Roségoldkugeln.

**Aus der Nähe:**
- Spielturm: Deck auf 0,34, Brüstungen, ein rundes Fenster mit Roségoldrahmen, das abends schwach leuchtet, eine Leiter im Westen und eine Kuppel mit Radius 0,22.
- Rutsche: glasiert, 0,16 breit, mit zwei sanften Wellen und Seitenwangen.
- Federwippe: eine Ente auf einer Spiralfeder, die wippt.
- Sandkasten: Sandburg, Eimer, Schaufel und vier kleine Fußspuren im Sand, die in der Mitte aufhören.
- Drehscheibe: in zwei Spielzeugfarben, mit Haltering, dreht sich langsam.
- Wippe: mit Roségoldgriffen.
- Sonst: zwei Bänke und eine Laterne am Tor (Nachtlicht).
- Einziges Mondmotiv: eine kleine Roségold-Mondsichel als Wetterfahne auf der Kuppel.

**Farben, 13 Stück nach `seed % 13`, ein Klick schaltet weiter:**
- **0–11, Mondhaus-Paletten:**
  - Gestelle in der Dachfarbe
  - Brüstungen, Boden und Rand in dieser Farbe zu Creme aufgehellt (`roofTone` 0,45 / 0,62 / 0,2)
  - Rutsche, Kuppel und Wippe in der Wandfarbe, um 30 % zur Dachfarbe gezogen
  - Spielzeug (Schaukelsitze, Ente, Drehscheibe, Eimer, Bänke) in den Dachfarben der Paletten +4 und +8, damit es bunt wie ein echter Spielplatz wirkt
  - Jeder Ton wird auf mindestens Pastellhelligkeit angehoben (HSL-Helligkeit ≥ 0,74, bei Rutsche und Kuppel ≥ 0,68) und bekommt etwas Sättigung (≥ 0,3 bis 0,5). So wird Mitternacht nicht dunkel und Vanille nicht grau.
- **12, Perlmutt:**
  - Rutsche, Wippe und Kuppel in Perlmutt (`0xf0d4df` rosé, Kuppel `0xc8b0d8` flieder)
  - Gestelle in `0xf3e6e2`, Spielzeug in Blush `0xf2d9e1` und Flieder `0xd9c8e8`
  - Randkappen, Ketten und Leitersprossen in hellem Perlmutt
- **Materialien:** Rutsche und Spielzeug als Satin (`satin`), Gestelle als Putz (`stucco`), Akzente in `moonBrass`, Licht über `calmGlow`. Keine Punktlichter.

**Bewegung:** Schaukeln wie bisher; die Wippe ±0,16 rad; die Drehscheibe mit 0,45 rad/s; die Ente nickt ±0,14 rad und schwankt ±0,06 rad.

**Sitze für Träumer:** 2 Schaukeln, 2 auf der Wippe, 2 auf der Drehscheibe, 1 auf der Ente, 4 auf den Bänken.

**Rückgängig:** Den Eintrag `garden` aus `designs` von `park_playground` entfernen. Gebaute Kindheitsgärten fallen dann auf den Traum-Spielplatz zurück. Der alte Builder `playgroundBuilder.ts` ist unverändert.

## 47. Neue Teetassen „Teekränzchen“ (Bauform `porcelain`)

**Dateien:**
- neu: `src/engine/builders/surreal/porcelainTeacups.ts` (`buildPorcelainTeacups`, `teaPalette`)
- geändert: `src/engine/buildingRegistry.ts`, nur der Eintrag `park_teacups` (Bauformen, Beschreibung) und drei Imports
- unverändert: `buildTeacups` (`flatRideBuilders.ts`), `builtTeacups.ts`, `surrealTeacups.ts`, `redesigns.ts`

**Konzept:**
- Von weitem: eine große weiße Untertasse als Drehscheibe mit farbigem Rand und Roségold-Lippe. Darauf stehen vier große glasierte Tassen mit Henkel auf eigenen kleinen Untertassen. In der Mitte steht eine hohe Teekanne, darüber schwebt ein leuchtender Dampfring. Es gibt keine Eckpfosten.
- Aus der Nähe: Die Kanne steht auf einem Stövchen, einem Porzellankäfig aus acht Stäben mit einem Teelicht. Der Deckelknauf ist eine kleine Perle, die knapp über dem Deckel schwebt. Das ist das einzige Mondhaus-Detail. Auf der Lippe der Untertasse sitzen zwölf kleine Lichter, auf dem Boden ist eine gemalte Rosette aus zwölf Blättern.

**Farben und Materialien** (nach `seed % 12`, ein Klick auf ein gebautes Fahrgeschäft schaltet eine Farbe weiter):
- **0–10:** die elf hellen Mondhaus-Paletten aus `moonPalette` (Vanille bis Malve). Mitternacht ist hier zu dunkel und entfällt.
  - Hauptfarbe ist die Dachfarbe: Rand der Untertasse, jede zweite Tasse, Kannendeckel
  - Zweitfarbe ist die Wandfarbe, um 30 % zur Dachfarbe gezogen: übrige Tassen, Kannenkörper, Ausguss, Henkel
  - Vanille: Zweitfarbe ist die Akzentfarbe, zur Hälfte zu Creme aufgehellt (`roofTone(accent, 0.5)`)
  - keine dunklen Akzentfarben
- **11, Perlmutt:** Rosé `0xf0d4df`, Flieder `0xd9c8ea`, Porzellan `0xfaf2ee`, jeweils über `nacreMaterial` mit Wolkenschatten und Keramikschimmer. Das Licht ist blass rosé `0xffe8f0`.
- Porzellan `0xfcf5ec` für Boden, Tasseninnenwände, kleine Untertassen und Stövchen
- Glasur über `satin(farbe)`. Tassenboden und Sitzring sind in der Tassenfarbe glasiert, damit man die Farbe auch von oben sieht.
- Roségold `moonBrass()` sparsam: Tassenrand, Lippe und Innenlinie der Untertasse, Band am Kannendeckel
- Licht über `calmGlow(0xffe2bc)`: Dampfring, Perlenknauf, Teelicht, zwölf Lippenlichter. Tagsüber ein schwacher Schein, abends glühen sie. Es gibt keine eigenen Punktlichter. Das Nachtlicht ist über `userData.nightLightOffset` (Teelicht) angemeldet, `nightLightColor 0xffd9a8`, Priorität 0,8.

**Maße** (Feld = 1):
- Untertasse: Radius 0,965, Lippe auf 0,19, Boden auf 0,115
- Tassen: 4 Stück auf Radius 0,57, Randradius 0,29, Randhöhe 0,26 über dem Boden. Die Henkel reichen bis Radius 0,97. Kleine Untertassen: Radius 0,29.
- Stövchen: Radius 0,15, Höhe 0,24
- Teekanne: Radius 0,235, Oberkante etwa 0,81
- Perle: Radius 0,038 auf 0,86
- Dampfring: Radius 0,22 auf etwa 0,995, wippt um ±0,035
- Gesamthöhe: etwa 1,04, die alten Fassungen sind etwa 0,7 hoch
- 12 Sitze für Träumer, drei je Tasse, Blick zur Tassenmitte (bisher 10). Gleicher Fahrzyklus `rideCycle(seed, 3, 12, 3.5)`.
- Draw-Calls: 18 Meshes (Untertasse mit Kanne 5, je Tasse 3, Dampfring 1). Zum Vergleich: Original 20, Teehaus-Tassen 19, Mondschalen 25. Etwa 21 000 Dreiecke, das Original hat 13 700.

**Bauformen von `park_teacups`** (neu angelegt):
1. `classic` „Teetassen“: genau das Bisherige. Im Surreal-Test die Teehaus-Tassen (`buildBuiltTeacups`), im Original die lackierten Tassen (`buildTeacups`). Gebäude ohne Bauform sehen über `REDESIGNS` unverändert aus.
2. `moon_bowls` „Mondschalen“ (`buildSurrealTeacups`)
3. `porcelain` „Teekränzchen“ (`buildPorcelainTeacups`), nicht an den Surreal-Test gekoppelt

**Rückgängig:** In `buildingRegistry.ts` beim Eintrag `park_teacups` den Block `designs` und die drei Imports `buildBuiltTeacups`, `buildSurrealTeacups` und `buildPorcelainTeacups` entfernen, dann die Beschreibung auf den ersten Satz kürzen. Danach `porcelainTeacups.ts` löschen oder liegen lassen. Bereits gebaute Teekränzchen zeigen dann wieder die Standardfassung, weil die Bauform unbekannt ist.

## 48. Neue Wellenrutsche „Porzellanwellen“ (Bauform `porcelain`)

Zusätzliche Bauform der Wellenrutschen (`park_wave_slides`, 2×3, Schwimmbad). Die bisherige Fassung bleibt unverändert und wählbar.

**Konzept.** Von weitem: ein breites, gerades Band aus drei nebeneinanderliegenden Bahnen, das in drei ruhigen Wellen von einem Starthäuschen auf einem gerundeten Putzturm in ein breites, eckig-gerundetes Becken gleitet. Seitlich führt eine gerade Treppe mit roségoldenen Handläufen hinauf. Aus der Nähe: glasierte Bahnen mit hellen Porzellanstegen und laufendem Wasserfilm, ein Starthäuschen mit weichen Ecken, Bogenfront und Bogentür zur Treppe, auf dem Dach das opale Oberlicht des Mondhauses (einziges Mond-Detail). Das Becken hat weiße Fliesen, einen Perlmuttrand, eine roségoldene Leiter und zwei Perlenleuchten auf Porzellanpollern.

**Dateien**
- `src/engine/builders/surreal/porcelainWaveSlides.ts` (neu): `buildPorcelainWaveSlides`, `waveSlidePalette`.
- `src/engine/buildingRegistry.ts`: Import und `designs` im Eintrag `park_wave_slides`, Beschreibung ergänzt.
- Unverändert: `parkBuilders.ts` (`buildWaveSlides`), `redesigns.ts` (kein Surreal-Eintrag für die Wellenrutschen).

**Farben und Materialien**
- Farbe über `seed`, ein Klick schaltet um eins weiter: zehn helle Mondhaus-Paletten in der Reihenfolge Kirschblüte, Lagune, Aprikose, Flieder, Mimose, Himmelblau, Salbei, Koralle, Blauregen, Malve, danach Perlmutt (11 Varianten). Vanille (zu nah am Porzellan) und Mitternacht (zu dunkel) fehlen bewusst.
- Bahnen: Dachfarbe zu 40 % zur Wandfarbe gezogen, `satin()` (glasiertes Porzellan). Stege, Wandkronen und Endkappen: Porzellan `0xfbf3ea` (`satin`). Turm und Häuschen: Dachfarbe zu 40 % Richtung Creme (`roofTone`, `pastelMaterial`). Deck, Dach, Stufen, Sockel: Creme `0xfbf1e6`.
- Perlmutt: Bahnen `nacreMaterial(0xf0d4df)` mit Wolkenschatten und Keramikschimmer, Turm Elfenbein `0xf8efe8`.
- Beckenrand in allen Varianten Perlmutt `nacreMaterial(0xfbf3ec)`, Becken außen `poolTileMaterial()`, Wasser `poolWaterMaterial(true)`.
- Roségold `moonBrass()` für Handläufe, Leiter, Stützenkragen und Oberlichtring, Oberlichtkuppel `stationRose()`.
- Lichter: `calmGlow(0xffdcb8)` für die Perlenlampe im Häuschen, zwei Fensterschlitze im Turm und zwei Pollerperlen. `nightLightOffset` am Häuschen, `nightLightColor 0xffd9b4`, Priorität 1. Keine Punktlichter, keine neuen globalen Effekte.
- Wasserfilm auf den Bahnen: eigenes kleines Shader-Material (hell aqua, ruhige Schlieren), ein Mesh für alle drei Bahnen.

**Maße (lokal, Ursprung Mitte, Becken im Süden)**
- Bahnen: 3 × 0,32 breit, Mitte bei x = 0,14, Gesamtbreite ca. 1,02 m, Start auf 1,25, drei Wellen (Amplitude 0,075) bis z = 0,70 auf 0,19, Auslauf bis z = 0,92 über dem Wasser.
- Turm 1,16 × 1,20 × 0,50, Häuschen 0,34 hoch mit Dach bis ca. 1,63, Oberlicht bis ca. 1,70.
- Treppe: 11 Stufen, 0,25 breit, auf der Westseite von z = 0,22 bis −0,90.
- Becken: 1,80 × 1,04, Eckenradius 0,22, Wasser auf 0,128, Rand bis 0,16.
- Mit Schwimmbecken südlich laufen die Bahnen wie bei der alten Fassung bis z = 1,78 ins Becken, mit drei Spritzern und ohne eigenes Becken.

**Funktion wie bisher.** `slidePath` auf der mittleren Bahn (Träumer rutschen), `bubbleEmitter` über dem eigenen Becken, `animateRide` für die Spritzer beim Anschluss an ein Schwimmbecken.

**Leistung.** 11 Meshes je Exemplar (alte Fassung: 10), statische Teile über `StaticGeometryBatcher`, alle Materialien je Farbe zwischengespeichert.

**Bauformen von `park_wave_slides`**
- `classic` „Wellenrutschen“: `buildWaveSlides`, genau das Bisherige (auch für Rutschen ohne gespeicherte Bauform).
- `porcelain` „Porzellanwellen“: `buildPorcelainWaveSlides`, nicht an den Surreal-Test gekoppelt.

**Rückgängig machen.** In `buildingRegistry.ts` den Import `buildPorcelainWaveSlides` und den Block `designs: [...]` im Eintrag `park_wave_slides` entfernen und die Beschreibung auf „Zwei nebeneinanderliegende Wasserbahnen mit gemeinsamem Auslaufbecken.“ zurücksetzen, dann `src/engine/builders/surreal/porcelainWaveSlides.ts` löschen. Gebaute Porzellanwellen fallen dann auf die klassische Fassung zurück (`validDesign` verwirft die unbekannte Bauform).

## 49. Neue Spiralrutsche „Porzellanschnecke“ (Bauform `porcelain`)

Die Spiralrutsche (`park_spiral_slide`, 2×3, Schwimmbad) hat eine zweite Bauform. Die bisherige Rutsche bleibt unverändert als erste Bauform `classic` („Spiralrutsche“) wählbar. Die neue Bauform ist nicht an den Surreal-Test gekoppelt und sieht in beiden Ansichten gleich aus.

**Konzept.** Von weitem: ein weich gerundeter Putzturm in einer hellen Mondhaus-Farbe mit einem kleinen opalen Dach auf vier schlanken Porzellansäulen. Eine breite, halb offene Porzellanröhre schraubt sich in gut eineinhalb gleichmäßigen Windungen um den Turm und läuft gerade in ein rundes, türkisfarbenes Becken mit Perlmuttrand aus. Aus der Nähe: Perlmutt in der Röhre, kurze Porzellanarme tragen sie vom Turm, Schlitzfenster steigen wie die Treppe im Inneren nach oben, unten eine Tür mit roségoldenem Bogen, an der Südseite unter der Startplattform ein rundes Fenster mit einer ruhig leuchtenden Perle (das einzige Mond-Detail). Abends leuchten die Perle, eine Lampe unter dem Dach, die Treppenfenster und zwei kleine Lampen am Beckenrand.

**Kurve.** Wie bei der Mondspirale wird der Grundriss aus der Krümmung entlang der Bogenlänge aufgebaut (kurze Gerade, Klothoide, Kreis mit Radius 0,55 über 1,62 Windungen, Klothoide, Gerade). Der Radius springt nie, die Röhre neigt sich in den Kurven sanft nach innen (bis 0,26 rad). Die Höhe wird getrennt darübergelegt: waagerecht an der Plattform, gleichmäßiges Gefälle, waagerechter Auslauf über dem Wasser. Röhre, Träger und die Rutschbahn der Träumer nutzen dieselbe Kurve.

### Dateien

- `src/engine/builders/surreal/porcelainSpiralSlide.ts` (neu): `buildPorcelainSpiralSlide`, `porcelainSlidePalette`, `porcelainSlideTrack`.
- `src/engine/buildingRegistry.ts`: Import und Eintrag `park_spiral_slide` (Beschreibung ergänzt, `designs` mit `classic` und `porcelain`).
- `parkBuilders.ts` und `moonSpiralCoaster.ts` sind unverändert.

### Farben und Materialien

- 12 Farbvarianten über `seed`, ein Klick auf eine gebaute Rutsche geht eine weiter (Bauform bleibt):
  - 0–10: die Mondhaus-Paletten Vanille, Lagune, Aprikose, Flieder, Mimose, Himmelblau, Kirschblüte, Salbei, Koralle, Blauregen, Malve. „Mitternacht“ ist ausgelassen, weil sie zu dunkel ist.
  - Turm und Dachplatte: Dachfarbe der Palette, 30 % zu Creme aufgehellt (Hauptfarbe).
  - Röhre außen: Dachfarbe, 35 % zur Wandfarbe hin, als `satin()` (glasiertes Porzellan).
  - Tür, Sockelband, Lampenpfosten: Wandfarbe der Palette. Der dunkle Türakzent der Mondhaus-Paletten wird nicht benutzt.
  - 11: Perlmutt. Turm Elfenbein `0xf8efe8`, Röhre außen rosé Perlmutt `0xf0d4df`, Tür und Sockel helles Flieder `0xd8c6e6`.
- Röhre innen und Beckenrand: `nacreMaterial(0xfbf1ee)` mit Wolkenschatten, Keramikschimmer und schwachem Eigenlicht (0,2), damit es im Schatten hell bleibt. Eine Materialvariante für alle Perlmuttteile.
- Säulen und Tragarme: `satin(0xfbf3ea)`. Kanten, Geländer, Fensterring, Leiter: `moonBrass()`. Dach-Kuppel und Fensterscheibe: `stationRose()`. Becken: `poolTileMaterial()`, Wasser `poolBasinWaterMaterial()` (wie die Schwimmbecken).
- Licht: `calmGlow(0xffdcb6)` für Perle, Dachlampe und Beckenlampen, `sharedWindowMaterial` für die Treppenfenster. `nightLightOffset` unter dem Dach, `nightLightColor` `0xffd9a8`. Keine eigenen Punktlichter.

### Maße (lokal, Feld = 1)

- Turm: Mitte (−0,31 | −0,74), halbe Breite 0,235, Eckradius 0,11, Plattform 1,86, Dach auf 2,26, Kuppel bis etwa 2,43.
- Röhre: Innenradius 0,10, Wand 0,022, Öffnung ±1,86 rad (etwas mehr als eine Halbschale), Länge im Grundriss etwa 7,7. Start auf 1,87 an der Südseite des Turms, Ende 0,24 über dem Becken.
- Becken: Mitte (0,06 | 0,80), Halbachsen 0,80 × 0,60, Wasser auf 0,137.
- Grenzt im Süden ein Schwimmbecken an, entfällt das eigene Becken wie bei der alten Fassung. Die Röhre läuft dann bis z = 1,78 ins Nachbarbecken, mit Spritzwasser (`addSplash`).
- Funktional wie die alte Fassung: `userData.slidePath` für die Träumer, `bubbleEmitter`, Wasserfläche mit `waterSurface`/`noAO`, Eingänge weiter Ost/West.

### Bauformen

| id | Name | Builder |
| --- | --- | --- |
| `classic` | Spiralrutsche | `buildSpiralSlide` (bisherige Fassung, Standard für alte Spielstände) |
| `porcelain` | Porzellanschnecke | `buildPorcelainSpiralSlide` |

### Leistung

13 Meshes je Rutsche (alte Fassung: 9). Zwei davon sind die glatten Röhrenschalen. Sie laufen nicht durch den Batcher, der die Normalen flach machen würde, sind aber als `batchStatic` markiert und werden inselweit gebündelt. Gemessen mit `renderer.info.render.calls` in der Testwelt: Die erste Porzellanschnecke kostet etwa 9 Draw-Calls, jede weitere etwa 3. Die erste alte Rutsche kostet etwa 5, jede weitere etwa 2.

### Rückgängig machen

1. In `buildingRegistry.ts` beim Eintrag `park_spiral_slide` die Zeile `{ id: 'porcelain', … }` entfernen, dazu den Import von `buildPorcelainSpiralSlide`. Die Beschreibung auf den ersten Satz kürzen. Den `designs`-Block kann man ganz entfernen.
2. `src/engine/builders/surreal/porcelainSpiralSlide.ts` löschen oder als Studie behalten.
3. Gespeicherte Rutschen mit `design: 'porcelain'` fallen danach auf den Standard-Builder zurück (`meshBuilder` in `redesigns.ts`), sobald die Bauform unbekannt ist.

## 50. Baumenü: Okulus-Sanktuarium heraus, Säulenrund wird eine Tempel-Bauform

**Datei:** `src/engine/buildingRegistry.ts`.
- **`oculus_sanctuary`** (Okulus-Sanktuarium) hat jetzt `retired: true`. Es steht nicht mehr im Baumenü, gebaute Sanktuarien bleiben unverändert.
- **`rib_pyramid`** (Tempel) hat die neue Bauform `rotunda` „Säulenrund“ mit `buildPillarRotunda` aus `templeProposals.ts`, unverändert. Die Beschreibung des Tempels nennt sie jetzt mit.
- **`pillar_rotunda`** (eigenständiges Säulenrund) hat `retired: true`. Bereits gebaute bleiben unverändert stehen.

**Rückgängig:** die beiden `retired: true` entfernen und den Eintrag `rotunda` aus den Tempel-Bauformen streichen.

**Nachtrag zu §48 und §49: hellere Türme.** Auf Wunsch des Nutzers aufgehellt. Die Kamera sieht die Türme meist von ihrer Schattenseite, deshalb wirkten sie grau.
- **Neu in `src/engine/builders/buildingBuilders.ts`:** `shadeLiftedPastel(color, lift)`, gleicher Putz wie `pastelMaterial`, dazu ein schwaches Eigenlicht in der eigenen Farbe (`emissive = color`, Stärke `lift`).
- **Porzellanschnecke** (`porcelainSpiralSlide.ts`): Der Turm nutzt `shadeLiftedPastel(palette.tower, 0.16)`, bei Perlmutt 0,22.
- **Porzellanwellen** (`porcelainWaveSlides.ts`):
  - Turm und Starthäuschen nutzen `shadeLiftedPastel(style.wall, 0.16)`, bei Perlmutt 0,22.
  - Die Wandfarbe ist stärker zu Creme gezogen (`roofTone(roof, 0.5)` statt 0,4).
- **Geprüft:** bei Tag deutlich heller; in der Dämmerung kein sichtbares Leuchten.
- **Rückgängig:** an beiden Stellen wieder `pastelMaterial(…)`, bei den Porzellanwellen wieder `roofTone(p.roof, 0.4)`.

**Nachtrag 2 zu §48 und §49: Rutschen enden über dem Wasser.** Auf Wunsch des Nutzers: Die Bahnen liefen vorher lange flach über der Wiese und endeten kurz hinter dem Beckenrand. Jetzt reicht das Becken weiter unter die Rutsche, und das Ende ragt deutlich über das Wasser.
- **Porzellanwellen** (`porcelainWaveSlides.ts`):
  - Becken `POOL` vorher `{ x: 0, z: 0.89, hx: 0.9, hz: 0.52 }`, jetzt `{ x: 0.2, z: 0.7, hx: 0.72, hz: 0.71 }`. Es reicht damit bis unter die letzte Welle und liegt neben dem Treppenfuß.
  - Bahnende ohne Nachbarbecken bei z 0,86 statt 0,92.
- **Porzellanschnecke** (`porcelainSpiralSlide.ts`):
  - Becken vorher `BX 0.06, BZ 0.8, BRX 0.8, BRZ 0.6`, jetzt `BX 0.08, BZ 0.64, BRX 0.78, BRZ 0.76`.
  - Der Auslauf endet bei `BZ + 0.06` statt `BZ − 0.12`, also etwa in der Beckenmitte.
  - Das Röhrenende liegt 0,06 über dem Wasser statt 0,1.
- **Unverändert:** Mit einem Schwimmbecken im Süden laufen die Rutschen wie bisher ins Nachbarbecken.
- **Rückgängig:** die alten Werte oben wieder eintragen.

## 51. Baumenü: Tempel der Morgenröte heraus

Die Bauform `dawn` („Tempel der Morgenröte“) des Tempels ist nicht mehr im Baumenü wählbar. Zur Auswahl bleiben Sonnenhof, Rippen-Pyramide und Säulenrund. Die Beschreibung des Tempels nennt sie nicht mehr. Bereits gebaute Tempel der Morgenröte bleiben unverändert stehen, `buildDawnTemple` bleibt im Code.

**Rückgängig:** in `buildingRegistry.ts` beim Eintrag `dawn` das `hidden: true` entfernen und den Namen wieder in die Beschreibung aufnehmen.

## 52. Neuer Soundtrack „The Fold“ (kein Grafikthema, aber zum Rückgängigmachen notiert)

**Dateien:**
- neu: `src/engine/foldScore.ts`
- `src/engine/AudioManager.ts`: Schalter `MUSIC_STYLE`, Tape-Wobble

**Stück:**
- 72 bpm, D-Dur, keine Drums, live im Browser synthetisiert, ohne Audiodateien.
- Ein Zyklus dauert etwa 2:40 Minuten und wiederholt sich dann:
  1. Intro: Flächen und Klavier
  2. Hook A
  3. Antwort B
  4. Hook A noch einmal, mit leiser Terz-Begleitung im E-Piano
  5. ruhige Atempause nur mit Flächen
- Harmonien A: Dmaj9 · F♯m7 · Gmaj7 · Asus4 · Bm11 · F♯m7 · Gmaj7 · A7sus4
- Harmonien B: Gmaj7 · A6/9 · F♯m7 · Bm11 · Em9 · F♯m7 · Gmaj7 · Asus4

**Klänge:**
- Juno-artige Flächen: zwei um ±7 Cent verstimmte Sägezähne je Ton, Tiefpass, langsamer Stereo-Chorus
- weicher Sinus-Bass
- Vintage-E-Piano: FM mit Verhältnis 1, gebrochene Akkorde, leichtes Tremolo
- Glocken-Lead: FM mit Verhältnis 3,5 und leiser Oktave, punktiertes Achtel-Echo, spätes Vibrato
- eigener dunkler Hall von 5,2 s
- Tape-Wobble des Musikkanals für diesen Stil: 0,32 Hz, etwa ±5 Cent; vorher 0,15 Hz und unter 1 Cent

**Abends** (Tageszeit gegen Nacht): Die Flächen werden dunkler gefiltert, Glocke und Klavier leiser. Spät abends spielt der wiederholte Hook eine Oktave tiefer.

**Geprüft:**
- Offline-Rendering über 165 s: Spitze 0,28, keine ungültigen Werte. RMS: Intro 0,047, Hooks 0,063, Atempause 0,032.
- Im Spiel läuft die Musik ohne Konsolenfehler.

**Umschalter:** Im Lautstärke-Fenster gibt es die Zeile „Stück“ mit den Optionen „The Fold“ und „Klassisch“. Sie blendet ohne Neuladen um und wird in `dreamcore_audio_prefs_v1` als `musicStyle` gespeichert.
- „Klassisch“ spielt die alten Flächen in D-Lydisch, die Dreitonmotive und den alten Tape-Wobble (`ORIGINAL_TAPE_RATE`, `ORIGINAL_TAPE_DEPTH`) unverändert.
- „The Fold“ beginnt beim Zurückschalten wieder mit dem Intro.
- Voreinstellung ist `DEFAULT_MUSIC_STYLE = 'fold'` in `AudioManager.ts`.

**Rückgängig:** Bei der Voreinstellung `DEFAULT_MUSIC_STYLE` reicht es, `'original'` einzutragen.

## 53. Surreal-Test-Schalter entfernt

**Dateien:**
- `src/engine/surrealFlag.ts`: neue Konstante `SURREAL_ALWAYS_ON = true`. `setSurrealFlag` lässt den Schalter damit immer an.
- `src/components/HudOverlay.vue`: Die Zeile „Gebäude-Redesign · Surreal-Test / Original“ unter „Grafik & Anzeige“ ist entfernt.
- `src/App.vue`: Ältere Spielstände, in denen der Schalter auf „Original“ stand, zeigen jetzt ebenfalls den surrealen Look.
- `src/engine/buildingRegistry.ts`: In der Beschreibung des Bahnhofs ist „Im Surreal-Test“ gestrichen.

**Originale:** Nichts ist gelöscht. Die Original-Builder, Paletten und `ORIGINAL_*`-Werte stehen unverändert im Code, ebenso die `REDESIGNS` in `redesigns.ts` und alle Abfragen von `surrealMode()`. Sie werden nur nicht mehr erreicht. Das Verschieben in eigene Legacy-Dateien steht noch aus.

**Rückgängig:**
1. In `surrealFlag.ts` `SURREAL_ALWAYS_ON = false` setzen.
2. In `HudOverlay.vue` unter „Grafik & Anzeige“ vor „Leistungsdaten“ wieder einfügen:
```html
<div class="toggle-row">
  <span>Gebäude-Redesign</span>
  <button type="button" class="pill-toggle" :class="{ on: graphicsOptions.surrealRedesign }"
    aria-label="Gebäude-Redesign" :aria-pressed="graphicsOptions.surrealRedesign"
    @click="emit('update-graphics', 'surrealRedesign', !graphicsOptions.surrealRedesign)">
    {{ graphicsOptions.surrealRedesign ? 'Surreal-Test' : 'Original' }}
  </button>
</div>
```

## 54. Original-Bauwerke in Legacy-Dateien verschoben

Der surreale Look ist seit §53 der Standard. Jetzt liegen die ganzen Original-Bauwerke aus dem alten „Original“-Modus in eigenen Dateien unter `src/engine/builders/legacy/`. Sie sind nicht mehr registriert und werden deshalb auch nicht mit ausgeliefert. Am heutigen Look ändert sich nichts.

| Bauwerk | Originaler Builder (jetzt Legacy) | Standard-Builder |
|---|---|---|
| Karussell (`park_carousel`, auch Bauform „Karussell“) | `ORIGINAL_buildParkCarousel` in `legacy/originalParkCarousel.ts` | `buildBuiltCarousel` |
| Kettenkarussell (`park_swing_ride`, auch Bauform „Kettenkarussell“) | `buildSwingRide` in `legacy/originalFlatRides.ts` | `buildBuiltSwingRide` |
| Teetassen (`park_teacups`, auch Bauform „Teetassen“) | `buildTeacups` in `legacy/originalFlatRides.ts` | `buildBuiltTeacups` |
| Wassersäule mit Wolke (`water_column`) | `ORIGINAL_buildWaterColumnMesh` in `legacy/originalWaterColumn.ts` | `buildPlainWaterColumn` |
| Achterbahn ohne gewählte Bauform | `buildBuiltCoaster` (bleibt als Bauform „Turmbahn“) | `buildSurrealCoaster` |
| Kapelle ohne gewählte Bauform | `buildDreamChapel` (bleibt als Bauform „Klassische Kapelle“) | `buildSurrealChapel` |

**Weitere Änderungen:**
- `REDESIGNS` in `redesigns.ts` ist leer. Ein Kommentar dort nennt die frühere Zuordnung.
- `flatRideBuilders.ts` enthält nur noch den gemeinsamen Fahrzyklus `rideCycle`.
- Damit die Legacy-Datei sie nutzen kann, werden aus `parkBuilders.ts` jetzt `lacquer`, `cylinder`, `glow`, `beam` und `setMotion` exportiert.
- Aus `liminalBuilders.ts` wird jetzt `waterColumn` exportiert.

**Noch nicht verschoben:** einzelne Farbwerte (`ORIGINAL_*`) und eingebaute Code-Zweige mit `surrealMode()`/`calm` in Häusern, Läden, Penthouse, Bahnhof, Gleisen, Toren, Sprungturm, Rutschen und Portalbahn. Sie sind abgeschaltet, aber im Code erhalten.

**Rückgängig:** Die Legacy-Builder wieder importieren und in `buildingRegistry.ts` als `buildMesh` der Typen bzw. Bauform `classic` eintragen. Oder sie mit der alten Zuordnung wieder in `REDESIGNS` aufnehmen und `SURREAL_ALWAYS_ON = false` setzen.
