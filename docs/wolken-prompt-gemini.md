# Prompt für Gemini: Pastellwolken im Himmels-Shader

Mitschicken: `src/engine/shaders/dreamSkyShader.ts` und `src/engine/shaders/cloudShadow.ts` (beide vollständig).

---

Du arbeitest an „Dreamcore Haven“, einem pastelligen, surrealen Traum-Diorama in Three.js (r16x, WebGL2, TypeScript, Vite). Angehängt sind zwei Dateien:

- `dreamSkyShader.ts`: der Himmel. Ein einziges Vollbild-Quad, das nach den undurchsichtigen Objekten auf der Far-Plane gezeichnet wird, also nur dort, wo wirklich Himmel zu sehen ist. Es gibt zwei Modi:
  - **Diorama** (`uWalk < 0.5`): Die Kamera schaut von schräg oben auf eine schwebende Insel. Der Himmel ist ein fester Ausschnitt (synthetischer Blickstrahl `ray`, Konstanten `DIORAMA_TAN`, `DIORAMA_PITCH`).
  - **Spaziermodus** (`uWalk > 0.5`): Ego-Perspektive auf Augenhöhe. `ray` ist die echte Blickrichtung in Weltkoordinaten (y nach oben). Der Himmel ist eine Kuppel mit Horizont, Sonne, Mond, Sternen und Milchstraße.
- `cloudShadow.ts`: Wolkenschatten, die über die Insel ziehen. `cloudShadowAt(worldPos)` nutzt Rauschen auf `wp.xz * 0.075`, das mit `uCloudTime` driftet. Die Wolken am Himmel sollen dazu passen.

## Aufgabe

Baue weiche, pastellige Wolken in den Himmels-Shader ein, die von Sonne und Mond angestrahlt werden.

**Aussehen**
- Stil: weich, verträumt, Pastell, wie ein Aquarell oder ein Ghibli-Himmel. Keine fotorealistischen Gewitterwolken, keine harten Kanten, kein Rauschen, das nach Rauschen aussieht.
- Die Form sind Haufen- und Schleierwolken in einer Schicht. Mehrere Ebenen Parallaxe sind schön, aber kein Muss.
- Licht:
  - Die Seite zur Sonne bekommt einen hellen Rand (Silver Lining, wenn die Wolke vor der Sonne steht).
  - Die Unterseite wird abends von unten in Gold und Rosa angestrahlt (`uSunColor`, `uGlow`, `uSunDir.y` nahe 0).
  - Nachts sind die Wolken dunkel und bläulich, mit einem Silberrand vom Mond (`uMoonDir`, Helligkeit über `uMoonGlow`). Sie verdecken Sterne und Milchstraße.
  - Bei Tag nehmen sie die Himmelsfarben `uTop`, `uBottom` und `uGlow` auf, damit sie zu jeder Stimmung passen.
- Wolken vor Sonne oder Mond dämpfen deren Scheibe.

**Geometrie (Spaziermodus)**
- Die Wolken liegen auf einer gedachten Ebene in fester Höhe über der Insel, z. B. y = 6 Welteinheiten. Die Insel ist etwa 40 × 40 Einheiten groß, die Augenhöhe liegt bei rund 0,3 bis 4.
- Den Strahl mit der Ebene schneiden und Rauschen auf dem Schnittpunkt auswerten. So ziehen die Wolken mit Perspektive zum Horizont hin zusammen.
- Zum Horizont hin weich in den Dunst ausblenden, damit kein Aliasing entsteht.
- Eine neue Uniform `uCamPos` (vec3) liefert die Kameraposition.
- Drift mit `uCloudTime`, in derselben Richtung und Geschwindigkeit wie `cloudShadowAt`, damit Wolken und Schatten ungefähr zusammenpassen.

**Diorama**
- Einfachere Variante im festen Himmelsausschnitt, nur ein paar schwebende Wolkenbänke im Hintergrund. Den bestehenden Stil nicht überladen.

**Steuerung**
- Neue Uniform `uCloudAmount` (0 bis 1): 0 = klarer Himmel, 0,4 = schöne Haufenwolken, 1 = fast bedeckt. Wenn `uCloudAmount` 0 ist, darf es keinerlei Rechenaufwand geben (früh aussteigen).
- Neue Uniform `uCloudTime` (float), dieselbe Zeit wie bei den Wolkenschatten.

## Harte Vorgaben

1. **Leistung:** Höchstens etwa 0,5 ms pro Bild bei 1080p auf einer Mittelklasse-GPU.
   - Kein Raymarching mit vielen Schritten. Höchstens 4 bis 5 Oktaven 2D-Rauschen, plus höchstens 2 zusätzliche Abtastungen für die Beleuchtung (in Richtung Sonne versetzt).
   - Keine Texturen, keine zusätzlichen Renderdurchgänge, keine Render-Targets.
2. Alles bleibt in `dreamSkyShader.ts`: neue GLSL-Funktionen plus die neuen Uniforms im Interface `DreamSkyUniforms` und in `createDreamBackdrop()`.
3. Nichts Bestehendes verändern oder entfernen: Sonne, Mond, Sterne, Milchstraße, Mondhof, Sternschnuppen, Diorama-Hintergrund. Die Wolken legen sich darüber.
   - Reihenfolge in `main()`: Himmelsverlauf → Schleier → Sterne/Milchstraße → **Wolken** → `celestial()` (Sonne/Mond) → Vignette.
   - Damit Sonne und Mond hinter Wolken gedämpft werden, gib aus der Wolkenfunktion auch die Deckung zurück (z. B. `vec4(farbe, deckung)`) und reiche sie an `celestial()` weiter.
4. GLSL ES 3.0 / WebGL2-kompatibel, keine Erweiterungen. Variablennamen nicht mit vorhandenen kollidieren lassen (`hash`, `noise`, `noise3`, `ray`, `sky`, `base`, `px`, `e` sind belegt).
5. Kommentare auf Englisch, kurz, im Stil der Datei.

## Gewünschte Ausgabe

1. Die vollständige, geänderte `dreamSkyShader.ts`.
2. Ein kurzer Codeabschnitt dazu, wie die Uniforms pro Bild gesetzt werden: `uCamPos` aus der Spaziermodus-Kamera, `uCloudTime`, `uCloudAmount` als Einstellung, Standard 0,4. Das baue ich selbst in `SceneManager.ts` ein.
3. Drei bis fünf Sätze dazu, welche Werte man zum Abstimmen drehen kann (Höhe, Größe, Weichheit, Farben).
