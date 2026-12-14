# Prisma – Übergabe nach Schritt 6

Dreamcore Haven · `mghtycha0s-sudo/dreamcore` · Die Schritte 4 bis 6 basieren auf `main` bei `7d9e1fb` mit den Schritten 1 bis 3 und dem Effektmenü. Bis einschließlich Schritt 5 geprüft. Schritt 6 ist ungetestet.

Prisma soll die vertraute Stadt beim Spazieren nach und nach fremd wirken lassen. In der Goldenen Stunde leuchten Fassaden wie von innen, während der Fluss ins Violette kippt. Die Wege, Figuren und Silhouetten bleiben klar erkennbar.

## Ausprobieren

* **P** blendet Prisma in etwa 1,5 Sekunden ein. Erneut **P** schaltet es sofort aus. Das funktioniert im Diorama und im Spaziermodus.
* Im Diorama erscheint das Menü unter dem Tageszeitregler, beim Spazieren rechts unter der Kameraauswahl. Jede Effektzeile ist anklickbar. Kurze Erklärungen stehen direkt im Menü, längere erscheinen beim Darüberfahren. Die Überschrift klappt die Liste ein und aus. Das Ein/Aus-Symbol beendet Prisma.
* **F** schaltet die kräftigeren Farben, Lichtschleier und schillernden Kanten aus Schritt 1. Die anderen Effekte bleiben unabhängig davon sichtbar.
* **B** blendet bei aktivem Prisma die atmende Architektur samt Perlmuttschimmer ein oder aus. Die Farben von Schritt 1 bleiben aktiv. Die letzte Wahl gilt bis zum Neuladen. Am besten im Spaziermodus an den Ladenarkaden oder der Kuppel des Mondobservatoriums vergleichen.
* **K** schaltet die kaleidoskopischen Muster unabhängig von **B**. Beide sind beim ersten Einschalten von Prisma aktiv. Zum Vergleich im Morgengrauen am Mondobservatorium oder vor den Ladenarkaden stehen bleiben und einige Sekunden auf die Wände schauen.
* **M** oder ein Klick auf **Verschmelzung** schaltet den Lichtsaum an ausgewählten Fugen. Er ist beim ersten Einschalten aktiv. Zum Vergleichen **F**, **B** und **K** ausschalten. In der Goldenen Stunde vor dem Blumenladen leicht nach oben schauen und ein paar Schritte seitwärts gehen. Zwei feine Lichtlinien treffen sich über dem Bogen und laufen am Gesims wieder auseinander. Im Morgengrauen ist der Farbwechsel am Ring unter der Kuppel des Mondobservatoriums besonders deutlich.
* **L** oder ein Klick auf **Nachbilder** schaltet die farbigen Abbilder bewegter Formen. Sie sind anfangs aktiv. Im Spaziermodus **V** drücken, bis die eigene Figur zu sehen ist. Mit **A** und **D** vor den Läden hin und her laufen, dann stehen bleiben. Beim Richtungswechsel sieht man noch kurz die früheren Körperhaltungen. In der Ich-Perspektive am Wegrand stehen bleiben und einen Träumer vorbeilaufen lassen. Im Diorama nah an einen belebten Weg heranzoomen.
* **H** oder ein Klick auf **Himmelsgeometrie** schaltet die leuchtenden Ringe, Bögen und Fünfecke am Himmel. Sie sind anfangs aktiv. In der Dämmerung beim Spazieren nach oben schauen. Im Diorama herauszoomen, bis neben der Insel genug Himmel zu sehen ist.
* **+** und **−** regeln die Stärke in Zehnerschritten von 10 bis 100 Prozent. Beim ersten Einschalten sind es 80 Prozent. Nach dem Neuladen ist Prisma wieder aus.
* Die Einstellungen für Prismenlicht, Traum-Bloom und Filmisches Leuchten bleiben erhalten. Bei reduzierter Bewegung im Betriebssystem ruhen Farbdrift, Gebäudebewegung und Schimmer. Die Nachbilder verschwinden, Rosetten und Lichtsaum bleiben statisch sichtbar.

## Wie Schritt 1 funktioniert

* `src/engine/Prisma.ts` verwaltet Tasten, Stärke, Einblendung und die gemeinsame Farbpalette. `src/engine/SceneManager.ts` bindet das pro Szene ein. Es gibt keinen neuen Eintrag im Spielstand.
* `src/engine/dreamMoods.ts` liefert die interpolierte Position zwischen Morgen, Tag, Gold, Dämmerung, Nacht und wieder Morgen. Prisma mischt damit Schatten-, Perlmutt- und Lichtfarbe.
* `src/engine/shaders/prismaGrade.ts` erhält in `dreamGradeShader.ts` das lineare HDR-Bild. Vier zusätzliche Texturabfragen bei aktivem Effekt erfassen Kontrastkanten. Die hellsten Lichtkerne behalten ihre Farbe.
* `src/engine/shaders/dreamBloomPass.ts` färbt beim filmischen Leuchten die vorhandenen Lichtschleier. Es gibt keinen zusätzlichen Renderdurchgang. Die Benutzeroberfläche bleibt unverändert.

## Wie Schritt 2 funktioniert

* `src/engine/shaders/prismaArchitecture.ts` benennt die beteiligten Gebäudetypen. `SceneManager` markiert ihre Geometrie beim Erstellen. `aPrismaBase` enthält die Höhe des Sockels in Hundertsteln einer Welteinheit. Null hält Wege, Bäume und Fahrgeschäfte ruhig, auch wenn sie ein Material mit einer Fassade teilen.
* Der Vertexshader folgt einem langsamen räumlichen Wellenfeld. Die Bewegung nimmt zum Dach hin zu. Putz und andere Materialien mit `vCloudWorld` erhalten fließende Lichtbänder mit einem kühlen Schimmer an den Kanten. Die ursprüngliche Weltposition verankert sie auf dem Gebäude.
* `src/engine/BuildingBatches.ts` trennt wiederverwendete Geometrien nach Sockelhöhe innerhalb desselben Batches. Die Umgebungsverdeckung folgt der Bewegung. Für die Sonne bleibt die vorhandene Schattenkarte der ruhenden Gebäude erhalten. Bei langen Schatten kann deren Rand daher leicht von der bewegten Silhouette abweichen.
* `Prisma.update` steuert `uPrismaBreath` und `uPrismaPhase`. Die GPU übernimmt die Animation in den vorhandenen Renderdurchgängen. Kamera, Kollisionen, Picking und Spielstand bleiben unverändert.

## Wie Schritt 3 funktioniert

* `src/engine/shaders/prismaKaleidoscope.ts` spiegelt einen Kreisausschnitt zu einer achtblättrigen Rosette. In jedem Blatt wiederholt sich das Motiv verkleinert. Die Mitte wechselt zwischen Sonnenscheibe und Sichel. Ein langsam wandernder Lichtschleier gibt immer nur Teile der Zeichnung frei.
* `prismaArchitecture.ts` nutzt für das Muster die unverformte Position `vCloudWorld` und die Sockelhöhe `vPrismaBase`. Betroffen sind Putz und glasierte Materialien der markierten Gebäude. Fensterlichter, Wege, Fluss und Himmel behalten ihre eigenen Shader. Die Berechnung läuft im vorhandenen Material ohne zusätzliche Texturabfragen. Bildschirmableitungen steuern die Linienbreite und blenden die feinen Wiederholungen in der Ferne aus.
* `Prisma.ts` regelt die Muster über `uPrismaPattern` unabhängig von `uPrismaBreath`. Die gemeinsame Phase und die drei Farbtöne folgen weiterhin Prisma. Bei ausgeschaltetem Prisma entfallen die Musterberechnungen.

Geprüft mit `npx tsc --noEmit` und `npm run build`. Vite meldet die bestehende Warnung zur Größe des Hauptbundles. Browserkurztest für Schritt 3 im Morgengrauen im Diorama und in der Ich-Perspektive bei 80 und 100 Prozent. Zusätzlich lokal geprüft wurden die Tastenschalter, reduzierte Bewegung, Übergänge der fünf Farbpaletten und die Gruppierung von Geometrien auf verschiedenen Terrassen. Es gab keine Leistungsmessung.

## Wie Schritt 4 funktioniert

* Die Gebäudebauer markieren jeweils die Teile, die sich berühren. Bei Wohn- und Ladenarkaden sind das der Bogen mit seiner Zierleiste und das Geschossband darüber. Bei der klassischen Sternwarte und der Sichelwarte trifft die runde Wand auf das Gesims unter der Kuppel. Neue Kontaktstellen müssen im jeweiligen Builder angegeben werden.
* `StaticGeometryBatcher` in `src/engine/builders/buildingBuilders.ts` setzt vor dem Zusammenfassen der Teile das Attribut `aPrismaJoint`. Drei Bytes pro Vertex speichern die lokale Höhe und den Radius in Hundertsteln einer Welteinheit sowie die Seitenmaske in der Reihenfolge Nord, Ost, Süd, West. Eine leere Maske bezeichnet einen Ring. Radius null sperrt unbeteiligte Teile, auch im selben Material. `preparePrismaBuilding` ergänzt die Nullwerte für die gemeinsamen Batches.
* `src/engine/shaders/prismaArchitecture.ts` übergibt die lokale Position relativ zur Fugenhöhe und das Profil an `prismaFusion.ts`. Die räumliche Entfernung begrenzt den Saum auf höchstens 0,125 Welteinheiten. Die unverformte Weltposition `vCloudWorld` gibt beiden Seiten dieselbe Farbe und Bewegung. Der Shader mischt das diffuse Licht und setzt zwei Glanzlinien, deren Breite und Sichtbarkeit den Pixelabstand berücksichtigen. Geometrie, Fensterlicht und die Maske für filmisches Leuchten bleiben erhalten.
* Der Farbfilter erhält das HDR-Bild ohne verlässliche Szenentiefe. Die Geländetextur beschreibt Boden und Wasser. Nebel und Umgebungsverdeckung sind im Spaziermodus aus. Daher läuft der Effekt direkt im Gebäudematerial ohne Bildschirmkopie, zusätzliche Texturabfragen oder Renderdurchgänge. Eine Überdeckung im Kamerabild erzeugt keinen Kontakt.
* `Prisma.update` steuert `uPrismaFusion` unabhängig von den drei älteren Schaltern. Der Wechsel über **M** dauert 0,65 Sekunden. **P** setzt auch diesen Wert sofort auf null. Bei reduzierter Bewegung bleibt `uPrismaPhase` stehen. Die Auswahl gilt bis zum Neuladen.

## Prüfung von Schritt 4

`npx tsc --noEmit` und `npm run build` waren erfolgreich. Vite meldet weiter die Größe des Hauptbundles. Chrome zeigte dieselben Shader-Warnungen wie vor der Änderung zu Wasserreflexion und FXAA. Es gab keine neuen Shader- oder Laufzeitfehler.

Im Diorama und in der Ich-Perspektive wurden Taste und Menü, **M** allein, das Zusammenspiel mit **F**, **B**, **K**, die Stärke von 80 bis 100 Prozent, der sofortige Stopp über **P**, reduzierte Bewegung und das Neuladen geprüft. Bei seitlicher Bewegung blieb der Saum an den Ladenarkaden. Im direkten Bildvergleich vor dem Blumenladen blieb der geprüfte Himmelsausschnitt frei von Farbänderungen über drei von 255 Kanalstufen.

Bei festgehaltener Szene blieben Draw-Calls und Dreieckszahl für den Hauptdurchlauf einschließlich Nachbearbeitung mit und ohne **M** gleich. Die gesonderte Flussspiegelung ist in diesen Werten nicht enthalten.

| Ansicht | Draw-Calls aus / an | Dreiecke aus / an |
| --- | ---: | ---: |
| Diorama über dem Ladenviertel | 90 / 90 | 197 627 / 197 627 |
| Spaziergang vor dem Blumenladen | 58 / 58 | 102 504 / 102 504 |
| Klassische Sternwarte | 61 / 61 | 106 581 / 106 581 |
| Sichelwarte | 61 / 61 | 112 405 / 112 405 |

Kurzmessung mit **M** allein bei 80 Prozent in der Startstadt mit 192 Gebäuden, Chrome bei 1280 × 720 auf einer GeForce RTX 3060 Ti. Über jeweils zwei Sekunden erreichte das Diorama 59,9 FPS und der Spaziermodus 60,0 FPS. Das entspricht dem Ausgangsstand auf diesem Rechner. Größere Städte und andere GPUs wurden nicht vermessen.

## Bedienung erweitern

`src/engine/Prisma.ts` steuert alle Effekte. Tastenkürzel und Klicks laufen über `control`. Der `SceneManager` übergibt mit `onPrismaChange` nur Zahlen und Wahrheitswerte an `App.vue`. Der Wert `null` blendet das Menü aus. `src/components/PrismaPanel.vue` wird sowohl in `HudOverlay.vue` als auch in `WalkOverlay.vue` verwendet. Bei einem neuen Effekt den Zustand, die Aktion, das Tastenkürzel und die Zeile in `effects` ergänzen. `uPrisma` steuert jetzt ausschließlich die Farbeffekte. Für unabhängig schaltbare Effekte die gemeinsame Stärke in `update` nutzen.

Im Browser geprüft wurden Klicks, Tastenkürzel, Einklappen und der Ansichtswechsel. Die Grenzen für die Stärke und die Systemoption für reduzierte Bewegung wurden zusätzlich per Steuerungstest geprüft.

## Wie Schritt 5 funktioniert

* `src/engine/shaders/prismaTrails.ts` sichert Farbe und Tiefe der Szene vor Nebel, Umgebungsverdeckung und Bloom. Ein WebGL2-Kopiervorgang hält das aktuelle Bild und bis zu fünf frühere Aufnahmen in einer Textur für Farbe und einer für Tiefe. Pro Aufnahme sind es höchstens 1280 × 720 Pixel, insgesamt rund 42 MiB bei voller Größe. Bei ausgeschaltetem **L** gibt der Renderdurchgang den Speicher frei.
* Alle 145 Millisekunden bleibt eine Aufnahme stehen. `dreamGradeShader.ts` blendet die früheren Silhouetten mit einem schmalen farbigen Rand ein. Sie klingen nach spätestens 725 Millisekunden aus. Es gibt keinen zusätzlichen Draw-Call und keine Rückkopplung von Nachbildern in die nächste Aufnahme.
* Der Shader prüft, wo die früher sichtbare Oberfläche bei der heutigen Kameraposition liegen würde. So bleiben feste Gebäude bei Schwenks weitgehend scharf und nähere Wände verdecken die Spur. In der Außenansicht dient die frühere Kopfposition als Bezugspunkt, damit die Kamera die Spur der eigenen Figur nicht mitzieht.
* Es gibt keine Liste zugelassener Objekttypen. Querbewegungen vor einem weiter entfernten Hintergrund sind am deutlichsten. Bewegungen auf die Kamera zu, transparente Lichter ohne eigene Tiefe und Überschneidungen können schwächere oder unvollständige Spuren ergeben. An sehr dünnen Kanten sind einzelne Fehlpixel möglich.
* `Prisma.ts` steuert **L** unabhängig von **F**, **B**, **K** und **M**. Beim Ausschalten, Kamera- oder Kartenwechsel, Tabwechsel und bei reduzierter Bewegung beginnt die Bildfolge neu.

## Prüfung von Schritt 5

`npx tsc --noEmit` und `npm run build` waren erfolgreich. Die bekannte Vite-Warnung zur Bundlegröße und die Shader-Warnungen zu Wasserreflexion und FXAA bleiben bestehen. Chrome meldete keine neuen Laufzeit- oder WebGL-Fehler.

Geprüft wurden Diorama, Ich-Perspektive, Außenansicht, der Richtungswechsel mit **A** und **D**, ein Kettenkarussell, die Menüzeile, Tasten, Stärke, reduzierte Bewegung und das Freigeben der Texturen. Bei einer kontrolliert bewegten Figur war 0,9 Sekunden nach dem Anhalten kein Bildunterschied mehr messbar. Beim Schwenk über die ruhende Szene blieben 34 von 921 600 Pixeln mit mehr als drei Stufen Abweichung in einem Farbkanal. Eine Säule vor dem Laden verdeckte die Abbilder.

Die Startstadt mit 192 Gebäuden erreichte in Chrome bei 1280 × 720 auf einer GeForce RTX 3060 Ti mit **L** allein 59,9 FPS im Diorama und 60 FPS beim Spazieren. Vor den Ladenarkaden mit allen fünf Effekten bei 80 Prozent waren es beim Aufwärmen 54,5 FPS, danach über je drei Sekunden 60 FPS mit und ohne **L**. Die Draw-Calls im direkten Bildvergleich blieben im Diorama bei 90, in der Ich-Perspektive bei 56 und in der Außenansicht bei 58. Die Flussspiegelung ist separat. Das sind Kurzmessungen auf einem Rechner.

## Wie Schritt 6 funktioniert

* `src/engine/shaders/prismaCosmos.ts` teilt die Himmelskugel anhand der zwölf Ecken eines Ikosaeders auf. Um jede Richtung liegen zwei äußere Ringe, ein Fünfeck und ein kleiner Innenkreis. Gespiegelte Bögen laufen an fünf leuchtenden Punkten zusammen. Feine Linien verbinden die benachbarten Muster.
* `dreamSkyShader.ts` übergibt die Blickrichtung im Koordinatensystem der Sterne und die Winkelgröße eines Bildpunkts. Beim Gehen folgt die Zeichnung dem Himmel. Im Diorama nutzt sie denselben festen Ausschnitt wie die Sterne. Zum Horizont und in der Nähe von Sonne und Mond nimmt die Stärke ab. Das Licht wird im bestehenden Himmelsdurchgang vor den Sternen eingemischt.
* `uPrismaCosmos` folgt der gemeinsamen Stärke unabhängig von **F**, **B**, **K**, **M** und **L**. **H** blendet die Zeichnung in 0,85 Sekunden ein oder aus. **P** schaltet sie sofort aus. Bei reduzierter Bewegung ruht die zusätzliche Lichtwelle. Der normale Tageslauf bleibt erhalten.

Für Schritt 6 wurden auf Wunsch weder Typprüfung und Build noch Browser- oder Leistungstests ausgeführt. Die Prüfergebnisse der früheren Schritte beziehen sich auf den jeweiligen Stand vor der Himmelserweiterung.

## Mit einem anderen Account fortsetzen

Vor dem Arbeiten `git status --short` prüfen. Sind `prismaFusion.ts`, `prismaTrails.ts`, `prismaCosmos.ts`, die Schalter **M**, **L**, **H** und die Menüzeilen vorhanden, ist kein Import nötig. Die neuen Shaderdateien gehören auch dann zur Übergabe, wenn Git sie als unversioniert anzeigt.

Für eine separate Kopie auf `7d9e1fb` mit Schritten 1 bis 3 und Menü gibt es `Prisma-04-06.patch`. Liegt Schritt 5 bereits vor, genügt `Prisma-06.patch`. Bei vorhandenem Schritt 4 zuerst `Prisma-05.patch`, danach `Prisma-06.patch` verwenden. Vor jedem Import den passenden Patch mit `git apply --check` prüfen und bei Erfolg mit `git apply` anwenden. Bei Abweichungen lokale Arbeit erhalten.

## Offene Schritte

Die Verschmelzung aus Schritt 4 ist im Spiel noch zu selten sichtbar und wirkt bislang wie eine aufgemalte Fuge. Diese Rückmeldung bleibt für eine eigene Überarbeitung offen.

7. Intensitätsverlauf und Musik aufeinander abstimmen.
8. Die Aktivierung als optionales interaktives Spielelement in die Welt einbetten.

## Prompt für die nächste Sitzung

> Arbeite im Projekt mghtycha0s-sudo/dreamcore auf Basis von main. Setze ausschließlich Prisma-Schritt 7 um und pausiere danach.
>
> Prüfe zuerst git status --short und lies docs/Prisma.md. Schritt 6 ist noch ungetestet. Bewahre alle vorhandenen Prisma-Effekte, laufende Änderungen an Fahrgeschäften und die parallele Arbeit von Gemini an Himmel und Wolken. Lies Prisma.ts, SceneManager.ts, AudioManager.ts und die Anbindung der Musiksteuerung in App.vue.
>
> Stimme den Intensitätsverlauf von Prisma behutsam auf die vorhandene Musik ab. Orientiere dich an längeren musikalischen Bögen und vermeide Blitze bei einzelnen Schlägen. Die manuell gewählte Stärke bleibt die Obergrenze. Respektiere Lautstärke, Stummschaltung, pausierte Musik und reduzierte Bewegung. Ohne Musik bleibt Prisma eigenständig nutzbar. Erhalte P als sofortigen Hauptschalter, die unabhängigen Tasten F, B, K, M, L, H und die Stärkeregelung mit +/−.
>
> Aktualisiere docs/Prisma.md mit einem Prompt für Schritt 8. Kein automatischer Commit oder Push.
