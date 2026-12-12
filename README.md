# Dreamcore Haven

Ein surreales, isometrisches Miniatur-Diorama zum Bauen: eine schwebende Insel aus Moos, Felsnadeln und stillem Wasser im indigofarbenen Nichts. Pastellhäuser, gerippte Spire-Türme, glühende Monolith-Bögen, schwebende Orbs, Traum-Pfade und Bogenbrücken. Keine Menschen, nur Stille.

Vite + TypeScript + Three.js + Vue 3 (nur HUD). 100 % prozedurale Geometrie, Shader, Texturen und Web Audio, keine externen Assets.

```bash
npm install
npm run dev
npm run build
```

**Steuerung:** Klicken zum Bauen, mit gedrückter linker Maustaste die Karte verschieben, mit gedrückter rechter drehen, `R`/kurzer Rechtsklick dreht das Bauwerk, `W`/`A`/`S`/`D` verschiebt die Kamera, `Q`/`E` dreht sie in Vierteln, `Esc` wechselt in den Auswahl- und Verschiebemodus; dort ein Gebäude kurz gedrückt halten und dann ziehen, um es zu verschieben (sofortiges Ziehen verschiebt die Karte). Mit gedrückter Maus malst du Pfade, Wasserläufe, Haine oder Abriss; Rückgängig nimmt den ganzen Strich zurück.

**Wohnmodule:** Häuser sind Pastell-Kuben, die mit ihren Nachbarn zu einem Gebäude verschmelzen – ohne Zwischenwände, mit durchgehendem Dach. Ein erneuter Klick auf ein Modul stockt ein Geschoss auf (bis 4); der Abriss trägt zuerst das oberste Geschoss ab. Das Dach eines niedrigeren Nachbarn wird zur Dachterrasse mit Geländer und Glastür. Ein Geschoss ist genau eine Terrassenstufe hoch, daher wachsen Häuser über Terrassenkanten hinweg zu Hangsiedlungen zusammen.

**Ensembles:** Die Form einer Modulgruppe bestimmt, was entsteht – der Tooltip nennt es: *Pavillon* oder *Wohnturm* (einzeln), *Doppelhaus*, *Zeilenhaus mit Laubengang* (3+ in einer Reihe, Erdgeschoss als Säulengang), *Winkelhaus* (L-Form, in der Innenecke wächst ein Blütenbaum), *Stadtvilla* (2×2, bei gleicher Höhe mit Dachgarten und Dachpool), *Hofhaus* (Ring um eine freie Kachel: Arkaden zum Hof, im leeren Hof ein Brunnen mit schwebendem Orb) sowie *Siedlung* und *Hangsiedlung* über mehrere Terrassen.

**Terrassen:** Mit *Anheben* und *Absenken* formst du freie Wiesenkacheln in bis zu drei Ebenen. Gebäude stehen immer ganz auf einer Ebene; Traum-Pfade, die eine Ebene auseinanderliegen, verbinden sich automatisch mit einer Treppe. Wasserläufe lassen sich auch auf Terrassen graben: Wo ein Bach an eine tiefere Kachel stößt, stürzt er als Wasserfall hinab – mit Schaumteppich und aufsteigender Gischt am Fuß.

**Stimmung:** Der Regler im Panel *Atmosphäre & Grafik* führt durch fünf Stimmungen – *Pastell-Morgen*, *Heller Traumtag*, *Goldene Stunde*, *Dämmerung* und *Tiefe Nacht* –, die jeweils über einen eigenen Bereich stabil bleiben. *Traumzeit läuft* lässt die Stimmung langsam von selbst hin- und zurückwandern. *Traumdrift* steuert, wie stark Nebel, Sternenstaub und Licht-Orbs treiben.

**Signaturen:** Der Bach stürzt an der Inselkante als Wasserfall ins Nichts; das Wasser spiegelt den Himmel einen halben Traumtag entfernt (nachts goldenes Licht, am Tag die Dämmerung); die *Tür ins Nichts* zeigt einen fremden Himmel.

Der *Laternenpavillon* unter **Wohnen & Wege** lässt sich an beiden offenen Seiten mit Traumpfaden verbinden. Im *Mondobservatorium* dreht sich ein Teleskop langsam unter der offenen Kuppel. Unter **Atmosphäre & Grafik** kannst du leichten Bodennebel entlang der Wasserläufe einschalten.

**Ladenmodule:** Unter **Wohnen & Wege → Ladenmodul** wählst du Café, Blumenladen oder Kiosk. Alle drei teilen sich mit benachbarten Läden auf derselben Höhe Boden und Dach. Eine Glashalle direkt daneben öffnet sich zur Ladenpassage. An Traumpfaden leuchten die Schilder und die Markisen fahren aus. Die Ladenart gilt pro Geschoss und bleibt beim Speichern erhalten. Mit **Umschalt+Klick** im Auswahlmodus wechselst du die Art des obersten Ladengeschosses. Läden, Wohnungen und Glashallen lassen sich bis zu vier Geschosse hoch stapeln.

Im Reiter **Vergnügungspark** kannst du einen *Rutschenturm* und ein *Auslaufbecken* setzen und dazwischen offene *Rutschenrinnen* und geschlossene *Rutschenröhren* ziehen. Übermale einen Abschnitt mit der jeweils anderen Bauform, um ihn zu öffnen oder zu schließen. Die Teile verbinden sich auch über Wasser, Kurven und unterschiedliche Terrassenhöhen. Mit vollständig verbundener Strecke fließt Wasser. Ein Zug mit der Rutschenbürste lässt sich in einem Schritt rückgängig machen. Fertige Fahrgeschäfte findest du im selben Reiter.

Der [Leitfaden für neue Gebäude](docs/Gebaeude-Leitfaden.md) enthält eine kopierbare Auftragsvorlage, die gemeinsamen Materialien und ein Beispiel für Fenster, Licht und Batching.

Der [Plan für den Godot-Pilot](docs/godot-plan.md) beschreibt das erste Testviertel mit Bewohnern, den Vergleich der Optik und die Kriterien für einen späteren Engine-Wechsel.
