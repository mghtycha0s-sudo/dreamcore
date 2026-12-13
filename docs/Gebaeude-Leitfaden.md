# Dreamcore Haven · Neue Gebäude

## Auftrag zum Kopieren

> Lies `docs/Gebaeude-Leitfaden.md` und betrachte die Bilder des Mondhauses als Stilreferenz. Baue **[Gebäudename und Idee]** für **[Breite × Tiefe]** Felder in **[Kategorie]** auf **[Land, Wasser oder Ufer]**. Gewünscht sind **[Farben, Materialien, besondere Details, Funktion und Varianten]**. Übertrage die Gestaltung des Mondhauses auf die Funktion und Silhouette des neuen Gebäudes.
>
> Integriere das Gebäude in Baumenü, Vorschau und Spielwelt. Nutze die gemeinsamen Materialien für die passenden Effekte, das bestehende Batching und die gespeicherten Grafikschalter. Bewahre bestehende Gebäude, Spielstände und lokale Änderungen. Prüfe TypeScript und Build. Teste im Browser kurz die Platzierung, Drehung und Wirkung bei Tag und Dämmerung mit Materialschimmer an und aus. Nenne Einschränkungen und geänderte Dateien. Kein automatischer Commit oder Push.

Im selben Repository genügt der Verweis auf diese Datei. Bei einem neuen Chat ohne Projektzugriff die Datei und den aktuellen Quellstand mitgeben. Die Pfade unten beziehen sich auf das Vue-/Three.js-Projekt.

## Stilreferenz für neue Gebäude · Das Mondhaus

| [Bei Tag](the-fold/5-mondhaus-tag.jpg) | [In der Dämmerung](the-fold/5-mondhaus-daemmerung.jpg) |
| --- | --- |
| ![Gerundeter Baukörper und tiefes Rundfenster](the-fold/5-mondhaus-tag.jpg) | ![Lichtperle und schmale, warme Fenster](the-fold/5-mondhaus-daemmerung.jpg) |

Das Mondhaus ist die gestalterische Referenz für künftige Gebäude und Gebäudevarianten. In der schrägen Spielansicht erkennt man es am offenen Ring auf dem Dach. Aus der Nähe entdeckt man die schwebende Perle. Diese beiden Blickabstände sind der Prüfstein für einen neuen Entwurf.

- **Silhouette.** Große, ruhige Putzflächen, weich gerundete Außenecken und echte Tiefe in der Fassade. Eine wiedererkennbare Form von der Fassade auf dem Dach aufgreifen. Gemeinsame Wände schließen bündig an.
- **Farben.** Fassade, helleres Dach und dunklere Tür bilden eine abgestimmte Familie. Die [zwölf Paletten bei Tag](the-fold/5-farben-tag.jpg) und [bei Abendlicht](the-fold/5-farben-abend.jpg) zeigen die Bandbreite. Helle Sockel, opales Glas und sparsame Kanten aus Roségold verbinden unterschiedliche Farbtöne.
- **Ein ungewöhnliches Detail.** Dem Gebäude eine eigene Idee geben. Beim Mondhaus schwebt eine Perle im Fenster, bei einer Schwimmhalle könnte eine Lichtlinie knapp über dem Becken schweben. Kreisfenster und Kuppel gehören zur Identität des Mondhauses. Andere Gebäudetypen dürfen eigene Formen finden.
- **Licht.** Öffnungen bleiben am Tag über Schatten lesbar. Abends glühen einzelne Lichtquellen im Inneren. Das vorhandene filmische Leuchten und den Materialschimmer nutzen, die globale Lichtstärke beibehalten.

Die Umsetzung steht in [moonHouse.ts](../src/engine/builders/moonHouse.ts) und [houseModuleBuilder.ts](../src/engine/builders/houseModuleBuilder.ts). Der Stil gilt für künftige Entwürfe. Bestehende Modelle bleiben bis zu einem eigenen Auftrag erhalten.

## Sonne, Mond und Schatten

Die [Geschichte von Dreamcore Haven](Lore.md) beginnt mit Heimweh nach einem unbekannten Zuhause. Für einen neuen Entwurf hilft die Frage, was ein Träumer hier wiedererkennt, was er verdrängt hat oder was ihm plötzlich klar wird. Das Mondhaus bleibt die gemeinsame Stilreferenz für alle drei Motive. Auch ein sonniges Gebäude kann einen Schatten haben.

Die folgende Zuordnung beschreibt die erzählerische Rolle bereits vorhandener Bauwerke. Die Orte können diese Geschichte allein über ihre Gestaltung erzählen. Die Beispiele für neue Szenen weiter unten sind Entwürfe.

| Motiv | Bauwerke in Haven | Zusammenhang und Gestaltung |
|---|---|---|
| **Mond · persönliche Erinnerung** | Mondhaus, Mondarkaden, Mondobservatorium mit Sichelwarte | Im Haus erinnert sich ein Einzelner. In den Arkaden entdecken Nachbarn, dass sie dieselbe Erinnerung teilen. In der Sternwarte suchen sie ihren Ursprung am Himmel. Perlmutt, Rundfenster, reflektiertes Licht und einzelne schwebende Perlen verbinden die Orte. |
| **Mond · Erinnerung im Wasser** | Poolrooms, Poolcore-Becken, Versunkene Perle, Spiegel-Leuchtturm | Wasser bewahrt Bilder, deren Herkunft unklar bleibt. Bogenfolgen, Licht unter der Oberfläche und Spiegelungen lassen Räume größer erscheinen, als sie von außen sein können. |
| **Mond · vertraute Bewegung** | Mondrad, Mondspirale, Mondwiege | Der Vergnügungspark erinnert an unbeschwerte Nachmittage. Die sanfte Wiederholung darf zugleich tröstlich und ein wenig wehmütig wirken. |
| **Schatten · das Verdrängte** | Tür ins Nichts, Treppe ins Nirgendwo, Telefonzelle, Traumkapelle | Ein anderer Himmel, eine Treppe ohne Ziel, ein abgehobener Hörer, eine Glocke ohne Klöppel. Eine einzige vertraute Handlung bleibt unvollendet. Tiefe Laibungen, Flieder, dunkles Perlmutt und ein warmer Lichtrest bewahren die Geborgenheit. |
| **Sonne · das erste Erkennen** | Tempel der Morgenröte | Die Sonne hebt sich aus dem Nebel. Die Stufen fangen nacheinander Licht. Ein weiter Horizont und eine klare Blickachse machen das Erwachen schon aus der Entfernung lesbar. |
| **Sonne · Heimkehr und Befreiung** | Sonnenhof, Rippen-Pyramide | Im Sonnenhof steht die räumliche Sonnenkugel im Mittelpunkt. Die Rippen-Pyramide rahmt das Licht mit gestuften Linien. Heller Stein, Apricot und feine Goldkanten lassen dem Licht die Hauptrolle. |

### Wie die Orte zusammenhängen

- **Vom Mondhaus zum Sonnenhof.** Die kleine Perle im privaten Fenster und die große Sonnenkugel im offenen Hof können denselben Funken zeigen. Im Haus entdeckt ihn ein Träumer. Im Hof können ihn alle sehen.
- **Vom Pool zum Schatten.** Eine Schattenarchitektur kann die verborgene Gestalt eines vertrauten Gebäudes sein. Im Wasser der Poolrooms könnte sich ein zusätzlicher Bogengang spiegeln. Im Fenster eines Mondhauses könnte ein Zimmer erscheinen, an das sich der Bewohner erst später erinnert.
- **Vom Bahnhof zum Aufbruch.** Bahnhof, Bahnsteig und Parkbank sind Orte des Wartens. Wer dort sitzt und wem er zuwinkt, entscheidet über die Bedeutung der Szene. Der [Entwurf zum letzten Wagen](Lore.md#szenenentwurf--der-letzte-wagen) verbindet den Bahnhof mit der Begegnung eines Träumers mit seinem Schatten.

Gewöhnliche Wohn- und Ladenkomplexe, Wege, Brücken und der Laternenpavillon dürfen vertraute Alltagsorte bleiben. Gerade dort fällt eine leise Abweichung auf. Bei einem neuen Gebäude genügt ein prägnantes Detail. Es braucht weder ein aufgemaltes Symbol noch die Zuordnung aller Dekorationen zu einer Gruppe.

### Uhren und Zeit

Haven hat einen wiederkehrenden Tageslauf. Die Träumer orientieren sich am Licht, an Begegnungen und an der Ankunft der Züge. **Uhren zeigen keine ablesbare Uhrzeit.** Die „Uhr ohne Zeiger“ trägt zwölf Striche, die schwebende Bahnhofsuhr zwölf Perlen und der klassische Uhrturm vier roséfarbene Punkte je Seite. Kleine Zifferblätter wie am Bahnsteig können leer bleiben. Die Gehäuse wirken gepflegt und vollständig. Auch neue Fahrpläne und Anzeigetafeln können mit Ortszeichen und Licht statt Minutenangaben arbeiten.

**Saturn bleibt eine offene Idee.** Falls das Motiv hinzukommt, steht der geschlossene Ring für Wiederkehr und Grenzen. Der Schatten gehört zum persönlichen Erleben eines Träumers. Die beiden Motive können sich am selben Ort begegnen. Die Schattenarchitektur behält ihren Namen.

## Welches Material passt?

**Ein Materialname oder eine ähnliche Farbe aktiviert keinen Effekt.** Das Gebäude bekommt die benötigten Shader über die folgenden Funktionen. Bereits vorbereitete Materialien direkt wiederverwenden.

| Bauteil | Im Builder verwenden | Wirkung |
| --- | --- | --- |
| Fassade, Putz und Stuck | `pastelMaterial(farbe)` oder `houseWallMaterial(farbe, anteilCreme)` | Feine Putzvariation, weicher Kantenschimmer, Wolkenschatten, Wasserlicht und indirektes Licht |
| Fenster mit Räumen | `batch.add(sharedWindowMaterial, geometrie, { pos })` | Fensterlicht, Raumtiefe und gelegentlich eine andere Tageszeit. Der Batcher hinterlegt automatisch die Positionen für indirektes Licht. |
| Glaswand oder Glasdach | `createRibbedGlass(dreamFxUniforms.uTime, dreamFxUniforms.uGlow)` | Geriffeltes transparentes Glas mit stilisierter Lichtbrechung |
| Tiefes Schaufenster | `createDeepWindow(dreamFxUniforms.uTime, dreamFxUniforms.uGlow)` | Gestaffelte Laibung mit Parallaxe und Licht im Inneren |
| Fliesen und Chrom | `poolTileMaterial()` und `chromeMaterial()` | Glasierte Kacheln mit matten Fugen bzw. metallische Glanzkanten |
| Porzellan und Gold | `satin(farbe)` und `mysticGold()` | Gemeinsame Oberflächen der Fahrgeschäfte mit warmem Glanz |
| Eigene Keramik oder Messing | `withMaterialShimmer(material, 'ceramic')` bzw. `'metal'` | Blickwinkelabhängige Glanzkanten auf Standard- oder Physical-Materialien |
| Wege und Sockel | `pavingMaterial(0)` | Gemeinsame Pflastertextur mit Umgebungslicht |

Die Funktionen stehen in [buildingBuilders.ts](../src/engine/builders/buildingBuilders.ts), [architectureGlass.ts](../src/engine/shaders/architectureGlass.ts), [liminalBuilders.ts](../src/engine/builders/liminalBuilders.ts), [mysticKit.ts](../src/engine/builders/surreal/mysticKit.ts) und [materialShimmer.ts](../src/engine/shaders/materialShimmer.ts).

## Beispiel für ein Gebäude auf einem Feld

Das Beispiel zeigt die Anschlüsse für ein schmales Pförtnerhaus mit Putz, Fenstern und Messingdach. Als neue Datei unter `src/engine/builders/` verwenden und den Builder in der Registry eintragen.

~~~ts
import * as THREE from 'three';
import { StaticGeometryBatcher, houseWallMaterial, sharedWindowMaterial } from './buildingBuilders';
import { withCloudShadow } from '../shaders/cloudShadow';
import { withMaterialShimmer } from '../shaders/materialShimmer';

// Einmal für alle Exemplare erstellen. Die Reihenfolge erhält die Lichteffekte.
const brass = withMaterialShimmer(withCloudShadow(new THREE.MeshPhysicalMaterial({
  color: 0xe3c27f, metalness: 0.55, roughness: 0.32, clearcoat: 0.55
})), 'metal');

export function buildGatehouse(seed: number): THREE.Group {
  const root = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const wall = houseWallMaterial(seed % 2 ? 0xf3a7bb : 0xa9dcc0);
  root.userData.bounceColor = wall.color;
  batch.add(wall, new THREE.BoxGeometry(0.78, 0.62, 0.72), { pos: [0, 0.31, 0] });
  batch.add(brass, new THREE.BoxGeometry(0.9, 0.055, 0.84), { pos: [0, 0.65, 0] });
  for (const x of [-0.18, 0.18]) {
    batch.add(sharedWindowMaterial, new THREE.BoxGeometry(0.22, 0.24, 0.018),
      { pos: [x, 0.35, 0.365] });
  }
  batch.flushInto(root);
  return root;
}
~~~

### Einbau in die Spielwelt

1. In [buildingRegistry.ts](../src/engine/buildingRegistry.ts) den Builder importieren und unter einer neuen stabilen ID in `BUILDING_REGISTRY` registrieren. Schlüssel und `id` müssen übereinstimmen. Ergänze `label`, `description`, `iconSvg`, `category`, `footprint`, `placementRule`, `maxLevel`, `previewHeight` und `buildMesh`. Für das Beispiel passen `city`, `{ w: 1, d: 1 }`, `land`, Stufe 1 und Höhe 0,68. Das HUD liest die Registry direkt.
2. Der Builder erhält `seed`, `level` und optional `adjacency`. Er liefert eine neue Gruppe je Gebäude. Ein Feld entspricht einer Welteinheit. Der Ursprung liegt mittig am Boden. Der [SceneManager](../src/engine/SceneManager.ts) setzt die Weltposition, die Terrassenhöhe und die Drehung. Plane die Geometrie in lokalen Koordinaten und lasse Platz zum Nachbarfeld.
3. Nutze für reproduzierbare Varianten `createRng(seed)` aus [prng.ts](../src/utils/prng.ts). Die Vorschau muss auch ohne Nachbarn funktionieren. Bei mehreren Bauformen prüfe `designs` und [redesigns.ts](../src/engine/redesigns.ts). Eine gewählte Bauform hat Vorrang vor dem alternativen Builder im Surreal-Modus.

### Material, Licht und Leistung

- **Eigene Materialien** einmal pro benötigter Variante anlegen und wiederverwenden. Für Wolkenschatten, indirektes Licht und Wasserlicht zuerst `withCloudShadow(material)` aufrufen. Der Schimmer allein ergänzt diese Effekte nicht. Die Spezialfälle `'plaster'` und `'tile'` benötigen passende Shaderdaten bzw. die Kacheltextur. Dafür die fertigen Funktionen oben verwenden.
- **Fenster** einzeln über `batch.add` mit der originalen Instanz von `sharedWindowMaterial` einsetzen. `addRepeated` und direkte Meshes richten die Fensterkoordinaten und IDs nicht ein. Für geriffeltes Glas das Shader-Material einmal zwischenspeichern, die UVs der Glasflächen erhalten und die Flächen wie im [Glashallen-Builder](../src/engine/builders/glassHallBuilder.ts) zusammenfassen.
- **Farbaustausch** braucht einen Empfänger und eine Quelle. Putz nimmt Licht über das Material auf. Mit `root.userData.bounceColor = wall.color` gibt er die Fassadenfarbe weiter. Die Farbkarte behandelt eine Quelle ungefähr wie ein einzelnes Feld. Bei großen Gebäuden können lokale Untergruppen entlang der Fassade je eine Quelle tragen.
- **Nachtlicht** bei Bedarf über `root.userData.nightLightOffset` als lokalen `THREE.Vector3`, `nightLightColor` als Hexzahl und `nightLightPriority` anmelden. Die Szene wählt bis zu sechs Punktlichter aus. Priorität ab 2 beeinflusst auch die Streuung im erweiterten Bodennebel.
- **Becken** mit einer separaten Wasserfläche aus `PlaneGeometry` oder `CircleGeometry` bauen. Setze am gefüllten Wassermesh `userData.waterSurface = true` und `userData.noAO = true`. Die Lichtkarten nutzen die wirkliche Wasserhöhe. Bei einem leeren Becken die Wasserfläche weglassen.
- **Batching** bündelt statische Teile über `flushInto`. Gleiche, unveränderte Standardformen können über `addRepeated` laufen. Eigene Shader-Erweiterungen müssen vorhandene `onBeforeCompile`-Hooks und den Programmschlüssel erhalten. Die Builder dürfen gemeinsam genutzte Materialien beim Entfernen eines Gebäudes nicht entsorgen.

### Kurze Abnahme

Mit `npx tsc --noEmit` und `npm run build` prüfen. Im separaten Browserprofil dieselbe Kamera für den Vergleich verwenden. Unter **Atmosphäre → Licht & Effekte** den Materialschimmer umschalten. Kontrolliere die Fenster bei Dämmerung, die Fassade bei Tag, das Bauraster und die Drehung. Ein zweites gleiches Gebäude hilft, unerwartete zusätzliche Draw-Calls zu erkennen. Nach Versetzen oder Abriss sollte am alten Ort kein Farbfleck bleiben.
