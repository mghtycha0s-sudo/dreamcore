# DREAMCORE HAVEN – THE FOLD
## Visual Atmosphere & Advanced Shader Update

Arbeite auf Basis des Repositories mghtycha0s-sudo/dreamcore
und des aktuellen lokalen Projektstands.

Übernimm die Rolle eines erfahrenen Creative Directors,
Senior Technical Artists und Three.js/GLSL Rendering Engineers.

Du hast ausdrücklich kreative Freiheit bei der visuellen
Ausgestaltung, den Shader-Techniken und der technischen Umsetzung.

Das Ziel ist ein außergewöhnlich hochwertiges, atmosphärisches,
mystisches und emotional wirkungsvolles Dreamcore-Diorama.

Nutze den beigefügten Screenshot als visuelle Referenz für unsere
bestehende Welt und ihre künstlerische Identität.

# 1. WICHTIG – ARBEITSVERZEICHNIS

Arbeite direkt im bestehenden lokalen Projekt unter

C:\Coding\dreamcore

Die Änderungen müssen anschließend unter
http://localhost:5173/
sichtbar sein.

Erstelle keinen separaten Worktree für diese Aufgabe.

Prüfe vor Beginn den aktuellen Git-Status und den Bezug zu
origin/main. Erhalte sämtliche vorhandenen lokalen Änderungen,
insbesondere den bereits überarbeiteten Wasser-Shader mit
lokaler Flussrichtung, die Gebäudevarianten und die Audio-Erweiterungen.

Keine fremden Änderungen zurücksetzen oder überschreiben.

# 2. ARCHITEKTUR ZUERST VERSTEHEN

Analysiere vor jeder Implementierung insbesondere

- src/engine/SceneManager.ts
- src/engine/dreamMoods.ts
- src/engine/shaders/*
- src/engine/builders/terrainBuilder.ts
- src/engine/builders/buildingBuilders.ts
- src/engine/builders/liminalBuilders.ts
- src/engine/builders/poolBuilders.ts
- src/engine/BuildingBatches.ts
- src/engine/AtmosphereParticles.ts
- src/engine/AmbientMotion.ts
- src/engine/InstancedPropManager.ts
- src/engine/Dreamers.ts
- src/engine/AudioManager.ts
- src/state/*
- die bestehenden Grafikoptionen und das HUD

Verstehe die vorhandene Rendering-Pipeline, die orthografische
Kamera, Schattenberechnung, Materialverwaltung, World-Space-
Koordinaten, Shader-Uniforms und das Post-Processing.

Nutze vorhandene Systeme und erweitere sie sinnvoll.

# 3. KÜNSTLERISCHE VISION

Die Welt soll sich anfühlen wie eine Erinnerung an einen Ort,
den man niemals besucht hat.

Orientiere dich atmosphärisch an

- The Fold
- Dreamcore
- Liminal Spaces
- Poolcore
- surrealer Pastellarchitektur
- nostalgischer Sommerabendstimmung
- analoger Traumfotografie
- geheimnisvollen, verlassen wirkenden Freizeitparks
- einer schwebenden Miniaturwelt zwischen Realität und Traum

Die Welt soll gleichzeitig friedlich, wunderschön, vertraut,
leicht melancholisch und unerklärlich wirken.

Bewahre die bestehende stilisierte Low-Poly-Diorama-Ästhetik.

Vermeide

- übertriebene Neonfarben
- aggressives Bloom
- ausgebrannte weiße Flächen
- permanent sichtbare Glitzerpartikel
- hektische Animationen
- überladene Effekte
- gewöhnliche Fantasy-Magie
- Horrorästhetik
- unruhige Bildschirmverzerrungen
- starke Unschärfe im spielbaren Bereich

Die visuelle Qualität soll vor allem durch Licht, Materialität,
Räumlichkeit, Kontraste und subtile Bewegung entstehen.

# 4. ECHTE WASSERSPIEGELUNGEN

Implementiere hochwertige, performante Reflexionen für Flüsse,
Wassergräben und natürliche Wasserbecken.

Der lokale DreamWaterShader besitzt bereits World-Space-Normalen,
eine Flow-Map und eine vorbereitete sampleReflection()-Funktion.

Nutze diese Architektur.

Untersuche hierfür insbesondere eine planare Spiegelkamera mit
WebGLRenderTarget und einer angepassten orthografischen Projektion.

Die Wasseroberfläche soll sichtbar reflektieren

- Gebäude und Fassaden
- Brücken
- Zypressen und Vegetation
- Riesenräder und Fahrgeschäfte
- Monolithen
- leuchtende Fenster
- Laternen
- den Himmel und atmosphärische Farben

Gestalte die Reflexionen künstlerisch.

Sie sollen leicht verschwommen, durch die Oberflächennormalen
gebrochen und abhängig von Blickwinkel, Wassertiefe,
Strömung und Windstärke sein.

Die Spiegelungen dürfen niemals wie ein perfekter Glasboden wirken.

Besonders bei Dämmerung und Nacht sollen sich warme Lichtquellen
in sanften, gebrochenen Lichtstreifen auf dem Wasser spiegeln.

Technische Anforderungen

- Reduzierte, konfigurierbare Render-Target-Auflösung.
- Geeignete Clipping-Ebene an der Wasseroberfläche.
- Keine rekursiven Spiegelungen.
- Wasser selbst aus dem Reflexionspass ausschließen.
- HUD, Bauvorschau, Auswahlmarkierungen und Hilfsobjekte ausschließen.
- Keine erneute vollständige Post-Processing-Kette im Reflexionspass.
- Schattenkarten möglichst wiederverwenden.
- Unnötige Render-Target-Aktualisierungen vermeiden.
- Kamerabewegungen und Zoom ohne sichtbares Nachziehen behandeln.
- Ressourcen korrekt bei Resize und Dispose verwalten.
- Bestehendes Building-Batching berücksichtigen.
- Unterschiedliche Wasserhöhen auf Terrassen korrekt behandeln.

Eine gemeinsame Spiegelungsebene für unterschiedlich hohe
Wasserflächen darf keine geometrisch falschen Reflexionen erzeugen.
Nutze für erhöhte Gräben bei Bedarf den vorhandenen prozeduralen
Himmel als günstigen Fallback.

Bewahre unbedingt die vorhandene lokale Flussrichtung.

Die Wasseranimation muss weiterhin dem tatsächlichen Flusslauf,
den Kurven, Kanälen und Abflüssen folgen.

Ergänze optional eine sehr subtile surreale Ebene.

Gelegentlich erkennt man tief unter der Wasseroberfläche
Säulen, Lichtfenster oder Silhouetten einer anderen Welt.

Diese Erscheinungen sollen selten, mehrdeutig und sehr dezent sein.

# 5. WASSERLICHT UND KAUSTIKEN

Entwickle ein hochwertiges System für gebrochenes Wasserlicht.

Das Wasser soll seine Umgebung sichtbar beeinflussen.

Beispiele

- Türkisfarbene Lichtbewegungen an Brückenunterseiten.
- Langsam wandernde Kaustiken an Poolwänden.
- Dezente Lichtmuster auf Fassaden unmittelbar am Ufer.
- Kühles reflektiertes Licht auf Felsen und Terrassenwänden.
- Sanfte Lichtbrechung im flachen Wasser.
- Feuchte, leicht glänzende Uferbereiche.

Nutze möglichst gemeinsame World-Space-Shader-Berechnungen sowie
die vorhandenen Wasser-, Höhen- und Feuchtigkeitsinformationen.

Berücksichtige den Abstand zum Wasser, die Oberflächennormale
und die tatsächliche Wasserhöhe.

Verhindere, dass Kaustiken durch Gebäude hindurch oder auf
weit entfernten Dächern sichtbar werden.

# 6. WANDERNDE LICHTINSELN

Erweitere das bestehende Wolkenschatten-System um großflächige,
organische Lichtfelder.

Diese Lichtinseln sollen langsam und nahezu unmerklich
über die Landschaft wandern.

Sie beeinflussen gemeinsam

- Terrain
- Gebäude
- Vegetation
- Wasser
- Monumente

Erzeuge unterschiedliche Farbtemperaturen je nach Tageszeit.

Morgen       – weiches Pfirsichlicht
Tag          – perlmuttfarbenes, leicht goldenes Licht
Gold         – honigfarbene Lichtfelder
Dämmerung    – rosaviolette Lichtinseln
Nacht        – silbernes, bläuliches Mondlicht

Die Übergänge sollen extrem weich und natürlich sein.

Nutze hierfür bevorzugt das bestehende cloudShadow.ts-System
und gemeinsame Shader-Uniforms.

Keine zusätzlichen dynamischen PointLights für diesen Effekt.

# 7. INDIREKTES LICHT UND FARBAUSTAUSCH

Simuliere stilisiertes indirektes Licht zwischen benachbarten
Oberflächen.

Beispiele

- Eine rosafarbene Hauswand färbt den angrenzenden Boden
  ganz leicht warm.
- Türkisfarbenes Poolwasser beleuchtet benachbarte Wände.
- Gras erzeugt einen schwachen grünen Lichtanteil an Gebäudesockeln.
- Warme Fenster werfen nachts weiches Licht auf die Umgebung.
- Unter Arkaden und Vordächern entstehen farbige Schatten.

Prüfe hierfür eine kostengünstige, räumliche Licht- oder Farbkarte,
die bei Gelände- und Gebäudeänderungen aktualisiert wird.

Nutze vorhandene Material- und Batching-Systeme.

Vermeide eine teure vollständige Global-Illumination-Simulation.

Der Effekt soll die Gebäude optisch mit ihrer Umgebung verbinden.

# 8. ATMOSPHÄRISCHE TIEFE UND NEBEL

Entwickle den vorhandenen GroundMistPass weiter.

Der Nebel soll sich räumlich glaubwürdig in die Welt legen.

- Langsame Nebelbewegungen durch Täler.
- Dichtere Nebelbänke in tieferen Landschaftsbereichen.
- Nebel, der über Terrassenkanten hinabgleitet.
- Kleine Nebelreste unter Brücken.
- Dünner Dunst über einzelnen Wasserflächen.
- Sanfte Lichtstreuung in der Nähe leuchtender Monumente.
- Räumliche Staffelung zwischen Vordergrund und Hintergrund.

Die Mitte tiefer Wasserflächen muss ihre Klarheit behalten.

Vermeide eine gleichmäßige milchige Schicht über der gesamten Szene.

Nutze die vorhandene DepthTexture, Terraininformationen,
Wasserinformationen und World-Space-Rekonstruktion.

Berücksichtige die Besonderheiten der orthografischen Kamera.

Ergänze außerdem eine subtile atmosphärische Perspektive,
bei der entfernte Bereiche etwas weicher, kühler und
weniger kontrastreich erscheinen.

Bauen, Auswählen und Platzieren müssen weiterhin gut lesbar sein.

# 9. UNMÖGLICHE SCHATTEN

Implementiere einen selten auftretenden surrealen Schatteneffekt.

Manchmal zieht der riesige Schatten eines unsichtbaren Objekts
langsam über die Insel.

Mögliche Formen

- Ein gigantischer Ring.
- Ein unbekanntes schwebendes Bauwerk.
- Ein surreal großes Riesenrad.
- Eine monumentale Säulenreihe.

Die tatsächliche Quelle dieses Schattens bleibt unsichtbar.

Das Ereignis dauert etwa 20–40 Sekunden und tritt mit
ausreichend langen, zufälligen Pausen auf.

Verwende prozedurale World-Space-Masken und das vorhandene
Wolkenschatten-System.

Keine zusätzliche Schattenkamera.

Der Effekt muss subtil, ruhig und geheimnisvoll bleiben.

# 10. MATERIALIEN UND ARCHITEKTONISCHE TIEFE

Verbessere gezielt die Materialwirkung bestehender Gebäude.

- Dezente perlmuttartige Fresnel-Effekte auf ausgewählten Flächen.
- Geriffeltes Glas mit sanfter Lichtbrechung.
- Warme keramische Oberflächen.
- Leicht glänzende Poolfliesen.
- Pastellputz mit subtilen Helligkeitsunterschieden.
- Sanfte Glanzkanten auf Metall und Messing.
- Fenster mit scheinbarer Raumtiefe.
- Vereinzelte Fenster, hinter denen sich eine andere Tageszeit zeigt.

Nutze architectureGlass.ts und die vorhandenen Materialien
als Grundlage.

Die Architektur und Farbidentität der bestehenden Gebäude
sollen erhalten bleiben.

Achte besonders auf Material-Sharing und BuildingBatches.
Vermeide individuelle ShaderMaterial-Instanzen pro Fenster
oder pro Gebäude.

# 11. DIE ZWISCHENZEIT

Implementiere eine optionale, seltene sechste Lichtstimmung.

Sie kann beim automatischen Übergang von Dämmerung zu Nacht
für ungefähr 20–30 Sekunden auftreten.

Währenddessen

- Der Himmel wird fliederfarben.
- Der Horizont leuchtet zartrosa.
- Das Wasser wird dunkler und spiegelnder.
- Die Schatten werden länger und weicher.
- Einzelne Fenster erhalten kühles, fast weißblaues Licht.
- Blütenblätter und schwebende Partikel werden langsamer.
- Die Welt scheint für einen Moment den Atem anzuhalten.

Lasse anschließend alles weich in die normale Nacht übergehen.

Die fünf vorhandenen Tageszeiten müssen vollständig erhalten bleiben.

Füge eine Möglichkeit hinzu, die Zwischenzeit manuell
zu testen und zu betrachten.

# 12. CINEMATIC DREAMCORE POST-PROCESSING

Verfeinere das vorhandene Post-Processing gezielt.

Prüfe insbesondere

- filmisches Highlight-Rolloff
- weiche Halation um helle Lichtquellen
- zarte farbige Lichtstreuung
- subtile chromatische Lichtbrechung an hellen Kanten
- harmonisches Split-Toning
- dezente räumliche Tiefenwirkung
- leichte analoge Filmkörnung
- kontrolliertes, hochwertiges Bloom

Unterscheide zwischen leuchtenden Lichtquellen und lediglich
hellen Pastelloberflächen.

Weiße Gebäudedächer dürfen nicht großflächig überstrahlen.

Nutze vorhandene ShaderPass- und Bloom-Strukturen, bevor
weitere Fullscreen-Passes hinzugefügt werden.

Keine permanente Kameraverzerrung oder störende Unschärfe.

# 13. GRAFIKOPTIONEN UND VERGLEICHBARKEIT

Die wesentlichen neuen Effekte sollen im vorhandenen Grafikmenü
einzeln aktivierbar und deaktivierbar sein.

Integriere sie passend zum bestehenden HUD-Design.

Sinnvolle Optionen wären

- Wasserspiegelungen – Aus / Niedrig / Mittel / Hoch
- Wasserlicht
- Wanderlicht
- Indirektes Licht
- Erweiterter Bodennebel
- Atmosphärische Tiefe
- Mystische Schatten
- Materialschimmer
- Zwischenzeit
- Filmisches Leuchten

Speichere die Einstellungen über das bestehende System.

Ermögliche einen unkomplizierten Vorher-Nachher-Vergleich.

Das Grafikmenü soll trotz der zusätzlichen Möglichkeiten
übersichtlich und kompakt bleiben.

# 14. PERFORMANCE – ZIEL 60 FPS

Die Performance besitzt hohe Priorität.

Die aktuelle Szene erreicht auf dem Referenzsystem laut
Screenshot 60 FPS bei ungefähr 313 Draw-Calls.

Ermittle vor Änderungen eine eigene reproduzierbare Baseline.

Technische Leitplanken

- Ziel sind stabile 60 FPS auf dem Referenzsystem.
- Keine Three.js-Objekte in reaktiven Vue-Refs.
- Keine unnötigen Objektallokationen innerhalb der Renderloop.
- Animationen möglichst GPU-basiert über Shader-Uniforms.
- Bestehendes Instancing und Building-Batching erhalten.
- Bestehendes Limit von sechs aktiven PointLights beibehalten.
- Keine zusätzlichen Draw-Calls für rein prozedurale Materialeffekte.
- Zusatzkosten des Reflexionspasses separat messen.
- Keine unnötigen hochauflösenden Render-Targets.
- Keine unnötigen zusätzlichen Fullscreen-Passes.
- Alle neuen Ressourcen korrekt freigeben.
- Deaktivierte Effekte sollen möglichst keine laufenden
  Renderingkosten verursachen.

Falls ein Effekt zu teuer ist, entwickle eine optisch
überzeugende günstigere Variante oder eine Qualitätsstufe.

Nenne offen die tatsächlich gemessenen Leistungswerte.

# 15. VORGEHENSWEISE

Arbeite selbstständig in folgenden Phasen.

Phase 1
Architektur analysieren, Referenzbilder aufnehmen und
Performance messen.

Phase 2
Wasserspiegelungen, Wasserlicht und Kaustiken implementieren.

Phase 3
Wanderlicht, indirektes Licht und atmosphärische Tiefe umsetzen.

Phase 4
Materialien, mystische Schatten, Zwischenzeit und
Post-Processing verfeinern.

Phase 5
Grafikoptionen integrieren und Performance optimieren.

Phase 6
Alle Effekte im Zusammenspiel künstlerisch abstimmen,
im Browser kontrollieren und erkannte Probleme beheben.

Aktualisierte Anweisung des Nutzers für die Übergabe

Arbeite pro Freigabe genau einen Teilschritt aus [WEITER.md](WEITER.md) ab.
Halte danach an, damit ich selbst committen oder pausieren kann.
Erst auf ausdrückliches „Weiter“ fortfahren.

Die aktuelle Auswahl der Effekte steht in [WEITER.md](WEITER.md). Für spätere Phasen und die Verifikation gilt der dort dokumentierte Stand der entfernten und zurückgestellten Effekte.

Kontrolliere nach jeder Phase die tatsächliche Bildwirkung.
Überarbeite Effekte, die im Browser künstlich, überladen,
zu hell oder zu schwach wirken.

# 16. VERIFIKATION

Führe mindestens folgende Prüfungen durch.

- npx tsc --noEmit
- npm run build
- Browserkontrolle auf http://localhost:5173/
- Keine neu verursachten WebGL- oder Shaderfehler.
- Alle fünf Tageszeiten prüfen.
- Zwischenzeit separat prüfen.
- Flusstal, Bergtal und Seeufer prüfen.
- Unterschiedliche Zoomstufen und Kamerawinkel prüfen.
- Kamerabewegungen und Rotation prüfen.
- Gebäude platzieren, verschieben und entfernen.
- Wassergräben neu anlegen.
- Erhöhte Wasserflächen und Wasserfälle kontrollieren.
- Alle neuen Effekte einzeln deaktivieren und aktivieren.
- Performance mit identischen Kameraeinstellungen vergleichen.
- Animationen tatsächlich in Bewegung kontrollieren.

Falls möglich, erstelle Vorher-Nachher-Screenshots mit
identischer Kameraposition, Tageszeit und Auflösung sowie
eine kurze Videoaufnahme der wichtigsten bewegten Effekte.

Berichte abschließend über

- implementierte Effekte
- geänderte Dateien
- gemessene FPS und Framezeiten
- Draw-Calls einschließlich zusätzlicher Renderpasses
- empfohlene Grafikeinstellungen
- bekannte Einschränkungen
- visuelle Vorher-Nachher-Vergleiche

# 17. KÜNSTLERISCHER ANSPRUCH

Nimm dir ausreichend Zeit für die visuelle Feinabstimmung.

Beurteile die Szene aus der Perspektive eines Art Directors.

Jeder Effekt soll einen nachvollziehbaren Beitrag zur
Atmosphäre leisten.

Die Welt soll auch bei längerer Betrachtung angenehm bleiben.

Ich möchte ein Diorama, das man einfach geöffnet lässt,
weil man gerne beobachtet, wie das Licht über die Landschaft
wandert, sich Gebäude im Wasser spiegeln und die Welt langsam
in einen anderen Traum übergeht.

Du darfst eigene kreative Ideen und bessere technische
Lösungen einbringen, solange sie diese Vision unterstützen.

Qualität, Atmosphäre und visuelle Kohärenz haben Vorrang
vor der Anzahl der Effekte.
