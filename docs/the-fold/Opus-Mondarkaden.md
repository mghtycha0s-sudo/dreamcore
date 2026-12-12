# Auftrag für Opus · Mondarkaden

Arbeite im aktuellen lokalen Stand von `mghtycha0s-sudo/dreamcore`. Prüfe vorab `git status -sb`, die Änderungen und neue Dateien. Das Mondhaus kann noch uncommitted sein. Bewahre die lokale Arbeit. Lies `docs/Gebaeude-Leitfaden.md`, `docs/the-fold/WEITER.md` und `docs/the-fold/Gebaeude.md`. Sieh dir die dort verlinkten Mondhausbilder bei Tag und Dämmerung an. Dieser Auftrag betrifft ausschließlich die Gebäude, Schritt 6 bleibt offen.

## Entwurf

Baue einen ersten spielbaren Prototyp der **Mondarkaden**. Stelle dir eine stille Promenade am Fluss vor. Über den Eingängen zieht sich ein Band aus hellem Putz. Unter den Bögen liegt noch Licht, obwohl die Straße schon leer ist.

Wenn mindestens drei eingeschossige Mondhäuser auf gleicher Höhe in einer geraden Reihe stehen, sollen sie wie ein zusammenhängendes Gebäude wirken. Nutze eine gemeinsame Dachkante, weiche Bögen und eine durchgehende schmale Linie aus Roségold. Die Fassaden bleiben einzeln färbbar. Gib der Mitte ein einziges surreales Detail, etwa eine schwebende Lichtperle unter einem höheren Bogen. Halte die übrigen Öffnungen ruhiger. Das Motiv soll aus der normalen Spielansicht lesbar sein.

## Technischer Rahmen

- Prüfe zuerst `src/engine/AdjacencyResolver.ts` mit `classifyEnsemble`, `zeile` und `arcadeMask`, dann `src/engine/builders/houseModuleBuilder.ts`, `moonHouse.ts`, `SceneManager.ts`, `terrainBuilder.ts` und die vorhandenen Shader und Lichtmaterialien. Die heutige Häuserzeile kennt bereits Arkaden und orientiert sie an Wegen. Entwickle diese Logik gezielt weiter.
- Leite die neue Form aus den vorhandenen Nachbarn ab. Behalte das bestehende Baumenü, die zwölf Farbvarianten und die Speicherstruktur. Einzelhäuser, Zweiergruppen, gemischte Gebäude, mehrgeschossige Häuser und bestehende Pastellhauszeilen behalten ihre bisherige Darstellung.
- Beim Entfernen, Versetzen oder Aufstocken eines Moduls müssen die verbleibenden Enden wieder sauber schließen. Vermeide doppelte Säulen, flackernde Flächen und Fenster in gemeinsamen Wänden.
- Nutze gemeinsame Materialien, bestehendes Batching und das aktuelle filmische Leuchten. Keine zusätzlichen globalen Effekte oder Punktlichter. Keine Three.js-Objekte in reaktiven Vue-Refs.

## Kurze Abnahme

Prüfe `npx tsc --noEmit` und `npm run build`. Teste im Browser kurz drei und fünf Häuser, beide Reihenrichtungen und das Entfernen des mittleren Hauses. Zeige ein Bild bei Tag und eines in der Dämmerung aus derselben Perspektive. Dokumentiere den Stand in `docs/the-fold/WEITER.md`. Danach Pause, kein automatischer Commit oder Push und kein neuer Worktree.
