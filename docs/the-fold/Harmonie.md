# The Fold · Eine ruhigere Insel

Dieser Plan ergänzt den [ursprünglichen Auftrag](Auftrag.md) zwischen 4B und 4D. Den aktuellen Stand und die Freigabe je Schritt führt [WEITER.md](WEITER.md). 4C „Die Zwischenzeit“ bleibt zurückgestellt.

Die Reihenfolge ist H1 → H4 → H2 → H4b → Bereinigung → H5 → H6 → Bereinigung → H7. H3 bleibt auf Wunsch des Nutzers vorerst zurückgestellt. Nach dem Vergleich wurden die sanfte Inselkante aus H6, der Sonnenlauf aus H5 und die mystischen Schatten aus 4B entfernt. H7 ist abgeschlossen. Anschließend wurden Ruhige Lichter und Lichtstrahlen auf Wunsch entfernt. Die Vergleichsbilder bleiben in der [Übergabe](WEITER.md) erhalten.

## Woran wir die Verbesserung erkennen

In der Gesamtansicht zur Goldenen Stunde soll der Blick zuerst dem Fluss folgen und am Riesenrad oder am hellen Ortskern verweilen. Die Wiese lässt zwischen den Gebäudegruppen Platz. Erst beim Heranzoomen entdeckt man Blüten, Materialschimmer und kleine Lichtquellen. Die Welt bleibt ein schwebendes Low-Poly-Diorama mit der Stimmung eines stillen Sommerabends.

Im gezeigten Spielstand fallen die hellen Punkte auf der Wiese, dunkle Felsstrukturen, viele einzelne Baumspitzen und die kräftigen Ufer gleichzeitig auf. Das Becken rechts grenzt unmittelbar an die Wiese. Am unteren Bildrand trifft ein dunkler Erdstreifen auf den hellen Himmel. Das sind die Ausgangsbeobachtungen. Wir prüfen zuerst den Boden und lassen den Himmel bis H6 unverändert. So sehen wir, wie viel Unruhe tatsächlich vom Hintergrund kommt.

## Vergleich vor H1

- Eine feste Übersicht mit Fluss, Bebauung, freier Wiese und Inselkante wählen. Dieselbe Kamera, Auflösung, Tageszeit, Wolkenzeit und Grafikqualität für Vorher und Nachher verwenden. Eine nähere Ansicht nur ergänzen, wenn die Änderung aus der Ferne schwer zu beurteilen ist.
- Für den ersten Vergleich die sichtbaren Einstellungen des Screenshots nachstellen. Goldene Stunde, hohe Traumdrift, Bodennebel, atmosphärische Tiefe und Traumfarben aus, Farbdrift und Prismenlicht an. Wenn der dichte Spielstand im Testprofil fehlt, im Flusstal vergleichen und die Abweichung vermerken. Persönliche Einstellungen und Spielstände bewahren.
- Das Ausgangsbild nach 4B aufheben. Pro Schritt nur den aktuellen Schalter wechseln. Am Ende von H7 zusätzlich die gesamte Überarbeitung mit dem Ausgangsbild vergleichen.

## H1 · Samtiger Boden

**Ziel** ist eine zusammenhängende Wiese, auf der Licht und Schatten Platz haben.

- In `src/engine/shaders/dreamTerrainShader.ts` das gelbliche Moosgrün in Richtung Salbei verschieben. Für feuchte Stellen kühleres Eukalyptusgrün und für sonnige Kuppen etwas Pistazie erproben. Große, weich ineinanderlaufende Farbfelder erhalten und feine Kontraste reduzieren.
- Die gleichmäßig verstreuten hellen Blütenpunkte in wenige lockere Gruppen bündeln und mit wachsendem Kameraabstand ausblenden. Die nächtlichen Leuchtpunkte getrennt beurteilen. Bewegte Pollen bleiben bis H7 unverändert.
- Wiese und Terrassenoberseiten nutzen dasselbe Material. Ufer, Felswände, Raster und Beleuchtung dabei erhalten. Prüfen, ob das indirekte Licht die neue Bodenfarbe bereits übernimmt.

**Abnahme** · Aus der Übersicht wirkt die freie Fläche links ruhig. In der Nähe bleiben Farbwechsel und einzelne Blüten erkennbar. Beim Zoomen flimmern die Punkte nicht und die Terrassen bleiben klar lesbar.

## H2 · Felsen und Terrassenwände

- Im Terrainshader und in `src/engine/InstancedPropManager.ts` die Felsfarben zusammen abstimmen. Feine Flecken abschwächen, größere Facetten in gedämpftem Grauviolett mit warmen rosigen Lichtseiten herausarbeiten. Nach dem Vergleich hat der Nutzer die neuen Berge und die bisherige dunkle Farbwirkung der Terrassen mit ruhigerer Steinstruktur gewählt.
- Am Inselrand dicht stehende Felsnadeln zu wenigen markanten Gruppen ordnen, falls die Silhouette nach der Materialanpassung noch unruhig ist. Vulkan, Geländehöhen und bebaubare Fläche erhalten.

**Abnahme** · In der Übersicht rahmen die Berge den Ort ein. Auch auf der Schattenseite sind einzelne Terrassenstufen und Treppen gut zu unterscheiden.

## H4b · Automatische Vegetation testweise ausblenden

Die neuen Pflanzen wirken dem Nutzer zu kantig. Für einen direkten Vergleich einen eigenen gespeicherten Schalter „Automatische Vegetation“ ergänzen. Ausschalten blendet ausschließlich automatisch erzeugte Bäume, Büsche und Gräser samt Schatten und Spiegelungen aus. Gesetzte Haine, Blütenbäume, Pflanzen an Bauwerken, Felsen und die Wiese selbst bleiben sichtbar. Keine Spielstände ändern.

**Abnahme** · Aus- und Einschalten bei gleicher Kamera vergleichen. Die Auswahl für „Sanfte Vegetation“ und „Ufergräser“ bleibt beim Umschalten und Neuladen erhalten. Der Test dient zur Beurteilung vor einer möglichen weiteren Überarbeitung der Pflanzenformen.

## H3 · Gebäude mit dem Boden verbinden

- Zuerst am Becken, einem freistehenden Haus und einer geschlossenen Häuserzeile prüfen, wo ein Übergang fehlt. Am Becken einen schmalen hellen Plattenrand erproben, am Haus einen dezenten Wechsel von Wiese zu kürzerem Gras oder hellem Boden.
- Vorhandene Informationen über Grundfläche, Höhe und Nachbarfelder nutzen. Gemeinsame Kanten innerhalb eines Blocks aussparen. Wege, Eingänge, Wasser und Abhänge freihalten. Übergänge bleiben rein visuell und belegen keine Bauplätze.

**Abnahme** · Das Becken wirkt eingefasst, die Häuserzeile wie ein zusammenhängender Ort. Nach Verschieben oder Löschen bleiben keine Ränder zurück. Keine sichtbaren Rechtecke um jedes Einzelgebäude.

## H4 · Vegetation neu gestalten und freie Flächen erhalten

- Die dunklen, nadelförmigen Silhouetten und starren Kegel durch neue Low-Poly-Modelle ersetzen. In `src/engine/builders/natureBuilder.ts` und `src/engine/InstancedPropManager.ts` weichere, leicht asymmetrische Kronen mit wenigen großen Facetten entwickeln. Zypressen schlank und Pinien breiter halten. Gedämpftes Salbei, kühles Blaugrün und helle Triebspitzen an der Wiese aus H1 ausrichten.
- Büsche mit gestaffelten Blattpolstern und Ufergräser mit wenigen gebogenen Halmen gestalten. Automatisch erzeugte Pflanzen an Inselrand, Ufer und auf freien Feldern zu lockeren Gruppen ordnen. Dazwischen Wiesen frei lassen und Sichtachsen zum Wasser öffnen. Dunkle Dauerschatten durch passende Wuchshöhen reduzieren.
- Gesetzte Haine gestalterisch einbeziehen. Von Hand gesetzte Pflanzen, Varianten und Gebäude bleiben an Ort und Stelle. Keine Spielstände umschreiben. Die automatische Verteilung bei gleichem Kartenstand reproduzierbar halten. Instancing, sanfte Windbewegung und Umschaltung auf die bisherige Darstellung erhalten.

**Abnahme** · In der [Übersicht nach H1](H1-an.jpg) die dunklen Spitzen am Flussbogen und am rechten Inselrand als Vergleich nehmen. Die neue Vegetation bildet lesbare Gruppen und wirkt auch aus der Nähe wie ein Teil des Dioramas. Beim Bauen oder Neuladen springen entfernte Gruppen nicht um. Gesetzte Haine bleiben auswählbar.

## H5 · Farbpalette und Lichtbalance

- In `src/engine/dreamMoods.ts` und der Lichtsteuerung in `SceneManager.ts` zuerst die Goldene Stunde abstimmen. Pfirsichfarbenes Licht und leicht lavendelfarbene Schatten sollen Wiese, Fels und Architektur verbinden. Helle Dächer, türkises Wasser und kühle Glasflächen behalten ihre Eigenfarben.
- Der Nutzer bevorzugt im Hellen Traumtag die kräftigere ursprüngliche Wiese mit ausgeschalteter automatischer Vegetation. Diese Kombination bei gleicher Kamera am Tag und zur Goldenen Stunde prüfen. Kräftigeres Grün und weniger verstreute Blüten als mögliche Kombination vergleichen.
- Die Sonnenrichtung im Tagesverlauf langsam ändern, damit die Schatten einen Bogen beschreiben. Für tiefe Nacht schwächere Gebäudeschatten und eine Variante ohne direktionale Schattenkarte vergleichen. Die Wirkung der Kontaktschatten, die Lesbarkeit der Bauten und die Renderzeit prüfen.
- Die übrigen vier Stimmungen in ihrer Eigenart erhalten. Boden und Gebäude auch ohne aktivierte Traumfarben beurteilen. Das filmische Leuchten bleibt Aufgabe von 4D.

**Abnahme** · Licht- und Schattenseite gehören erkennbar zur selben Welt. Weiße Dächer zeigen Struktur, die Wiese kippt im Abendlicht nicht ins Braun und dunkle Wege bleiben sichtbar.

## H6 · Hintergrund und schwebende Inselkante

- In `src/engine/builders/terrainBuilder.ts` die Erdschichten mit zunehmender Tiefe sanft in die jeweilige Himmelsfarbe übergehen lassen. Den oberen Grasrand und die geschichtete Form des Dioramas erhalten. Wasserfälle nach unten weich auslaufen lassen.
- Den vorhandenen Verlauf in `src/engine/shaders/dreamSkyShader.ts` zunächst beibehalten. Nur bei einem weiterhin harten Übergang Helligkeit und Farbton anpassen. Die Wirkung auch bei ausgeschaltetem Bodennebel prüfen.

**Abnahme** · Der untere Rand zieht weniger Aufmerksamkeit auf sich. Beim Drehen bleiben die Insel klar umrissen und die Wasserfälle durchgehend sichtbar. Die Spielfläche bleibt scharf.

## H7 · Blickführung und Effekte

- Die Gesamtansicht verkleinert ansehen. Prüfen, wohin der Blick zuerst geht und welche Lichter mit dem Ortskern konkurrieren. Wasserreflexe, Lichtkugeln, Portale und bewegte Partikel einzeln vergleichen. Nur störende Spitzen in Helligkeit, Häufigkeit oder Sichtweite zurücknehmen.
- In derselben Ansicht kurz die Wirkung von erweitertem Bodennebel, Traumfarben, Farbdrift und Prismenlicht vergleichen. Eine stimmige Kombination als Empfehlung festhalten. Gespeicherte Einzeloptionen respektieren.

**Abnahme** · Auf den ersten Blick erkennt man den Verlauf des Flusses und die Gebäudegruppen. Beim Verweilen entdeckt man einzelne ungewöhnliche Lichtmomente. Im Vergleich mit dem Bild vor H1 bleiben charakteristische Details auch in der Nähe erhalten.

## Gebäuderedesign für später

Der [Entwurf für die Gebäude](Gebaeude.md) beschreibt die gewünschte Silhouette, Farben, Materialien, Licht und Funktion für jedes Modell. Den Anfang machen die Wohnmodule. An einem freistehenden Haus, einer Häuserzeile und einem großen Block mit Oberlicht lässt sich prüfen, ob die Architektur auch aus der normalen Spielperspektive zusammenpasst.

Danach folgen Laternenpavillon, Schwimmbad mit Rutschen und Mondobservatorium. Achterbahn und Karussells erhalten zum Schluss kleinere Anpassungen. Diese Vorschläge betreffen die Gebäude selbst. H3 bleibt separat für den Übergang zum Boden vorgemerkt. Der nächste reguläre Schritt bleibt 4D.

## Umsetzung und Rückkehr zum Hauptplan

Jedes „Weiter“ gibt einen Teilschritt frei. Für jede wesentliche Änderung einen einzeln gespeicherten Schalter im bestehenden HUD vorsehen. Ausschalten stellt die bisherige Darstellung dieses Schritts wieder her. Instancing und Batching erhalten, für reine Materialänderungen keine zusätzlichen Draw-Calls. Die Prüfungen aus [WEITER.md](WEITER.md) je Schritt kurz halten, Ergebnis und offene Punkte dort festhalten und pausieren.

| Danach | Aufgabe aus dem ursprünglichen Auftrag |
| --- | --- |
| 4D | Filmisches Leuchten gemäß Abschnitt 12 auf die abgestimmte Szene anwenden. Fenster und Laternen betonen, helle Dächer schützen. |
| 5 | Grafikmenü, Vorher-Nachher-Vergleich, Qualitätsstufen und Leistung gemäß Abschnitten 13–14 einschließlich der neuen Optionen prüfen. |
| 6 | Gemeinsame Feinabstimmung, vollständige Tests und Abschlussbericht gemäß Abschnitten 16–17. Alle drei Karten und fünf Tageszeiten einbeziehen. 4C bleibt ausgenommen. |
