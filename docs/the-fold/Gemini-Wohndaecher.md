# Zwei unabhängige Aufträge für Gemini

## 1 · Dach des 2×2-Wohnblocks

Arbeite im Repository `mghtycha0s-sudo/dreamcore`. Die neue Optik wird Standard. Nutze keinen Surreal-Test-Schalter und lass den globalen Umbau der Grafikoptionen unberührt. Überarbeite ausschließlich das gemeinsame Dach eines quadratischen Wohnblocks aus vier gleich hohen Wohnmodulen (2×2). Lies zuerst `docs/Gebaeude-Leitfaden.md` und schau dir `docs/the-fold/wohn-und-ladenkomplexe.jpg` sowie die Mondhaus-Bilder bei Tag und Dämmerung an.

Die aktuelle Kombination aus aufgesetzter Kuppel und zwei symmetrischen Pflanzkästen wirkt auf mich etwas möbliert. Ich wünsche mir ein Dach, das die vier Häuser zu einem einzigen eleganten Gebäude verbindet. Mein Favorit ist eine stille Dachterrasse mit einem leicht eingelassenen, runden Oberlicht aus opalem Glas. Eine flache, weich gerundete Einfassung aus hellem Putz geht an einer Seite in eine gebogene Sitzbank über. Eine feine, unterbrochene Roségoldlinie greift das Mondhaus auf. Lass bewusst freie Fläche. Ein kleines, in die Brüstung integriertes Pflanzbeet reicht. In der Dämmerung darf unter dem Glas ein schwacher warmer Lichtschein sichtbar werden.

Prüfe `src/engine/builders/districtArchitecture.ts` mit `addSharedRoof` und `addGardenDome`, dazu `houseModuleBuilder.ts` und `AdjacencyResolver.ts`. Begrenze den Entwurf auf `!shop && roof.width === 2 && roof.depth === 2`. Behalte die bestehende `roof.owner`-Logik bei. Das Dach muss beim Drehen, Umfärben, Aufstocken oder Entfernen eines Moduls korrekt reagieren. Lass Läden, größere Dächer, Einzelhäuser, Mondarkaden und Kapelle unangetastet.

Nutze bestehende Materialien und Batching. Vermeide zusätzliche Lichtquellen und Änderungen an globalen Effekten. Prüfe `npx tsc --noEmit` und `npm run build`. Zeige einen kurzen Vorher-nachher-Vergleich aus derselben Spielperspektive bei Tag und Dämmerung. Erhalte fremde lokale Änderungen. Kein Commit oder Push.

## 2 · Penthouse-Wohnungen

Überarbeite in `mghtycha0s-sudo/dreamcore` ausschließlich die Penthouses auf Wohnhäusern. Die neue Optik wird Standard. Nutze keinen Surreal-Test-Schalter und lass den globalen Umbau der Grafikoptionen unberührt. Schau dir den Screenshot des U-förmigen Wohnblocks, falls beigefügt, und die Referenzbilder des Mondhauses in `docs/Gebaeude-Leitfaden.md` an. Die großen hellen Dachplatten wirken schwer. Die kleinen runden Aufsätze wiederholen sich, und die roten Schirme ziehen den Blick von den Wohnungen weg.

Entwirf eine schwebend wirkende Dachwohnung mit einer bewohnten Loggia. Gib dem Dach eine dünne, perlmuttfarbene Kante mit weich gerundeten freien Ecken. Eine schmale Schattenfuge und leicht zurückgesetzte Glaswände sollen das Dach optisch vom Wohnraum lösen. Lass an einer Stelle das Glas um die Ecke laufen. Durch ein klares Fenster sieht man ein warm beleuchtetes Sofa mit einer einzelnen Leselampe.

Gestalte verbundene Penthouses als zusammenhängende Wohnung. Die Dachkante soll durchlaufen, auch um eine Ecke. Halte den Innenhof des U-förmigen Blocks offen. Ersetze die wiederholten Dachknöpfe durch höchstens ein bündiges Oberlicht pro zusammenhängender Dachfläche. Auf der Terrasse wünsche ich mir einen eingelassenen kleinen Pool mit einer schwebenden Perle und eine eingebaute Sitzbank. Lass die roten Schirme auf Wohndächern weg. Bewahre die ruhigen, freien Flächen.

Prüfe `src/engine/builders/penthouseBuilder.ts` mit `buildPenthouse`, `calmPavilionRoof` und der Dachplatte selbst, außerdem `glassHallBuilder.ts` und `AdjacencyResolver.ts`. Begrenze die Änderungen auf Wohngebäude mit `ctx.penthouse && !ctx.penthouseOnShop`. Erhalte Laden-Wintergärten, normale Glashallen, das separate 2×2-Wohndach und vorhandene Spielstände.

Nutze bestehende Glas-, Wasser- und Lichtmaterialien sowie Batching. Prüfe ein einzelnes Penthouse, eine Reihe und den U-Block bei Tag und Dämmerung. Kontrolliere beim Entfernen eines Moduls auf offene Kanten und doppelte Möbel. Zeige einen kurzen Bildvergleich, prüfe `npx tsc --noEmit` und `npm run build`. Erhalte fremde lokale Änderungen. Kein Commit oder Push.
