# Auftrag für Claude Opus · Die Mondspirale

Überarbeite als Creative Director und Technical Artist die bestehende Achterbahn **Mondspirale** in `mghtycha0s-sudo/dreamcore`. Setze die Überarbeitung direkt im aktuellen lokalen Projekt um. Verwende den beigefügten Screenshot `Mondspirale-vorher.png`, falls vorhanden. Das wichtigste Ziel ist eine harmonische, fließende Streckenführung, die schon aus der üblichen schrägen Spielansicht elegant aussieht.

## Vor dem Umbau die Gebäude ansehen

Öffne zuerst den Screenshot der bisherigen Mondspirale und die folgenden Referenzbilder in einem Bildbetrachter oder mit deinem Bildwerkzeug. Betrachte sie visuell und vergleiche die Silhouetten aus der üblichen Spielentfernung. Die Bilder liegen im Unterordner `Referenzen/` des Übergabepakets sowie, bis auf den Pavillon, unter `docs/the-fold/` im Projekt. Falls ein Bild fehlt, sieh dir das betreffende Gebäude kurz in der laufenden Szene an.

| Bild | Was du auf die Mondspirale übertragen sollst |
|---|---|
| `5-mondhaus-tag.jpg` und `5-mondhaus-daemmerung.jpg` | Das Mondhaus ist die wichtigste Stilreferenz. Beachte die weichen Radien, das Verhältnis von Putz und Metall, die tiefe Öffnung und den Raum um die schwebende Perle. Nutze diese Maßstäbe für Station und Mond. |
| `Opallicht-Pavillon.png` | Sieh dir an, wie wenige schlanke Säulen die Laterne und das gerundete Dach tragen. Übertrage diese Leichtigkeit auf Stationsdach und Tragwerk. |
| `sichelwarte-daemmerung.jpg` | Beachte, wie klar sich Sichel, Sternenhimmel und Perlmuttkuppel voneinander abheben. Der Mond der Achterbahn braucht einen ebenso klaren Umriss zwischen den Windungen. |
| `sichelwarte-viertel.jpg` | Vergleiche Sonnenhof, Sichelwarte und Mondarkaden direkt nebeneinander. Achte auf ihre Größenverhältnisse und darauf, wie sich die Kugel im Sonnenhof vom Baukörper löst. Die Mondspirale behält ein kühleres, reflektiertes Licht. |
| `poolrooms-daemmerung.jpg` und `wohn-und-ladenkomplexe.jpg` | Achte auf den Rhythmus der Bögen, die Pausen zwischen den Stützen und den sparsamen Einsatz von Licht. Diese Ruhe soll auch unter der Abfahrt und am Bahnsteig spürbar sein. |

Leite aus dem Vergleich zwei oder drei konkrete Entwurfsentscheidungen ab und setze sie direkt um. Die Mondspirale soll im selben Viertel wie Mondhaus, Sichelwarte und Pavillon selbstverständlich wirken. Ihre eigene wiedererkennbare Form ist die Bahn, die sich um den Mond legt. Verzichte auf zusätzliche Kuppeln, Ringe und Mondsicheln als bloße Dekoration.

## Das Bild

Ein roséfarbenes Band steigt in einer weichen Spirale um einen frei wirkenden Perlmuttmond auf. Oben gleiten die drei Wagen für einen Augenblick fast schwerelos am Mond vorbei. Dann trägt sie ein einziger weiter Bogen zurück unter das Dach der kleinen Station. Aus der Ferne sollen das schwebende Band, die Kugel und der freie Raum dazwischen die Silhouette bestimmen.

Im Screenshot wirkt die Strecke an mehreren Stellen etwas krumm. Schau besonders auf den Übergang oben links beim Zug, den langen äußeren Schwung und die enge Ecke vorne links kurz vor der Station. Der untere Bogen soll sich aus der Spielkamera wie eine durchgehende, weiche Kurve lesen. Behalte den Charakter einer kleinen Achterbahn mit einem spürbaren Aufstieg und einer schönen Abfahrt.

## Bezug zur Lore

Lies `docs/Lore.md` und den Abschnitt „Sonne, Mond und Schatten“ in `docs/Gebaeude-Leitfaden.md`. In Haven steht der Mond für die Erinnerung an eine Heimat, die niemand mehr benennen kann. Im Vergnügungspark kehren die Träumer zu vertrauten Bewegungen aus einer vergessenen Kindheit zurück.

**Die Bahn führt dich zweimal an derselben Stelle vorbei. Beim zweiten Mal siehst du die Welt aus einer anderen Höhe.** Genau darin liegt die Idee der Spirale. Gestalte den oberen Vorbeiflug so, dass sich für einen Moment der Blick auf die Mondkugel öffnet. Ein sanfter Perlmuttreflex in der Dämmerung genügt. Die Sonne bleibt dem Erwachen vorbehalten. Saturn ist in der Lore noch offen. Erzähle die Geschichte durch Form, Licht und Fahrbewegung. Keine zusätzlichen Symbole, Texte oder Spieleffekte nötig.

## 1. Streckenführung zuerst

- Behalte die Grundidee mit ungefähr anderthalb Windungen, der Station am Südrand und der Rückfahrt über die Westseite. Passe Lage, Radien, Steigung und Übergangslängen innerhalb der vorhandenen 4 × 3 Felder frei an. Die exakten bisherigen Kontrollpunkte sind verhandelbar.
- Halte den Fahrweg am Bahnsteig gerade und eben. Leite Kurve und Anstieg allmählich ein. Die Windungen sollen ruhig und gleichmäßig steigen. Runde den höchsten Punkt großzügig aus und verteile das Gefälle über den gesamten äußeren Schwung. Führe die Strecke vor dem Bahnsteig wieder tangential und waagerecht ein.
- Prüfe die **Grundrisskurve und das Höhenprofil getrennt**. Vermeide kurze Gegenbögen, plötzliche Änderungen der Steigung, flache Dellen und auffällige Wechsel des Kurvenradius. Achte auch auf die Schließstelle der Rundstrecke. Als Zielbild dient ein mit einem einzigen ruhigen Strich gezeichnetes Band.
- Im aktuellen `moonSpiralCoaster.ts` verbindet eine geschlossene zentripetale `CatmullRomCurve3` die Stationspunkte, die Helix und vier Rückfahrpunkte. Der größte Richtungswechsel am Scheitel beträgt über etwa 0,25 Welteinheiten, ungefähr eine Wagenlänge, rund 45° einschließlich Steigung. Das ist ein Hinweis für die Überarbeitung, kein starrer Grenzwert. Das Band hat bereits 560 Abtastschritte. Bearbeite die Form der Kurve selbst. Eine analytische Helix mit weichen Übergangsbögen oder eine sorgfältig geführte Spline mit stetigem Krümmungsverlauf sind beide möglich.

## 2. Den Mond optisch freistellen

- Die vielen radialen Porzellanarme lassen die Spirale im Screenshot wie ein liegendes Riesenrad wirken. Probiere zunächst ungefähr halb so viele, bewusst gesetzte, schlanke Träger. Halte die Vorderseite des Mondes möglichst frei und vermeide ein Speichenmuster. Passe auch die äußeren Stützen an die neue Strecke an.
- Bewahre den räumlichen Perlmuttmond, den feinen offenen Roségoldbogen und die kleine schwebende Lichtperle. Die Kugel soll sich bei Tageslicht noch vom roséfarbenen Band abheben und abends ihre plastische Form behalten.
- Erhalte das bestehende roséfarbene Schienenband mit seiner schmalen Perlmutt-Mittellinie. Die Station bleibt im Stil des Mondhauses mit weichen Ecken und opalem Oberlicht. Verfeinere ihre Proportionen nur dort, wo es der neuen Linienführung hilft. Keine zusätzlichen Ornamente.

## 3. Die Fahrt muss zur Kurve passen

- Verwende dieselbe Kurve für Band, Stützen und Wagen. Prüfe den Abstand der drei Wagen auf der gesamten Runde einschließlich der Naht. Wagen und mitfahrende Träumer dürfen weder in den Mond noch in den oberen Schienenstrang, die Träger oder das Stationsdach ragen.
- Prüfe insbesondere den Versatz zwischen `lapTimes` und `startU`. Aktuell wird das Höhenprofil ab Kurvenanfang ausgewertet, der Zug startet aber bei `startU = 0.09`. Berechne die Geschwindigkeiten für die tatsächlich gefahrenen Positionen. Der Zug soll am Scheitel sanft langsamer werden und im Gefälle wieder beschleunigen. Ruhiges Anfahren und Abbremsen am Bahnsteig, kein Ruck beim Rundenwechsel.
- Erhalte die drei Sitze, die Mitfahrt der Träumer, Einstieg, Wartephase und Ausstieg über die vorhandenen `addSeat`-, `gate`- und `animateRide`-Schnittstellen. Teure Kurvenberechnungen beim Aufbau vorbereiten. Im Animationsloop keine fortlaufenden Geometrie-Neuaufbauten.

## Umfang und Prüfung

Prüfe zuerst `git status`. Die Mondspirale kann noch uncommittet sein. Bewahre alle anderen lokalen Arbeiten. Lies vor Änderungen die relevanten Wasser-, Licht- und Shaderpfade in `src/engine/shaders/`, `src/engine/builders/terrainBuilder.ts` und `src/engine/SceneManager.ts`. Beachte außerdem `docs/optik-aenderungen.md` Abschnitt 42, `src/engine/buildingRegistry.ts`, `src/engine/builders/surreal/moonSpiralCoaster.ts` und `coasterRibbon.ts`.

Arbeite möglichst nur im Builder der Mondspirale. Erhalte `park_coaster`, `moon_spiral`, die 4 × 3 Felder, Drehung, Vorschau, die zwölf Farbpaletten und bestehende Spielstände. Die Turmbahn, Portalbahn, frei gebauten Strecken und gemeinsamen Bandmaterialien bleiben unverändert. Nutze das vorhandene Batching, keine zusätzlichen Echtzeitlichter und keine Three.js-Objekte in reaktiven Vue-Refs. Ziel bleiben 60 FPS.

Prüfe mit `npx tsc --noEmit` und `npm run build`. Halte den Browsertest kurz. Vergleiche vor und nach der Änderung aus derselben Spielkamera bei gleichem Zoom, Licht und Farbton. Kontrolliere die Silhouette einmal um 90° gedreht und beobachte eine vollständige Fahrt einschließlich Stationshalt. Keine lange Messreihe.

Zeige mir den Vorher-Nachher-Vergleich und eine gemeinsame Ansicht der neuen Mondspirale neben Mondhaus und Opallicht-Pavillon in der Dämmerung. Nutze dafür eine temporäre Testszene, ohne meine gespeicherte Karte zu verändern. Erläutere kurz, welche Details der Referenzgebäude deine Gestaltung beeinflusst haben, wie sich Kurve und Fahrgefühl verändert haben und welche Punkte offen sind. Danach pausieren. Kein Commit oder Push.
