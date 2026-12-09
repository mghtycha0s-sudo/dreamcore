# Godot-Pilot für Dreamcore Haven

Dreamcore Haven soll vom ruhigen Diorama zu einem Aufbauspiel wachsen. Bewohner sollen ihre Häuser verlassen, einkaufen, den Park besuchen und abends heimkehren. Der erste Godot-Prototyp prüft, ob dieser Alltag mit der vertrauten Optik und guter Bildrate auf dem Desktop funktioniert. Der Browser bleibt eine optionale Veröffentlichungsform.

## Das Testviertel

Wir wählen einen Ausschnitt aus einem bestehenden Spielstand mit Wohnmodulen, Glashalle, Wasser und einem Parktor mit durchführendem Weg. Eine Rutsche mit offenen und geschlossenen Abschnitten führt ins Auslaufbecken. Ein Riesenrad liefert Bewegung im Hintergrund. Dazu kommt ein kleiner Laden als Ziel für die Bewohner.

Der Pilot verwendet Godot 4 mit GDScript und startet auf Windows mit Forward+. Die genaue Godot-Version halten wir beim Anlegen fest. Für einen späteren Browserexport testen wir dieselbe Szene mit dem Compatibility-Renderer. [Godot-Renderer](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html) · [Godot-Web-Export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)

## 1. Referenz in Three.js festhalten

- Einen Beispielspielstand mit festen IDs, Seeds und einer kurzen Route sichern. Dieselbe Datei dient später als Import- und Wiederholungstest.
- Morgen, Goldene Stunde und Tiefe Nacht mit identischer Kameraposition, Zoomstufe und Auflösung aufnehmen. Zusätzlich eine Kameradrehung am Wasser festhalten. Darin sollen geriffeltes Glas, das Wasser mit fremder Tageszeit, der Miniaturfokus und die beleuchteten Rutschen gut sichtbar sein.
- Zwei feste Grafikeinstellungen für den Vergleich dokumentieren. Eine zeigt den aktuellen Standardlook, die andere schaltet Tagesglühen, Kantenglättung, Kontaktschatten und Vignette aus. Traum-Bloom, Auflösung und Render-Skalierung werden für jeden Lauf mit erfasst.

## 2. Viertel in Godot importieren und den Look abgleichen

| Aus dem bestehenden Projekt | Vorgehen im Pilot |
| --- | --- |
| Spielstand und Raster | Das 40×40-Raster mit Wasser, Terrassen, Gebäude-IDs, Positionen, Drehungen, Seeds und Stimmung aus einem JSON-Export lesen. Gemischte Geschosse und Wege unter Parktoren bleiben Teil der Daten. Die Referenzdatei über ein kleines Importwerkzeug laden. |
| Modelle und Materialien | Ausgewählte Varianten von Parktor, Riesenrad, Wohnmodul und Glashalle als glTF exportieren. Maßstab, Materialien und Drehpunkte prüfen. Die Glashalle braucht auch eine Fassung, deren Glasmaterial in Godot neu zugewiesen wird. [Godot-Importformate](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html) |
| Modulare Verbindungen | Das vorhandene Regelwerk für Fassaden, Wege, Höhen und Rutschenanschlüsse als Vorlage verwenden. Godot baut aus denselben Daten Parkdurchgang, Rutschentrasse und Anschlüsse auf. Statische Modelle können aus dem Export kommen, zusammengesetzte Formen entstehen aus den Bauregeln. |
| Licht und Shader | Isometrische Kamera, Palette und Tageszeiten zuerst abgleichen. Danach Wasser, Riffelglas und Miniaturfokus umsetzen und die vier Grafikschalter wieder erreichbar machen. Aufnahme und Kameradrehung aus Phase 1 dienen als direkter Vergleich. [Godot-Umgebung und Bildeffekte](https://docs.godotengine.org/en/stable/tutorials/3d/environment_and_post_processing.html) |
| Klang | Einen Bauklang und einen Übergang von Tag zu Nacht als Referenz übernehmen. Im Pilot können exportierte Audiodateien die Klangidee abbilden. Die adaptive Synthese folgt bei einer Portierung als eigener Teil. |

Der erste Sichttest zählt erst, wenn die Szene auch in Bewegung funktioniert. Beim Drehen der Kamera sollen Wasser und Glas ihren Charakter behalten. Von der Goldenen Stunde zur Nacht sollen die Fenster und der Park weiterhin wie dieselbe Welt wirken.

Die entsprechenden Stellen im aktuellen Projekt sind [Spielstand und Raster](../src/state/worldState.ts), [Gebäudedefinitionen](../src/engine/buildingRegistry.ts), [Nachbarschaften](../src/engine/AdjacencyResolver.ts), [Rutschenanschlüsse](../src/engine/slideNetwork.ts) und [Stimmungen](../src/engine/dreamMoods.ts).

## 3. Einen Tagesablauf spielbar machen

1. **Haus → Laden → Park → Haus.** Der Prototyp bekommt zunächst 50 Bewohner. Sie starten zeitversetzt, kaufen im Laden aus einem gemeinsamen Warenbestand und gehen danach zum Park. Die erste Attraktion hat eine Kapazität und eine einfache Warteschlange.
2. **Wege aus dem Bauraster ableiten.** Wege, Treppen und begehbare Durchgänge liefern die Verbindungen. Häuser, Laden und Attraktion bekommen Eingänge. Das Parktor muss tatsächlich Teil einer Route sein. Ein neu gebauter oder entfernter Weg aktualisiert die betroffenen Routen.
3. **Simulation und Darstellung getrennt halten.** Ein Bewohner speichert Haus, Ziel, Wegabschnitt und aktuellen Zustand. Die Logik startet mit zehn festen Takten pro Sekunde und lässt sich mit einem Seed wiederholen. Godot stellt die Positionen zwischen diesen Takten flüssig dar und entscheidet, welche Figuren sichtbar sind.
4. **Fehlerfälle spielbar lösen.** Ist ein Laden leer, ein Fahrgeschäft voll oder ein Weg unterbrochen, wartet der Bewohner oder sucht ein erreichbares Ziel. Beim Speichern und Laden bleiben Wohnung, Ziel, Warenbestand und Tageszeit erhalten.

Das Ergebnis ist ein kurzer Spielablauf, bei dem eine Bauentscheidung den Alltag verändert. Sperrt man den Parkweg, suchen die Bewohner eine andere Route. Schließt man den Durchgang wieder an, erreichen sie den Park erneut.

## 4. Bildrate messen und über den Port entscheiden

1. **Die Szene vergleichen.** Three.js und der Godot-Desktop-Build laufen auf demselben Rechner in 1080p mit derselben Kamerafahrt und vergleichbaren Grafikeinstellungen. Der erste Lauf misst das Viertel ohne Bewohner. Danach messen wir Godot mit 50 Bewohnern als Ziel und 200 als Lastprobe.
2. **Bildzeiten statt nur Durchschnitts-FPS erfassen.** Nach einer kurzen Aufwärmphase messen wir je Lauf eine Minute. Wir notieren die Hardware, durchschnittliche FPS, das 95. Perzentil der Bildzeiten und sichtbare Hänger beim Bauen oder beim Stimmungswechsel. Für die Pilotgröße gilt ungefähr 16,7 ms pro Bild als Zielwert für 60 FPS. Bei Engpässen prüfen wir im Profiler getrennt, wie viel Zeit Rendering, Routen und Simulation brauchen. [Godot-Entwicklungswerkzeuge](https://docs.godotengine.org/en/stable/about/list_of_features.html)
3. **Optional im Browser prüfen.** Derselbe Spielstand soll im Compatibility-Export laden. Ein kurzer Test deckt Eingabe, Grafik, Ton und Speichern ab. Abweichungen beim Look oder der Bildrate fließen in die Entscheidung ein, ob sich ein eigener Web-Build lohnt. [Godot-Web-Export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)

**Ein weitergehender Godot-Port lohnt sich, wenn drei Dinge zusammenpassen.** Der direkte Vergleich bei Tag und Nacht zeigt den vertrauten Dreamcore-Look. Die Bewohner reagieren sichtbar auf Änderungen am Viertel. Der Desktop-Build erreicht das Leistungsziel auf dem gewählten Testrechner. Falls ein Punkt offen bleibt, schätzen wir den konkreten Aufwand anhand der Messung ein und führen den Browser-Prototyp währenddessen als spielbare Ausgangsbasis weiter.

Nach dieser Entscheidung folgen die restlichen Bauwerkzeuge, die übrigen Gebäude und der Ausbau der Wirtschaft mit Versorgung und Handel. Erst dann lässt sich sinnvoll planen, wie groß die Siedlungen werden sollen und wie viele Bewohner gleichzeitig sichtbar sein können.
