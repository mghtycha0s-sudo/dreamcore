# Auftrag für Gemini Carbon · Zuschaltbare Traumvegetation

Arbeite im vorhandenen Checkout von `mghtycha0s-sudo/dreamcore`. Prüfe `git status` und erhalte alle lokalen Arbeiten. Lies zuerst `docs/the-fold/WEITER.md` zu H1, H4 und H4b, `docs/Gebaeude-Leitfaden.md` und die Referenzbilder `docs/the-fold/sonnenhof-viertel.jpg` und `docs/the-fold/H4-an.jpg`. Prüfe die vorhandene Vegetations-, Wasser-, Licht- und Shaderarchitektur in `src/engine/InstancedPropManager.ts`, `src/engine/builders/natureBuilder.ts`, `src/engine/builders/terrainBuilder.ts`, `src/engine/SceneManager.ts` und `src/engine/shaders/`. Verfolge auch die Grafikoptionen in `src/App.vue` und `src/components/HudOverlay.vue`.

Implementiere eine optionale **Traumvegetation** für das Diorama. Aus der normalen Spielansicht sollen kleine, unregelmäßige Pflanzengruppen leere Rasenflächen und Ufer gliedern. Am Wasser stehen vereinzelte weich herabhängende Weiden, silberblaues Gras und blasse Schilfblüten. Auf trockenen Wiesen wechseln sich lockere, gestaffelte Blütenkronen in Apricot, Rosé und Flieder mit freien Flächen ab. Dazwischen stehen einzelne schlanke Zypressen. Nur wenige Lichtblüten glimmen in der Dämmerung auf. Orientiere dich an der weichen Geometrie und den Pastelltönen des Mondhauses. Halte den Fluss und die Silhouetten der Gebäude gut lesbar.

## Bedienung und Bestandsschutz

- Eigener Schalter **„Traumvegetation“** in der bestehenden Grafikgruppe neben „Sanfte Vegetation“. Standard **Aus**, auch für vorhandene Nutzer ohne gesetzten Wert. Über die vorhandene Speicherung der Grafikoptionen persistieren. An und Aus müssen sofort wirken, ohne Kartenwechsel oder Neuladen.
- Aus zeigt exakt die bisherige Darstellung gemäß „Sanfte Vegetation“, „Automatische Vegetation“, „Ufergräser“ und „Samtiger Boden“. Diese Schalter behalten Werte und Funktion. Bei deaktivierter automatischer Vegetation sind auch alle neuen automatischen Pflanzen unsichtbar. „Ufergräser“ steuert ebenfalls die neuen Gräser am Wasser. Manuell gebaute Pflanzen bleiben erhalten. Nichts in den Spielstand schreiben, keine vorhandenen Pflanzen löschen.
- Nutze deterministische Positionen aus den bestehenden Daten. Keine Doppelbelegung, kein Wachstum auf Straßen, Gebäuden, Schienen, Brücken oder im offenen Wasser. Beachte Terrassenhöhen, Bauvorschau, Abriss, Rückgängig und Kartenwechsel.

## Umsetzung und kurze Prüfung

- Nutze eine eigene Builder-Datei, geteilte Materialien, Instancing und vorhandene Shader-Uniforms. Keine Einzelschleife pro Pflanze pro Frame, keine zusätzlichen Punktlichter, keine Three.js-Objekte in reaktiven Vue-Refs. Im ausgeschalteten Zustand keine neuen Draw-Calls oder laufenden Animationen. Beim Umschalten keine Ressourcen ansammeln. Ziel sind 60 FPS.
- Andere bearbeiten parallel die Gebäude. Ändere keine Gebäude-Builder, keine Registry und keine globalen Lichtstärken. Gemeinsame Dateien vor jedem Patch neu lesen und nur die eigenen Stellen ändern.
- Prüfe `npx tsc --noEmit` und `npm run build`. Kurzer Test in einem separaten Profil mit derselben Kameraposition am Fluss. Vergleiche Aus → An → Aus, Speicherung nach Neuladen, die beiden übergeordneten Sichtbarkeitsschalter und eine bebaute Terrasse. Zeige einen Bildvergleich und nenne geänderte Dateien, Prüfergebnisse und Einschränkungen. Halte danach an. Kein Commit oder Push.
