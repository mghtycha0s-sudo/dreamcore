# Prisma – Übergabe nach Schritt 3 mit Effektmenü

Dreamcore Haven · `mghtycha0s-sudo/dreamcore` · Begonnen auf `da6c029`, Gesamtpatch geprüft auf `origin/main` bei `f041208` inklusive Fahrgeschäften.

Prisma soll die vertraute Stadt beim Spazieren nach und nach fremd wirken lassen. In der Goldenen Stunde leuchten Fassaden wie von innen, während der Fluss ins Violette kippt. Die Wege, Figuren und Silhouetten bleiben klar erkennbar.

## Ausprobieren

* **P** blendet Prisma in etwa 1,5 Sekunden ein. Erneut **P** schaltet es sofort aus. Das funktioniert im Diorama und im Spaziermodus.
* Im Diorama erscheint das Menü unter dem Tageszeitregler, beim Spazieren rechts unter der Kameraauswahl. Jede Effektzeile ist anklickbar. Kurze Erklärungen stehen direkt im Menü, längere erscheinen beim Darüberfahren. Die Überschrift klappt die Liste ein und aus. Das Ein/Aus-Symbol beendet Prisma.
* **F** schaltet die kräftigeren Farben, Lichtschleier und schillernden Kanten aus Schritt 1. Die anderen Effekte bleiben unabhängig davon sichtbar.
* **B** blendet bei aktivem Prisma die atmende Architektur samt Perlmuttschimmer ein oder aus. Die Farben von Schritt 1 bleiben aktiv. Die letzte Wahl gilt bis zum Neuladen. Am besten im Spaziermodus an den Ladenarkaden oder der Kuppel des Mondobservatoriums vergleichen.
* **K** schaltet die kaleidoskopischen Muster unabhängig von **B**. Beide sind beim ersten Einschalten von Prisma aktiv. Zum Vergleich im Morgengrauen am Mondobservatorium oder vor den Ladenarkaden stehen bleiben und einige Sekunden auf die Wände schauen.
* **+** und **−** regeln die Stärke in Zehnerschritten von 10 bis 100 Prozent. Beim ersten Einschalten sind es 80 Prozent. Nach dem Neuladen ist Prisma wieder aus.
* Die Einstellungen für Prismenlicht, Traum-Bloom und Filmisches Leuchten bleiben erhalten. Bei reduzierter Bewegung im Betriebssystem ruhen Farbdrift, Gebäudebewegung und Schimmer. Die Rosetten bleiben statisch sichtbar.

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

## Bedienung erweitern

`src/engine/Prisma.ts` steuert alle Effekte. Tastenkürzel und Klicks laufen über `control`. Der `SceneManager` übergibt mit `onPrismaChange` nur Zahlen und Wahrheitswerte an `App.vue`. Der Wert `null` blendet das Menü aus. `src/components/PrismaPanel.vue` wird sowohl in `HudOverlay.vue` als auch in `WalkOverlay.vue` verwendet. Bei einem neuen Effekt den Zustand, die Aktion, das Tastenkürzel und die Zeile in `effects` ergänzen. `uPrisma` steuert jetzt ausschließlich die Farbeffekte. Für unabhängig schaltbare Effekte die gemeinsame Stärke in `update` nutzen.

Im Browser geprüft wurden Klicks, Tastenkürzel, Einklappen und der Ansichtswechsel. Die Grenzen für die Stärke und die Systemoption für reduzierte Bewegung wurden zusätzlich per Steuerungstest geprüft.

## Mit einem anderen Account fortsetzen

Im selben Projektordner mit eingebundenem `PrismaPanel.vue` ist kein Import nötig. Vor dem Arbeiten `git status --short` prüfen. Die Änderungen an Fahrgeschäften und Wolken sind eigenständig. Für eine andere Arbeitskopie gibt es zwei alternative Patches.

* Frische Kopie ohne Prisma — `Prisma-01-03-Menue.patch` enthält alle drei Schritte, das Menü und diese Übergabe.
* Schritt 3 bereits vorhanden — `Prisma-Menue.patch` ergänzt das Menü mit Farbsteuerung und aktualisiert diese Datei.

Nur den passenden Patch verwenden. Für eine frische Kopie zuerst `git apply --check Prisma-01-03-Menue.patch` ausführen, bei Erfolg `git apply Prisma-01-03-Menue.patch`. Für das Update den kürzeren Dateinamen einsetzen. Bei Konflikten den Stand vergleichen und lokale Arbeit erhalten.

## Offene Schritte

4. An ausgewählten Objektgrenzen den Eindruck von Verschmelzung erzeugen.
5. Zarte Nachbilder und Lichtspuren für bewegte Lichtquellen ergänzen.
6. Im Himmel eine kosmische Geometrie sichtbar werden lassen.
7. Intensitätsverlauf und Musik aufeinander abstimmen.
8. Die Aktivierung als optionales interaktives Spielelement in die Welt einbetten.

## Prompt für die nächste Sitzung

> Arbeite im Projekt mghtycha0s-sudo/dreamcore auf Basis von main. Setze ausschließlich Prisma-Schritt 4 um und pausiere danach.
>
> Prüfe zuerst git status --short und den lokalen Prisma-Stand. Im selben Projektordner sind Schritte 1 bis 3 und das Menü schon vorhanden. Nur für eine frische Kopie ohne Prisma den Gesamtpatch Prisma-01-03-Menue.patch verwenden. Gibt es bereits Schritt 3 ohne PrismaPanel.vue, nur Prisma-Menue.patch verwenden. Vor dem Anwenden mit git apply --check prüfen. Lies docs/Prisma.md. Bewahre laufende Änderungen an Fahrgeschäften und Wolken. Gemini arbeitet parallel am Himmel.
>
> Lies vor Änderungen die vorhandene Wasser-, Licht- und Shaderarchitektur in src/engine/shaders/, src/engine/builders/terrainBuilder.ts und src/engine/SceneManager.ts sowie src/engine/Prisma.ts. Schritt 4 soll benachbarte Objekte stellenweise optisch verschmelzen lassen. Ein Lichtsaum soll etwa von einer Fassade auf einen direkt angrenzenden Bogen übergehen, als wären beide kurz aus demselben flüssigen Porzellan. Lass Farben und Glanz langsam über einzelne Kontaktstellen wandern und wieder auseinanderfließen. Die Formen sollen lesbar bleiben. Vermeide flächige Unschärfe, Bildverzerrung, Farbsäume am Himmel und Übersprechen zwischen räumlich getrennten Objekten. Achte beim Gehen besonders auf stabile Kanten.
>
> Nutze bestehende Shader und GPU-Uniforms. Prüfe, welche Positions- oder Tiefendaten im jeweiligen Renderdurchgang tatsächlich verfügbar sind. Ziel sind 60 FPS ohne zusätzliche Draw-Calls oder Three.js-Objekte in Vue-Refs. Kamera, Kollisionen und Spielsteuerung bleiben unverändert. Erhalte P als sofortigen Hauptschalter, F für Farben, B für Atem, K für Muster und +/− für die Stärke. Gib Schritt 4 eine eigene freie Taste und eine anklickbare Zeile mit Erklärung in src/components/PrismaPanel.vue. Der Effekt muss auch bei deaktiviertem F, B und K funktionieren. Berücksichtige reduzierte Bewegung.
>
> Prüfe npx tsc --noEmit und npm run build, teste kurz im Diorama und im Spaziermodus. Aktualisiere docs/Prisma.md, erstelle eine geprüfte Übergabe mit Prompt für Schritt 5 und pausiere. Kein automatischer Commit oder Push.
