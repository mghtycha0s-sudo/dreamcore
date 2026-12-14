# Dreamcore Haven · Entwürfe für die Gebäude

Diese Entwürfe beschreiben Varianten der vorhandenen Gebäude. Die Reihenfolge folgt ihrer Wirkung in der Gesamtansicht. Die Namen der Entwürfe dienen der Planung. Bestehende Katalogeinträge, Platzierung und gespeicherte Varianten bleiben erhalten.

## Gemeinsame Gestaltung

Für alle künftigen Gebäude gilt das [Mondhaus als Stilreferenz](../Gebaeude-Leitfaden.md#stilreferenz-für-neue-gebäude--das-mondhaus). Die folgenden Entwürfe übertragen seine weichen Konturen, räumlichen Öffnungen und sein warmes Innenlicht auf jeweils eigene Silhouetten.

Die Stadt soll an einen mediterranen Ferienort erinnern, den man aus einem Traum kennt. Kreideheller Putz, erwärmter Stein und tiefe Fensterlaibungen machen die Häuser vertraut. Ein ungewöhnliches Detail pro Gebäudegruppe bricht diese Vertrautheit, etwa eine schwebende Dachplatte oder ein viel zu großes Rundfenster. Eine ruhige Häuserzeile darf ganz ohne solchen Akzent auskommen.

- **Silhouette.** Aus der üblichen schrägen Spielansicht zuerst die Dachform zeichnen. Große, ruhige Flächen mit einer klaren Öffnung kombinieren. Rippen vom Spire-Turm, Rundungen vom Monolith-Bogen und das Licht der versunkenen Perle als Vorbilder verwenden.
- **Farben.** Als Ausgangspunkt für die Materialfarben dienen Kalkweiß `#F6E6D1`, Aprikose `#F3C6AB`, Altrosa `#CF9FA3` und Salbei `#BFCAB2`. Pro Baukörper einen Hauptton und einen Akzent wählen. Für Glas blasses Aquamarin, für wenige Metallkanten warmes Roségold verwenden. Die Goldene Stunde liefert die zusätzliche Wärme.
- **Licht.** Tiefe Öffnungen tagsüber durch Schatten lesbar machen. Abends Licht aus einzelnen Innenräumen, Laternen und Glasfugen treten lassen. Die Dachkonturen bleiben auch bei aktivem Bloom erkennbar. Riesenrad, Pyramide, Bogen, Tür ins Nichts, Brücken, Wassersäulen und Glasgalerien behalten ihre Rolle als Orientierungspunkte.

## Saturnrad · Eine Runde durch den Traum

„Von ganz oben glaubte ich, mein Zuhause zu sehen. Doch als ich wieder unten war, hatte ich vergessen, wo es lag.“

Über den Arkaden halten zwei geschwungene Stützen einen Ring ohne Speichen. Die Gondeln kreisen um eine schwebende Perle. Bei jeder vollen Umdrehung des Rades wandert ein kleiner Lichtpunkt zweimal um die Perle. So greift das Rad das Motiv der [Wiederkehr](../Lore.md#offener-vorschlag--saturn-und-die-wiederkehr) auf.

Im Vergnügungspark ist das Rad unter „Riesenrad“ (3 × 2, zehn Gondeln) und „Großes Riesenrad“ (4 × 3, sechzehn Gondeln) als eigene Bauform `return` wählbar. Erneutes Anklicken im Auswahlmodus wechselt zwischen Perlmutt, Seeglas, Morgenrot, Mondstein und Dämmerblau. [returnWheel.ts](../../src/engine/builders/surreal/returnWheel.ts) baut beide Größen. Die lokale Vorschau öffnet sich über `riesenrad-vorschau.html#saturnrad`.

## Traumkapelle · Die lautlose Glocke

Im Vergleich [bei Tag](kapellen-tag.jpg) und [in der Dämmerung](kapellen-daemmerung.jpg) steht links die Kapelle der Stille und rechts die Opalkapelle. Ihre Glocken schwingen ohne Klöppel. Bei der Opalkapelle bleibt das Buntglas auf die kleinere Fensterrose über dem Eingang beschränkt. Seitlich und [zur Gartenseite](opalkapelle-rueckseite.jpg) fällt das Licht durch Opalglas. Die Kapelle der Stille hat zwei Fensterrosen, farbige Bogenfenster und ein Glasband über dem Gewölbe.

Beide Bauformen von `dream_chapel` belegen 2 × 3 Landfelder und haben acht Sitzplätze. Ein weiterer Klick auf die ausgewählte Kapelle wechselt zwischen Perlmutt, Mondflieder, Aprikose, Seeopal, Rosenquarz und Abendblau. [silentChapel.ts](../../src/engine/builders/silentChapel.ts) nutzt für beide Bauformen die gemeinsame [Glastextur](../../src/engine/textures/chapelGlass.ts). Die Opalscheiben geben 40 % weniger Eigenlicht ab. Das globale filmische Leuchten bleibt unverändert.

## Tür der Erinnerung · Zusätzliche Bauform der Tür ins Nichts

„An das Geräusch von Regen an einem unbekannten Fenster.“ Dieses Bild aus der [Lore](../Lore.md) steckt in der [Tür der Erinnerung](erinnerung-vorn.jpg). Im Zimmer bleibt es später Nachmittag, auch wenn es draußen Nacht wird. Die Vorhänge bewegen sich leise, Regen zieht am Fenster herunter. [Von der Rückseite](erinnerung-hinten.jpg) sieht man wieder die Wiese.

Der Typ `dream_door` bietet die Bauformen `memory` und `classic`. [memoryDoor.ts](../../src/engine/builders/memoryDoor.ts) baut Rahmen, Türblatt und Stufen. [memoryRoom.ts](../../src/engine/shaders/memoryRoom.ts) projiziert den Blick der orthografischen Kamera in den lokalen Raum der Tür. Zimmer, Fenster, Vorhänge und Nachttisch liegen auf unterschiedlichen virtuellen Tiefen. Das Zimmer benötigt eine einseitige Fläche und einen gemeinsamen Shader. Es gibt keine zweite Kamera und keinen eigenen Renderdurchlauf.

## Sonnenhof · In beiden Ansichten verfügbar

Im [Viertel](sonnenhof-viertel.jpg) folgen die vier Bögen den Straßenachsen. Die runden Ecken, Fenster und Farben greifen das Mondhaus auf. Über der Dachöffnung schwebt eine [goldene Sonnenkugel](sonnenhof-nacht.jpg). Ihre Oberfläche bewegt sich langsam. Am Dachrand liegt eine kleine roségoldene Sichel. Die anderen Tempel bleiben unter „Dekorationen → Tempel“ wählbar.

## Tempel der Morgenröte · In beiden Ansichten verfügbar

Zwei geschwungene Wände rahmen eine [aufgehende Sonne](tempel-morgenroete-nacht.jpg). Sie bleibt auch nachts über einer violetten Bergkette sichtbar. Das Licht erreicht nacheinander die sieben Stufen und spiegelt sich im Wasser vor der Treppe. Eine kleine roségoldene Sichel im vorderen Beckenrand erinnert an die Nacht. Die Bauform unter „Dekorationen → Tempel“ nutzt die zwölf Farben des Mondhauses. Die Rippen-Pyramide bleibt im selben Menü wählbar.

## Glasbahnhof · Im Surreal-Test umgesetzt

Eine eingeschossige Glashalle direkt neben einem ebenerdigen Bahnhof auf gleicher Höhe bildet mit ihm die Bahnhofshalle. Über dem Bahnsteig setzt sich das hohe, elliptische Gewölbe der Halle fort. Die Scheiben schimmern tagsüber aquamarin bis fliederfarben, nachts violett und apricot. Breite, elfenbeinfarbene Rippen mit roségoldenen Kanten gliedern die Glasfläche. Die schlanken Eckpfeiler weiten sich oben zu Bögen. Am geschlossenen Giebel liegt eine opale Sonne zwischen zwei Halbkreisen.

Über einem gestuften runden Sockel schwebt die Bahnhofsuhr. Ein feiner äußerer Ring mit einer Lichtperle umgibt das beidseitige Zifferblatt mit zwölf Punkten. Am ausgewählten Glasbahnhof wechselt jeder weitere Klick zwischen der bisherigen Schwebehöhe, einer höheren Uhr und einem freien Dach. Alle Bahnhofsuhren sind zeigerlos, auch im Original. Dort bleibt der Turm mit der kleinen Kuppel ein- und ausblendbar. Der einfache Bahnsteig ohne Glashalle behält sein bisheriges Dach.

## Mondhaus · Zusätzliche Bauform des Wohnmoduls

Unter **Wohnen & Wege → Wohnmodul** bleiben das klassische Pastellhaus und das [Mondhaus](5-mondhaus-daemmerung.jpg) nebeneinander verfügbar. Das Mondhaus hat abgerundete Außenecken, ein tiefes Rundfenster mit einer schwebenden Lichtperle und einen offenen Ring aus Roségold. Ein opalfarbenes Oberlicht greift die Kreisform auf dem Dach auf. Jedes Wohngeschoss lässt sich einzeln wählen.

Die [Farbvarianten bei Tag](5-farben-tag.jpg) und [in der Dämmerung](5-farben-abend.jpg) zeigen dieselben zwölf Kombinationen von Fassade, Dach und Tür. Mit dem Auswahlwerkzeug auf das Mondhaus klicken und mit jedem weiteren Klick die Farbe wechseln. Die Bauform bleibt erhalten.

Die folgenden Entwürfe sind für später vorgemerkt.

## 1 · Wohnmodule und Wohnviertel

**Im Surreal-Test umgesetzt.** [Verbundene Wohnmodule](wohn-und-ladenkomplexe.jpg) bilden im Erdgeschoss tiefe Eingangsbögen und darüber Loggien. Gleich hohe rechteckige Wohnblöcke ab 2 × 2 Feldern teilen sich einen Dachgarten mit einer flachen roséfarbenen Kuppel. Das einzelne einstöckige Haus und die Mondarkaden behalten ihre eigenen Fassaden.

**Einzelhaus.** Ein kompakter Putzkörper mit zwei weich gerundeten, freien Außenecken. Als erster Versuch reicht ein Radius von etwa einem Zehntel der Feldbreite. Ein tiefer Rundbogen nimmt ungefähr die halbe Eingangsseite ein. Dahinter liegen eine zurückgesetzte Tür und ein warmes Fenster. An der Seitenwand sitzt ein einzelnes breites Fenster mit abgerundeter Laibung. Eine niedrige cremefarbene Brüstung fasst das Dach. Eine kleine Sitznische oder ein Oberlicht genügt als Dachdetail.

**Gestapeltes Haus.** Bei einem freien Rücksprung entsteht eine Loggia mit einer milchigen Glasbrüstung. Ein zurückgesetztes Glasgeschoss wirkt leicht, weil seine schmale Schattenfuge vom Putz darunter abgesetzt ist. Wo bereits ein schwebendes Obergeschoss vorgesehen ist, bleibt der Luftspalt sichtbar. Die Höhe jedes Geschosses richtet sich weiterhin nach der Terrassenstufe.

**Häuserzeile.** Die gemeinsame Dachkante über benachbarte Module durchziehen und nur tatsächlich freie Ecken runden. Zusammenhängende Fassaden mit wenigen Farbwechseln gliedern. Am Ende einer Zeile darf ein höherer Bogen oder eine Dachterrasse den Abschluss bilden. Ein mittleres Modul muss sich entfernen lassen, ohne dass am neuen Zeilenende eine halbe Öffnung steht. Verbindungen mit Läden, Glashallen und Glasstegen sowie alle vier Geschosse erhalten.

**Prüfbild.** Das dunkle Häuserpaar am oberen rechten Rand der Beispielszene, eine dichte Terrassenzeile und ein einzelnes Haus am Wasser vergleichen. Aus der Ferne sollen Eingang und bewohnte Terrasse zu erkennen sein. Bei Nacht dürfen unterschiedlich helle Fenster die einzelnen Wohnungen zeigen.

## 2 · Großer Gebäudeblock mit Oberlicht

**Im Surreal-Test umgesetzt.** [Ladenzeilen und Marktblöcke](ladengalerie-daemmerung.jpg) bekommen ein geripptes Glasgewölbe mit roségoldenen Endbögen. Hinter den Arkaden bleiben Café, Blumenladen und Kiosk an ihren Auslagen erkennbar. Tische und Stühle stehen weiterhin am Weg. Ein höheres Geschoss unterbricht das Gewölbe, das sich über gleich hohen Nachbarläden fortsetzen kann.

## 3 · Laternenpavillon

Vier schlanke, nach oben leicht aufgefächerte Pfeiler tragen einen flachen, abgerundeten Dachring aus heller Keramik. Zwischen Ring und Pfeilern liegt eine schmale Schattenfuge. In der runden Öffnung schwebt eine opale Laterne über den Sitzbänken. Von oben bleibt ein Stück Himmel rund um die Laterne sichtbar. Die Unterseite des Rings bekommt einen zarten Aprikoseton, der nachts Licht auf die Bänke zurückwirft. Beide Weganschlüsse und die Sicht quer durch den Pavillon bleiben frei.

## 4 · Schwimmbad und Rutschen

**[Poolrooms](poolrooms-daemmerung.jpg) sind umgesetzt.** Die separate Halle mit fünf Bögen, opalen Oberlichtern und einem schwebenden Ring steht auf 4 × 3 Landfeldern. Sie nutzt die zwölf Mondhausfarben. Hinter den gefliesten Säulen setzen sich die Gänge als optische Illusion fort. Die folgenden Entwürfe für die frei verlegbaren Becken und Rutschen bleiben offen.

**Becken.** Die freie Wasserform mit einem hellen, schmalen Fliesenrand innerhalb der belegten Felder einfassen. Nur äußere Ecken abrunden. An Innenkanten benachbarter Felder läuft das Wasser durch. Eine etwas dunklere aquamarinfarbene Fliesenreihe unmittelbar unter der Wasserlinie zeigt die Tiefe. Wasserlicht und Lichtmuster auf dem Beckenboden bleiben der Blickfang.

**Türme und Rutschen.** Den Start als kleine offene Aussichtsterrasse mit einem gerundeten Rücken aus rosigem Putz entwerfen. Breitere, in den Kurven platzierte Bogenstützen fassen die Rinne. Die offene Bahn erhält eine cremefarbene Außenkante und eine glänzende korallfarbene Innenseite. Geschlossene Röhren bestehen aus durchscheinendem Glas mit wenigen schmalen Manschetten. Die Spiralrutsche windet sich um eine opale, sanft beleuchtete Säule. Der Sprungturm bekommt dasselbe Profil mit einem deutlich lesbaren Brett.

**Prüfbild.** Ein L-förmiges Becken mit Sprungturm und eine frei gezogene gemischte Rutsche über einer Terrassenstufe prüfen. Gefälle, Einlauf, automatische Ausrichtung, Wechsel zwischen Rinne und Röhre und beide Größen der Auslaufbecken beibehalten.

## 5 · Mondobservatorium · Beide Bauformen verfügbar

Die [Sichelwarte](sichelwarte-daemmerung.jpg) trägt eine schwebende Mondsichel über einer geteilten Perlmuttkuppel. Das Fernrohr schwenkt mit der Öffnung, durch die man auf einen bewegten Sternenhimmel blickt. Die zwölf Mondhausfarben, das Fensterlicht und die schmalen Metallringe verbinden sie [im Viertel](sichelwarte-viertel.jpg) mit dem Sonnenhof. Die klassische Sternwarte bleibt im selben Baumenü verfügbar.

## 6 · Fahrgeschäfte behutsam verfeinern

**Achterbahn.** Die Schiene als durchlaufendes, roséfarbenes Band mit heller Oberkante gestalten. Stützen an hohen Punkten zu schlanken Torbögen zusammenfassen. Die Turmbahn behält ihren durchfahrbaren Turm, die Portalbahn ihre Ringe. Die Wagen bleiben in den Bögen sichtbar. Die bestehende Fahrkurve, freie Strecken, Loopings und die Positionen der Fahrgäste unverändert lassen.

**Karussell.** Das gestreifte Dach zu einer flacheren Blüte aus abwechselnd cremefarbenen und rosigen Segmenten formen. Ein kleiner opaler Mittelpunkt ersetzt überflüssigen Dachschmuck. Unter dem Rand glühen einzelne Bögen. Pferde, Mondsicheln und die Bewegung der Stangen bleiben der Blickfang.

**Kettenkarussell.** Die bewegliche Krone als schmalen, gerippten Porzellanring mit goldener Innenkante gestalten. Die Ketten bleiben fein und die zehn Sitze gut unterscheidbar. Bei voller Höhe und maximaler Auslenkung den Abstand zwischen Ring, Sitzen und Turm prüfen.

## Umsetzung je Variante

1. Den [technischen Gebäude-Leitfaden](../Gebaeude-Leitfaden.md) verwenden. Materialschimmer, indirektes Licht, Wasserlicht und Fensterlicht über die vorhandenen Materialien einbinden. Wiederholte Bauteile bündeln. Keine eigene Lichtquelle pro Fenster anlegen.
2. Im bestehenden Modus **Surreal-Test** vergleichen. **Original** und gespeicherte Gebäude erhalten. Rotation, Nachbarn, Bauvorschau, Anschlüsse und Interaktionen prüfen. Varianten müssen nach einem Neuladen gleich aussehen.
3. Ein Übersichtsbild und eine Nahansicht bei gleicher Kamera vergleichen. Kurz Tag und Dämmerung sowie Materialschimmer an und aus prüfen. Leistung und offene Punkte in [WEITER.md](WEITER.md) notieren.
