# Offene Punkte

Stand: 14.12.2026

## Himmel

- **Stufe 3 – Dämmerung und Tag**
  - Gegenüber der untergehenden Sonne: rosa Band (Venusgürtel) über bläulichem Erdschatten.
  - Pastellwolken, von Sonne und Mond von unten angestrahlt; Regler für die Wolkenmenge, Option in den Grafikeinstellungen (teuerster Teil, unter 0,5 ms geschätzt). Prompt für Gemini: `docs/wolken-prompt-gemini.md`.
- **Stufe 4 – Traummotive** (braucht Okay, weil sie etwas über Haven erzählen)
  - Traumschleier: seltene, polarlichtartige Pastellvorhänge in tiefen Nächten.
  - Sternbilder, die Umrisse von Bauwerken in Haven nachzeichnen.
- Der Wasserspiegel zeigt die neue Milchstraße und die neuen Sterne noch nicht.
- Sonnen- und Mondscheibe sind nur im Spaziermodus zu sehen, im Diorama nicht (so gewollt, ggf. überdenken).

## Sonne und Licht

- **Phase C – Feinschliff:** wärmere Fensterfarben beim Sonnenuntergang, Lichtkanten (Rim-Light).
- Rechts am Zeitregler steht noch ein Mond-Symbol, obwohl das Ende jetzt wieder Morgen ist.
- Die Mondphasen wurden im Browser nur stichprobenartig angeschaut.

## Spaziermodus und begehbare Gebäude

- Begehbar sind: Tempel, Laternenpavillon, Spielplatz, Traumkapelle, Säulenrund, Monolith-Bogen, Mondobservatorium, Oculus-Heiligtum. Weitere offene Bauwerke bei Bedarf über `walkInside` in `buildingRegistry.ts` freischalten.
- Die einzelnen Spielgeräte auf dem Spielplatz wurden nicht gezielt angelaufen.
- Springen wurde im Browser nicht getestet.
- Das Augen-Symbol auf der Träumer-Karte wurde im Browser nicht angeschaut.

## Fahrgeschäfte

- Mitfahren geht im großen Riesenrad, auf dem Spielplatz (Schaukel, Wippe, Drehscheibe, Federente), in der Achterbahn (fertige Bahn und eigene Station), im Karussell, Kettenkarussell und in den Teetassen (`src/engine/rides/rideProfiles.ts`).
- Noch offen:
  1. Eisenbahn: über die Bahnstrecke (`railLine`), braucht zusätzliche Anbindung.
  2. Wasserrutschen: über eine Pfadlinie, braucht zusätzliche Anbindung.
- Achterbahn: In engen Kurven dreht sich der Blick sehr schnell; ggf. Drehung glätten. Nur die Turmbahn wurde getestet, nicht Portalbahn, Mondspirale und selbst gezogene Strecken.
- Teetassen: Die Blickberuhigung (`headingComfort` 0,8) ist geschätzt.
- Karussell: Auf den Pferden (Skalierung 1,3) sitzt die eigene Figur in der 3. Person etwa 0,03 versetzt.
- Kettenkarussell: Ein beobachteter Träumer neigt sich mit dem Sitz voll mit (`Dreamers.ts`).
- Im Diorama gibt es noch keinen Einstieg ins Fahrgeschäft, nur im Spaziermodus.

## Testkarte

- In der Testkarte des Browserfensters stehen noch Testbauten: Tempel, Pavillon, Spielplatz, Achterbahn, Karussell, Kettenkarussell, Teetassen.
