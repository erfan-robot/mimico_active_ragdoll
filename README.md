# Scriptfighter — Character Lab 0.2.6

[Roadmap](https://erfan-robot.github.io/mimico_active_ragdoll/roadmap/) · [Live JS/TS architecture](https://erfan-robot.github.io/mimico_active_ragdoll/architecture/architecture.html) · [Codequalität / Quality report](https://erfan-robot.github.io/mimico_active_ragdoll/quality/quality.html) · [Solo Lab](https://erfan-robot.github.io/mimico_active_ragdoll/) · [Fight Lab](https://erfan-robot.github.io/mimico_active_ragdoll/duet.html) · [Replay Lab](https://erfan-robot.github.io/mimico_active_ragdoll/replay.html)

## Shared project plan

The [Plantool plan](.plan/) is versioned alongside the project. Use Deno 2; no separate Node.js installation or global npm CLI is needed.

The roadmap is a read-only snapshot of the committed plan, rebuilt automatically on planning changes.

[Development context seed](docs/DEVELOPMENT-CONTEXT-SEED.md) records the historical plan/code/tool baseline for future comparisons without interrupting normal work.

From the repository root:

```powershell
deno task plan:setup
deno task plan tree
deno task plan next
deno task plan serve
```

Open http://127.0.0.1:4000/ to view the local plan. The stable MIT-licensed Deno/TypeScript Plantool fork is pinned as a Git submodule in `tools/plantool/`. Run `deno task plan:setup` once after cloning or updating the pin; it fetches the exact reviewed revision using Git. After setup the CLI works offline without Node/npm or package downloads. Optional semantic indexing is not installed. The existing `.plan/` JSON records remain authoritative. The CLI works independently of the browser UI. Sync with Git and reload the UI when plan commits are published.

### Project verification commands

The shared Plantool project config (`.plan/config.json`) records the two
reviewed Deno commands. They're shown in `deno task plan context RAG-89`
and in the local UI's ticket context panel.

- **Quick:** `deno task test:changed` sets up the lab, type-checks the actor and
  runs Deno's dependency-based changed-test selection against `origin/main`
  (fetch the latest main first). For broad changes it may select all tests.
- **Full:** `deno task test` runs the entire suite. Always run this, plus the
  static lab and roadmap builds, before merging. A quick check is feedback,
  never a replacement for full CI or evidence of unselected tests.

Review changed commands from Git before execution; Plantool does not execute
them automatically. Asset and dynamically loaded dependencies can escape the
quick test selector. On a fresh checkout, run `deno task plan:setup` to update
the tested Plantool pin, then use the regular planning commands.

[Reusable Actor TypeScript sources](src/actor/) are separate from the Lab.
[Independent host integration guide](docs/ACTOR-HOST.md): `deno task actor:example`
runs a native Havok lifecycle witness; `deno task build:actor` exports only
the reusable Actor modules, strict TS config and host example (no assets or Lab UI).
Use Deno 2.9.10 for the browser emitter and `deno task actor:check`.

Read [WORKFLOW.md](WORKFLOW.md) and [AGENTS.md](AGENTS.md) for the incremental planning and collaboration rules. RAG-3 captures the project scope and remaining requirements; the uploaded 0.2.6 Character Lab is now the preserved source baseline.

---

Eigenständiges Babylon.js-Projekt für den von dir gelieferten Godot-Player `player_actor_3d`.
Es enthält eine bereits gespeicherte 3D-Szene und den Original-Skin (Mimico High Poly), einen
kompakten IK/FK-Controller, ein Replay-Labor und einen zuschaltbaren kosmetischen Havok Active Ragdoll. Kein React, Next, Vite oder zusätzlicher Webserver
als npm-Paket erforderlich.

## Start mit Deno (Windows, macOS, Linux)

Voraussetzung ist **Deno 2** (getestet mit 2.9.10). Node.js und ein separat installiertes npm werden nicht benötigt.
Die vorhandenen Babylon.js-/Havok-Pakete kommen weiterhin aus dem npm-Registry, werden aber durch Deno installiert.

Im Repository-Ordner:

```powershell
git pull
deno task start
```

Der erste Start installiert fehlende, exakt versionierte Pakete und entpackt die mit Git gelieferte Szene automatisch.
Danach im Browser **http://127.0.0.1:5173** öffnen. Das Duo-Lab ist unter **http://127.0.0.1:5173/duet.html** erreichbar. Das separate **Replay Lab** (`/replay.html`) nutzt zwei Instanzen des wiederverwendbaren Actors und spielt drei validierte Beispiele mit gemeinsamen 60-Hz-Physiktakten ab. Es nutzt dieselben optionalen, kalibrierten Boxhandschuhe wie das Fight Lab, ohne dessen Ablauf zu verändern. Die messbaren Arm-/Körper-Kontaktmeldungen und die kontaktfreie Sequenz sind getrennt von vorbereiteten OnHit-Cues; Zielpose und Skin lassen sich unabhängig anzeigen. Lokale JSON-Replays können direkt geladen werden: zwei-Actor-Szenarien oder bestehende Scriptfighter-Posekeys mit expliziter Zuordnung zu A/B. Die Datei bleibt im Browser (maximal 12 MiB, 1800 Physiktakte); ungültige Dateien verändern das laufende Szenario nicht. [Importformat und Grenzen](docs/INTERACTION-REPLAY-DESIGN.md#rag-65--lokaler-replay-import). Im [Profilvergleich](docs/INTERACTION-REPLAY-DESIGN.md#rag-24--profilvergleich) lassen sich dieselben Ticks mit drei visuellen Profilen, optionalem Peer-Kontakt und Handgelenkdiagnostik wiederholen.
Der Server läuft ausschließlich auf 127.0.0.1; nach der Installation ist kein Internet für den Lab-Betrieb nötig. Stoppen mit Strg+C.

Wenn WebGL in einem Browser nicht verfügbar ist, zeigen beide Labs einen
konkreten Hinweis statt eines endlosen Ladebildschirms. Die Bedienelemente
bleiben bei fehlgeschlagenem Start deaktiviert; Lab-Navigation und die
Build-Version sind weiterhin sichtbar. Browser-/Grafikunterstützung
prüfen oder einen WebGL-fähigen Browser verwenden. Ein tatsächlicher
Szenen-Ladefehler wird davon getrennt angezeigt (RAG-73).


Der frühere HTTP-500-Fehler beim Laden von `/assets/character-lab.babylon` konnte bei einem frischen Checkout
auftreten, wenn die unkomprimierte Szene noch fehlte. Der Deno-Server stellt die Datei jetzt vor dem Start wieder her,
prüft beim Entpacken den SHA-256 aus `assets/character-lab.babylon.sha256` und prüft alle ausgelieferten Dateien.
Er startet nicht, wenn eine erforderliche Datei fehlt. Bestehende lokale Szenenedits werden nicht überschrieben.

Weitere Aufgaben:

| Befehl | Zweck |
| --- | --- |
| `deno task setup` | Fehlende Browser-Abhängigkeiten installieren und Szene bereitstellen |
| `deno task test` | Automatisierte Deno-Tests |
| `deno task assets:restore` | Git-Szene entpacken bzw. vorhandene Szene gegen SHA-256 prüfen |
| `deno task assets:pack` | Eine beabsichtigte Änderung an der lokalen Szene als .gz und .sha256 speichern |
| `deno task build:scene` | Historische Szenengenerierung; derzeit absichtlich gesperrt (Abschnitt 5) |
| `deno task benchmark:ragdoll` / `deno task benchmark:endpoints` | Benchmarks |
| `deno task editor:setup` | Native Editor-Abhängigkeiten mit Deno installieren |
| `deno task editor:check` / `deno task editor:smoke` | Native Editor-Skripte prüfen (Desktop-Editor separat) |

Die bisherigen `lab:setup`, `lab:start` und `lab:test` bleiben als Alias erhalten.
Das Original-Asset wurde beim Import verlustfrei als gzip gespeichert; die native Editor-Szene und alle übrigen
Assets bleiben unverändert. `assets/character-lab.babylon` ist lokal generiert und wird nicht in Git eingecheckt.

### Erste Schritte — IK (neue Browser-UI in 0.2.1)

1. Das Lab startet in der **Bind pose** und mit der Ansicht **Zielpose**. Damit
   siehst du die direkte Bewegung ohne kosmetische Physik.
2. Wähle **Linke Hand** oder **Rechte Hand** links, oder ziehe den farbigen
   Steuerpunkt direkt mit gedrückter linker Maustaste in der 3D-Ansicht.
   Die ausgewählte Kette wird beim ersten Ziehen automatisch auf 100 % IK gesetzt
   (bereits gesetzte Teilgewichte bleiben erhalten). Kein zusätzlicher Regler nötig.
3. Per Achsengizmo (X/Y/Z-Pfeile) oder Zahlenfeld kannst du ebenfalls bewegen.
   **IK aktivieren / IK lösen** und der Gewichtsregler sind sofort im oberen
   Inspector. Freie Steuerpunkte folgen der aktuellen Animationspose.
4. Über Ellenbogen/Knie-Punkte änderst du die Beugerichtung; sie gehören zur
   jeweiligen Hand-/Fußkette. Blickrichtung und Becken sind ebenfalls ziehbar.
   **Einzelne Bones (FK)** links aufklappen, um einzelne Gelenke zu drehen.
5. Animation wählen, wenn du eine Clip-Pose bearbeiten willst. Bei Clip-Wechsel
   werden die IK-Ziele gelöst und neu ausgerichtet. Sobald du ziehst,
   pausiert die Timeline, damit du präzise posieren kannst.
6. **Punkte an Pose** setzt die Targets auf die aktuelle Pose. **IK lösen** im
   Animationsabschnitt löst alle IK/FK-Offsets. Die Schaltfläche für den
   ausgewählten Punkt löst nur diese Kette. „Pose zurücksetzen“ startet
   den ausgewählten Clip erneut ohne Offsets.
7. Leere Fläche ziehen: Kamera orbitieren. Mausrad: Zoom. Front/Seite/3D:
   Kameraansichten. IK-Punkte und Skelett sind separat einblendbar.

### Active Ragdoll — Ansichten (neu in 0.2.1)

Oberhalb der 3D-Ansicht steht:
- **Zielpose**: Original-Skin auf dem Animations-/IK-/Replay-Skelett.
- **Ragdoll**: derselbe Skin folgt dem physikalisch beeinflussten Skelett.
- **Vergleich**: Ragdoll-Skin mit beiden Skeletten übereinander;
  gelb = Ziel, mint = tatsächlich dargestelltes Skelett.
- **Collider**: die 13 echten Havok-Kollisionsformen als Drahtgitter,
  der Skin ist ausgeblendet. Die Debug-Meshes selbst sind keine Physikkörper.

Mit Ragdoll/Vergleich/Collider wird Havok bei Bedarf lokal geladen.
**Simulation** oben rechts startet/stoppt die Physik. Du kannst während
laufender Physik jederzeit zur Zielpose wechseln; das ändert nur den Skin-Link
und setzt die simulierten Körper nicht zurück. Auch im pausierten Clip läuft
die Simulation weiter. **Wackeltest** gibt einen kosmetischen Drehimpuls auf Rumpf und Unterarm.

Im rechten Inspector unter Active Ragdoll:
- **Pose-Treue**: höher = das visuelle Skelett folgt der Zielpose energischer.
- **Dämpfung**: wie schnell die Servo-Bewegung auf die gewünschte Winkelgeschwindigkeit reagiert.
- **Visual-Mix**: 0 % = Originalpose, 100 % = physikalische Gelenkrotationen.
- **Physik an Zielpose setzen**: Physik an die aktuelle Pose zurücksetzen.
  Beim expliziten Scrubbing werden die Ragdoll-Körper ebenfalls neu synchronisiert.
- Die Anzeige zeigt laufende CPU-Zeit für Servo, Physikschritt und visuelle
  Synchronisation (in dieser Szene), Körper/Gelenke und mittleren Winkelfehler.

Das Lab besitzt noch keine autoritative Gameplay-Physik; die Zielpose ist
die Referenz für eine spätere Integration und nicht eine zweite simulierte Figur.

### Neutral Body Posture (NBP) — Spielprofil und 0g-Test

Die NASA-Skylab-Daten dienen als weiche Ruhereferenz (keine anatomischen
Bewegungsgrenzen): Ellenbogen-Innenwinkel 122°, Hüfte 128°, Knie 133°,
entsprechend 58°, 52° und 47° Beugung. Schulter 36° nach vorn, 15° seitlich
und Hüfte 8° seitlich sind rig-spezifische Anpassungen. Ellenbogen und Knie
haben kalibrierte asymmetrische Gelenkgrenzen. Hand- und Fußgelenke sind
weiterhin keine eigenen dynamischen Physikkörper.

- **Neutralhaltung**: 0 % = nur Zielpose; 15 % = Spielprofil; 100 % =
  vollständige NBP-Ruhereferenz für den Körper unterhalb des Halses.
- **Visuelle Schwerkraft**: 1 g normal, 0 g ausschließlich kosmetische
  Physikkörper schwerelos. Die globale Havok-Schwerkraft bleibt unverändert.
- **NBP 0g** oben öffnet den Test (Neutralhaltung 100 %, Gravitation 0).
  **Spielprofil** wechselt zu 15 % und 1 g zurück. Die Original-Animation
  und die Replay-Daten werden nicht geändert.
- Native Editor-Einstellungen: `ragdollNeutral` 0..1 und
  `ragdollGravity` 0..1 am Script von IK Controls.

NASA-Quellen:
https://spinoff.nasa.gov/Spinoff2013/t_4.html
https://ntrs.nasa.gov/api/citations/19850021247/downloads/19850021247.pdf

### Kopf-Fix (0.2.3)

Der Hals und der Kopf bleiben **100 % in der ursprünglichen Weltrotation**,
auch bei aktiver Blickrichtungs-IK, NBP, Impulsen und Walk. Die lokalen
Positionen und Skalierungen bleiben erhalten, sodass der Kopf mit dem
simulierten Oberkörper verbunden bleibt. Er wird nicht auf eine feste
Weltposition genagelt. Das sichtbare Originalgesicht folgt demselben
visuellen Gelenkbaum.

Die Kopfmasse ist nicht mehr mit einer dynamischen 6DoF-Verbindung an die
Wirbelsäule gekoppelt. Der Kopfcollider ist ein animierter, separater
Follower (gelbes Drahtgitter); die neun dynamischen Rumpf-/Limb-Körper
(Mint) bleiben unverändert steuerbar. Der Follower folgt dem visuellen
Kopf im festen Physiktakt, während die sichtbare Hals-/Kopfausrichtung
zusätzlich nach jeder Zielpose-Auswertung aktualisiert wird. Der
Wackeltest gibt nur Rumpf und Unterarm einen Impuls.

Messung: 342 gerenderte Browser-Frames mit Blickrichtungs-IK, Impuls,
NBP und Walk: maximale sichtbare Hals-/Kopf-Rotationsabweichung
< 0,001°. Auch der native LH-Editor-Script-Smoke-Test meldete 0,00000°.
Bei stoßartiger Bewegung lag der animierte Kopfcollider höchstens rund
6 cm hinter der sichtbaren Kopfposition im Node-Test. Keine Rückwirkung
auf die Zielpose oder Gameplay-Physik. NBP-Beugung der dynamischen
Gelenke blieb im 0g-Test bei 58,3–58,4° Ellenbogen, 53,2° Hüfte und
47,9° Knie. Das tatsächliche native Desktop-Play auf macOS bleibt
weiterhin auf dem Zielgerät zu prüfen.

Insgesamt gibt es 33 originale Ziel-TransformNodes, 33 VIS_-TransformNodes, 13
PHY_-Proxies (1 animiertes Becken, 1 animierter Kopf-Follower, 11 dynamische Körper) und 11 begrenzte 6DoF-Gelenke.
Ein separater statischer Testboden ist gemeinsam nutzbar. Es gibt keine zweite
Havok-Welt; die kosmetischen Körper werden über explizite Kollisionsmasken getrennt.
Ein begrenzter Quaternion-Winkelservo mit Trägheit, Dämpfung und physikalischen
Drehimpulsen zieht die Proxies zur Zielpose. Die Skin-Kopie übernimmt die physikalischen Rotationen unterhalb des Halses und behält die originalen Gelenklängen. Hals und Kopf sind von der dynamischen Rotation ausgenommen.

| Layer | Membership | Collide with |
| --- | ---: | ---: |
| Gameplay (vorgesehen) | 1 | 2 |
| Gameplay World (vorgesehen) | 2 | 1 |
| Visual Ragdoll | 4 | 8 |
| Visual World | 8 | 4 |

Alle Layer in einer späteren Spielintegration müssen ausdrücklich gesetzt werden
(auch die Filter von Treffern/Raycasts). Die Tabelle ist ein Startschema, kein
vollständiges Gameplay-Kollisionssystem. Visual Ragdolls kollidieren nicht miteinander
oder mit sich selbst. Der Testboden ist noch keine Spiegelung eines komplexen Levels.

### Replay

- In Pose bearbeiten an einen Tick gehen und **Pose-Key setzen** wählen.
- Eine andere Pose und einen anderen Tick einstellen, einen weiteren Key setzen.
- Auf **Replay** wechseln. Zwischen den Keys werden lokale Positionen/Skalen linear und
  Rotationen per Quaternion-Slerp interpoliert.
- **Clip backen** sampelt den kompletten Clip einschließlich aktueller IK/FK-Offsets bei 60 Ticks/s.
  Dieser Vorgang ersetzt die vorhandenen Replay-Keys.
- Mit Replay exportieren/importieren lokale JSON-Dateien speichern und laden.
- Beispiel `examples/walk.replay.json` per Replay importieren laden, dann Start drücken.
- Der Frame-Schritt -1/+1, Scrubbing, Loop und 0.25×–2× funktionieren im Clip- und Replay-Modus.

Die IK-Ziele sind in Metern gespeichert; die lokalen Mixamo-Gelenk-Positionen sind im
originalen Armature-Raum (Armature-Skalierung 0.01). Daher **nicht** einfach die rohen
lokalen Hips-Positionen als Weltposition für die Physics verwenden.

## 2. Nativer Babylon.js Editor (5.x)

Die native Projektstruktur liegt unter `editor/`. Die Szene wurde in der Editor-5-Ordnerstruktur
vorgebaut:

- `editor/project.bjseditor` — importierbares Projekt
- `editor/assets/Character Lab.scene/` — Meshes, TransformNodes, 2 Skelette, Materialien,
  Lichter, Kamera, 17 AnimationGroups, alle Kontrollpunkte
- `editor/assets/materials/` — separate Material-Assets
- `editor/src/characterController.ts` — Editor-Script, bereits am TransformNode **IK Controls** hinterlegt
- `editor/src/rig.ts` — erhaltene TypeScript-Fassung des ursprünglichen Solvers
- `editor/src/active-ragdoll.ts` — erhaltener nativer Legacy-Controller (noch nicht der neue Actor-Einstieg)
- `VIS_*` und `PHY_*` — gespeicherte Gelenkbäume und Physik-Proxies

### Öffnen

Vom Repository-Root aus:

```powershell
deno task editor:setup
```

Der externe Babylon.js Desktop-Editor selbst wird nicht durch Deno ersetzt. Sein Projektformat nennt weiterhin npm als Paketmanager; die Kommandozeilen-Aufgaben dieses Repositories benötigen jedoch weder Node.js noch npm.

Im Desktop-Editor **Import project** auswählen und `editor/project.bjseditor` öffnen.
Das Projekt ist auf das öffentlich dokumentierte Editor-5-Format abgestimmt. Die einzelnen
Objekte befinden sich schon in der Szene; der Controller erstellt keine Model-Meshes.

Im Edit-Modus kannst du Meshes, Bones, Materialien und Ziele im Graph/Inspector bearbeiten.
Der Controller ist als Script an **IK Controls** gebunden. Beim „Play current scene“
soll der Script-Controller laufen; IK-Ziel anklicken und via Translate-Gizmo verschieben.
Im Script-Inspector lassen sich Base clip / Godot state, Speed und IK-Gewichte einstellen.
Standardmäßig wird die Bind-Pose mit vier aktiven Limb-IK-Ketten dargestellt; HeadLook und
Hips sind deaktiviert, bis ihr Gewicht erhöht wird. Für reine Clip-Animation alle IK-Gewichte
auf 0 setzen. Active Ragdoll ist im Editor-Play standardmäßig aktiviert; im Script-Inspector von **IK Controls** lassen sich Active Ragdoll, Pose tracking, Damping und Visual mix ändern. Der Controller verwendet die Havok-V2-Welt des Editors; ohne sie bleiben die Originalanimationen aktiv. Das detaillierte Replay-Panel ist bewusst die separate Browser-App (Abschnitt 1).
`deno task dev` im editor-Ordner startet ebenfalls die Browser-App. Das externe Editor-Menü „Play project as-is“ wird separat auf dem Zielgerät geprüft.

**Wichtig:** Die native Editor-Szene (left-handed) und die Browser-Lab-Szene (right-handed)
sind zwei gespeicherte Ausprägungen desselben Assets. Änderungen im nativen Editor werden
nicht automatisch in die Browser-Szene übertragen. Der native Editor ist nicht in dieser
Testumgebung installiert gewesen; Import, Vorschau und Play müssen auf deiner konkreten
Editor-Version abschließend geprüft werden. Typcheck, Laden der gesplitteten Szene und
Anwendung des Editor-Scripts inklusive Decorators, Start, Havok-Physics-Schritten,
An/Aus und Stop wurden historisch in Babylon NullEngine getestet. Der aktuelle
Stand des Editor-Legacy-Pfads, die offene Actor-Integration und die Desktop-Play-Checkliste
sind in [NATIVE-EDITOR-STATUS.md](docs/NATIVE-EDITOR-STATUS.md) dokumentiert.

## 3. Rig / Architektur

Original: `assets/character.glb` ist bytegenau dein
`mimico_high_poly_animated.glb` aus der gelieferten Godot-ZIP.

- 33 originale Mixamo-Joints, zwei Skin-Meshes (body und face), zwei Skeleton-Instanzen,
  beide an dieselben TransformNodes gekoppelt.
- Kein Neugewichten, keine künstlichen neuen Finger-Bones.
- Vier analytische Two-Bone-IK-Ketten mit Endziel, Pole, Gewicht und maximalem Beugewinkel.
- Über FK bleiben auch einzelne Kopf-, Wirbelsäulen-, Finger- und Fuß-Joints steuerbar.
- Look-at als begrenzte Kopfrotation (maximal 60 Grad) und Becken-Positionssteuerung.
- Unreachable Targets werden auf erreichbare Längen begrenzt; im Lab wird die Distanz angezeigt.
- Vor jedem Auswerten wird die Ausgangspose / Clip-Pose neu aufgebaut. Dadurch
  akkumulieren sich die IK/FK-Rotationen nicht unkontrolliert.
- Keine vollständige anatomische Joint-Collision/Constraints, kein Full-Body-IK-Solver,
  keine automatische Terrain-Fußplatzierung oder vollständige Gameplay-Physics-Simulation.
  Für einen eigenständigen Fuß auf dem Boden Fuß-Target und Becken entsprechend setzen.

### Godot-Zustände

| PlayerActor3D-Zustand | In der GLB verwendeter Clip |
| --- | --- |
| idle | idle_02 |
| walk | Walk |
| run | running |
| jump | jump |
| fall | fall |
| flying | flying |
| taunt | taunt |
| punch | punch |
| stunned | stunned |

Die übrigen acht GLB-Clips sind ebenfalls auswählbar. Der Godot AnimationTree,
FSM-Übergänge (OneShot/BlendTree), Outline-Shader, Talking-Timer, Boxhandschuhe, Rucksack
und Shield sind **noch nicht portiert**. Die fünf originalen Gesichter und die Körperfarbe
sind in der Browser-UI manuell umstellbar.

## 4. Replay-Vertrag für spätere Spielintegration

`src/rig.mjs`: engine-unabhängige Steuerlogik mit injizierter Babylon-Math-API.
`CharacterRig.evaluate(clip, seconds)` stellt die Pose aus Clip-Zeit und Overrides her.
`CharacterRig.capture()` gibt die Pose zurück. `CharacterRig.apply(pose)` stellt sie her.

Beispiel schematisch:
```json
{
  "format": "scriptfighter.pose-replay/v1",
  "tickRate": 60,
  "joints": ["Head", "HeadTop_End", "..."],
  "frames": [
    {"tick": 0, "pose": [[0, 0, 0, 0, 0, 0, 1, 1, 1, 1]]}
  ]
}
```

Die reale Datei enthält pro Frame genau 33 Transform-Arrays in der Reihenfolge von
`joints`. Arrayformat: `[px,py,pz,qx,qy,qz,qw,sx,sy,sz]`. Position und Rotation
sind lokal im parent space; Quaternionen sind normalisiert, Skalierung positiv.
Ticks sind ganzzahlig, strikt aufsteigend. Importvalidierung überprüft Schema, Rig,
Grenzwerte und finite Zahlen. Der Parser akzeptiert maximal 36.001 Keys
und maximal 600 Sekunden je Replay.

Replays enthalten **nur visuelle Skeleton-Pose-Snapshots**, noch keine
Spieler-Weltposition, Bewegungsgeschwindigkeit, Treffer, Eingaben, Face-/Farbänderungen
oder Physik. Für Scriptfighter würde ich als nächsten Schritt die Actor-Root-Transformation,
State-Events und feste Physics-Ticks separat serialisieren und die Pose als visuelle Ebene
interpolieren. Die aufgezeichneten Posen sind unabhängig von der Render-FPS.

## 5. Build und Tests

```bash
deno task test
```

Die historische Aufgabe `deno task build:scene` würde beide gespeicherten Szenen aus
`assets/character.glb` regenerieren und damit auch manuelle Szenenedits überschreiben.
Sie ist seit der Auslagerung der gemeinsamen Actor-Module absichtlich **vor allen
Schreiboperationen gesperrt**: Der alte Generator würde die intakten nativen Skripte
mit nicht auflösbaren Re-Exporten überschreiben. Verwende die existierenden Szenen;
keine Regeneration, bis ein nativer Actor-Adapter und eine getrennte sichere
Regeneration geprüft sind (RAG-29). `deno task setup` stellt weiterhin die gespeicherte
Browser-Szene aus der geprüften .gz-Datei wieder her. Mehr dazu in
[NATIVE-EDITOR-STATUS.md](docs/NATIVE-EDITOR-STATUS.md).

Historischer Prüfstatus aus dem ursprünglichen 0.2.6-Archiv (24.12.2026); aktuelle Deno-Verifikation siehe [LOCAL-VERIFICATION.md](LOCAL-VERIFICATION.md):
- 14 automatisierte Node/Babylon NullEngine-Tests bestanden (inklusive Havok Active-Ragdoll
  mit Original-Mimico, Source-Pose-Isolation, überlappendem Gameplay-Testkörper und
  sauberem Abbau der Physik), einschließlich nativer Szenenstruktur,
  Gelenk-/Skin-Links, Clip-Sampling, Two-Bone-IK (auch mit LH-Root), Reach-Clamping,
  FK/Look-at/Hips und Replay-Im-/Export-Kompatibilität.
- Chromium/WebGL2 praktisch geprüft: Auswahl und Pose-Änderung, Links-Hand-IK,
  Scrubbing, zwei Keyframes, 63 Walk-Samples gebacken, JSON-Export/Import und Play/Pause,
  Gesichtstextur-Wechsel. Neu: echter Havok-WASM-Start, Ragdoll An/Aus, Impuls, Walk
  und Reset im Browser. Keine JS-Laufzeitfehler im Test.
- Native TypeScript-Dateien mit tsc geprüft, keine Typfehler.
- npm audit --omit=dev: 0 gemeldete Schwachstellen im Root und in editor/ zum Prüfzeitpunkt.
  Keine Garantie für zukünftige Updates oder die externe Desktop-Editor-Installation.
- Keine node_modules im ZIP; exakte Versions-Pins und package-lock.json sind enthalten.
  Die Root-App hat 3 direkte Pakete (Babylon, Loader, Havok; + 1 transitive glTF-Typ-Bibliothek).
  Der native Editor-Teil hat 4 direkte Pakete für Core, GUI/Addons und Editor-Tools.
  Der Desktop-Editor kann seine Projektdependencies beim Import prüfen und aktualisieren.

Offizielle Dokumentation für das Öffnen und Skripte:
https://editor.babylonjs.com/documentation/basics/creating-project
https://editor.babylonjs.com/documentation/basics/adding-scripts
https://editor.babylonjs.com/documentation/basics/running-project

### Hotfix 0.1.1: Babylon.js Editor Play
Die acht Inspector-Einstellungen des Character Controllers werden im Script-Metadatenblock
als `values` gespeichert. Der Fehler „No values found for script with key characterController.ts“
wurde anhand der tatsächlichen `_applyScriptsForObject`-Funktion der installierten
Editor-Tools 5.5.3 reproduzierbar behoben: Decorator-Anwendung, Controller-Start und
zwei Update-Durchläufe wurden gemeinsam mit der geladenen nativen Szene in Babylon NullEngine
geprüft. Ein echter Desktop-Play-Durchlauf auf macOS bleibt noch offen.

### CPU-Benchmark Havok (0.2.0)

```bash
deno task benchmark:ragdoll
```

Messbeispiel aus Node NullEngine auf der Entwicklungsumgebung (60 Hz, jeweils
120 Warmlauf- und 300 Messschritte): Zeit für alle Winkelservos, den gemeinsamen
Physikschritt und alle visuellen Gelenk-Synchronisierungen. Keine GPU, keine
zusätzlichen Skin-Meshes, kein sonstiges Gameplay und keine Pose-Evaluation in
der Messung.

| Figuren | Bodies inkl. Testboden | Median ms | P95 ms |
| ---: | ---: | ---: | ---: |
| 1 | 12 | 0.186 | 0.338 |
| 2 | 23 | 0.307 | 0.550 |
| 4 | 45 | 0.501 | 0.889 |
| 8 | 89 | 0.952 | 1.104 |

Das ist kein FPS-Versprechen: Browser, Geräte, Weltkollisionen und zusätzliche
Spiel-Physics können abweichen. Für die spätere Integration: feste Ticks,
lokale physikalische Darstellung unabhängig vom autoritativen Replay, Visual
LOD für entfernte Figuren, explizite Masks und Profiling auf Zielgeräten.
Visuelle Havok-Simulation ist nicht als bitgenaues Replay oder Netzwerk-Sync
vorgesehen. Screenshot-genaue visuelle Replays benötigen zusätzlich gespeicherte
VIS_-Posen. Schulter-, Hüft- und Wirbelsäulenlimits sind bewusst noch grob; unterschiedliche
Animationen, Hände/Füße und Kontaktverhalten müssen im echten Spiel kalibriert werden.

### Browser-UI-Fix 0.2.1

Die direkte Mausbewegung eines inaktiven und bereits ausgewählten IK-Punkts,
das automatische IK-Gewicht, die Zielabweichung, vier Ansichten, die elf
Collider-Debug-Meshes, unveränderte Zielpose und weiterlaufende Havok-Schritte
beim Ansichtswechsel wurden in Chromium/WebGL2 praktisch geprüft. IK-Koordinaten,
Keyframes, Replay-Bake (63 Walk-Samples), Import/Export und Play/Pause wurden
ebenfalls erneut geprüft. Alle neun automatisierten Node-Tests bestanden.
Keine neuen npm-Abhängigkeiten; die native Editor-Szene und ihre Skripte wurden
für dieses Browser-UI-Update nicht geändert.


### Positionspriorität Hände/Füße (0.2.4)

Im Inspector unter **Active Ragdoll** stehen zwei neue Regler:
**Hand-Position 90 %**, **Fuß-Position 97 %**. Einstellbar von 0 bis 100 %.
Bei 0 % entspricht die Positionsregelung der alten Version. Die Werte regeln
sowohl die physikalische Positionsbindung als auch die abschließende visuelle IK.

Vier Endpunktregler wenden begrenzte Havok-Impulse an den Handgelenken und
Knöcheln der vorhandenen Körper an (einschließlich wirksamer Masse und
Hebelarm). Die relative Priorität der Arm-/Bein-Winkelservos wird reduziert.
Ein anschließender Two-Bone-IK-Pass führt die sichtbaren Hände/Füße näher an
die Zielpose und nutzt die simulierte Beugerichtung der Ellenbogen/Knie.
Die Knochenlängen bleiben konstant, unerreichbare Ziele werden begrenzt.
Es entstehen keine weiteren Physikkörper oder Constraints. Das ursprüngliche
Rig, die Layer-Isolation und die feste Kopfausrichtung bleiben unverändert.
Je näher Neutralhaltung an 100 % ist, desto schwächer ist die Positionsbindung;
im NBP-0g-Test ist sie aus.

Der Inspector zeigt die mittlere Abweichung der zwei Hände bzw. zwei Füße in
cm separat für Skin und rohe Havok-Endpunkte. Die Zielpose ist hier das
originale IK-/Replay-Rig; die tatsächliche Spielphysik ist noch nicht integriert.
Die Visual-IK korrigiert nur die Darstellung und kann von den Kollidern
abweichen. Insbesondere bei abrupten Posesprüngen kann die rohe Physik
größere Abweichungen zeigen. Das ist keine garantierte Kontakt-/Trefferposition.

Gemessen mit Original-Mimico, echtem Havok, 60 Hz, 120 Warmlauf- und
600 Messschritten in Walk/running mit Impulsen. Gleiche Testbedingungen,
Regler 0/0 gegenüber 90/97:

| Mittlere Positionsabweichung | Vorher | Neu |
| --- | ---: | ---: |
| Sichtbare Hände | 28,18 cm | 0,57 cm |
| Sichtbare Füße | 32,68 cm | 0,24 cm |
| Havok-Handgelenke | 27,33 cm | 2,79 cm |
| Havok-Knöchel | 32,69 cm | 6,89 cm |

`deno task benchmark:endpoints` wiederholt den Test. Maximalabweichungen
bei Test-Posesprüngen: Skin ca. 7,6 cm Hände / 3,7 cm Füße, rohe Physik
ca. 77 cm / 52 cm. Die neuen Tests prüfen die Verbesserung, unveränderte
Quellpose, Knochenlängen und weiterhin bewegliche Zwischengelenke.
Native Decorator-Einstellungen, Havok LH und Skript-Lebenszyklus geprüft;
der macOS-Desktop-Editor selbst wurde nicht gestartet.

CPU-Beispiel, gleicher NullEngine-Test wie 0.2.0, inkl. Endpunktregler + IK:
1 Figur 0,360 ms Median / 0,508 ms P95; 8 Figuren 2,182 ms / 3,668 ms.
Keine zusätzlichen Bodies. Nicht als FPS-Garantie zu verstehen.


### 0.2.5 — Positions-Spielraum und Interaktion zweier Figuren

Im normalen Character Lab stehen **Hand-Spielraum (2,5 cm)** und
**Fuß-Spielraum (1,5 cm)** unter Active Ragdoll. Die Prioritäten 90 / 97 %
bleiben bestehen. Der Positionsregler und die visuelle IK korrigieren nur die
über die Toleranz hinausgehende Distanz. Die Winkeldämpfung und physikalischen
Verbindungen bleiben aktiv. Die Werte sind ein weicher Toleranzbereich, keine
harte Maximalabweichung. 0 cm stellt das Verhalten von 0.2.4 wieder her.
Native Editor: Hand tolerance (cm) / Foot tolerance (cm) am Character Controller.

Der neue Button **2-Figuren-Lab** im Browser öffnet
http://127.0.0.1:5173/duet.html. Drücke **Abspielen**, oder setze **Annäherung**
manuell auf 100 %. Mit Handhöhe und seitlichem Versatz kannst du die Kontaktpose
ändern. Deaktiviere **Gegenseitige Havok-Kollision** zum direkten Vergleich.
Die vier Ansichten Zielpose, Ragdoll, Vergleich und Collider ändern ausschließlich
die Darstellung. Die Live-Statistik zählt echte Havok-Kollisionsmeldungen pro Tick
und kumuliert; das sind keine einzigartigen Kontaktereignisse. Handabstände werden
für die sichtbaren Gelenke und die rohen Havok-Gelenkpunkte getrennt gemessen.

Die zweite Figur wird aus demselben Original-Mimico aufgebaut; beide haben
eigene TransformNodes, IK-Ziele, Skeletons, Kollisionskörper und Constraints.
Die vorhandene Mesh-Geometrie und Texturen werden geteilt. Die Testpose ist eine
prozedurale, reproduzierbare Annäherung im gemeinsamen Raum; keine synchronisierte
Gameplay-Simulation. Zur Illustration verwendet der Handkontakt die vorhandenen
Unterarm-Capsules (keine separaten Handflächen-/Finger-Collider). Die Hand-Meshes
können sich deshalb berühren oder überschneiden. Der kinematische Root folgt
der Referenz; es gibt keine Fußgleit-/Schrittplanung für die Annäherung.

| Gruppe | Membership | Collide Mask bei Kontakt an |
| --- | ---: | ---: |
| Figur A | 4 | 8 + 16 |
| Figur B | 16 | 8 + 4 |
| Visueller Boden | 8 | 4 + 16 |
| Gameplay | 1 | 2 |

Bei Kontakt aus haben A/B jeweils nur Mask 8, keine Selbstkollision. Ein
gemeinsamer Havok-Boden; 22 Figurenkörper + 1 Boden, 18 Constraints.
Die referenzierten Posen bleiben unverändert. Skalierung auf viele Figuren
benötigt eine allgemeine Filter-/Gruppenstrategie; dies ist ein Zwei-Figuren-Beispiel.

Code: `src/duet-rig.mjs` exportiert `createDuet(B,scene)`, die Methode
`pose(approach,height,offset)` setzt die Referenzpose, `setContact(bool)`
schaltet die Peer-Masks, `setTolerance(handMeters,footMeters)` passt den
Spielraum an. `enable()` registriert feste Physikschritte; `dispose()` entfernt
die zugehörigen Physikobjekte und Beobachter. Die Browser-Demo ist getrennt von
der nativen Single-Character-Szene; der native Editor enthält die neuen
Spielraumregler, nicht das separate Zwei-Figuren-Lab.

Messungen: Walk/running 600 Messschritte bei 60 Hz. Sichtbare mittlere
Abweichung mit Spielraum: 2,68 cm Hände / 1,45 cm Füße. Raw Havok:
3,99 cm / 6,03 cm. Zwei-Figuren-Test: 244 echte Peer-Kontaktmeldungen in
360 Schritten mit Kontakt an, 0 mit Kontakt aus, 244 nach Wieder-Einschalten.
Der überlappende Gameplay-Testkörper und beide Referenzposen blieben unverändert.
13 Node-Tests bestanden. Browser-WebGL-Test der beiden Figuren, Regler, Ansichten
und Kollisionsschalter bestanden. Native TypeScript- und Decorator/Play-Smoke-Prüfung
bestanden, macOS-Desktop-Editor selbst nicht gestartet. Keine neuen Abhängigkeiten.


### 0.2.6 — Eigene Hand-Collider und sichtbare Kontaktanalyse

Jede Hand erhält einen **dynamischen Havok-Capsule-Körper**, kalibriert vom
Mixamo-Handgelenk bis HandIndex4 des vorhandenen Mimico-Modells. Radius
6,5 cm, Masse 0,18 kg je Hand; ein begrenztes 6DoF-Handgelenk verbindet sie
mit dem Unterarm. Die Handrotation kann physikalisch reagieren und bleibt
außerhalb von Kontakten an die Referenzpose gebunden. Die Finger haben keine
einzelnen Collider. Die Capsule ist eine bewusste geometrische Näherung.
Alle bisherigen Gelenke, die Layer-Isolation und die Kopfbindung bleiben erhalten.

Im Browser: **2-Figuren-Lab** → Bewegungsbeispiel auswählen:
- **Hand an Hand:** beide Hände treffen aufeinander.
- **Seitlicher Handkontakt:** eine Hand bewegt sich seitlich an die andere.
- **Hand an Oberkörper:** eine Hand berührt den kosmetischen Rumpf-Collider.

Mit **Abspielen** (0,25× / 0,5× / 1×) oder Annäherung manuell bis 100 % bewegen.
Physik läuft bei pausiertem Abspielen weiter. **Physik anhalten** friert Havok ein;
**+1 Tick** führt genau einen 60-Hz-Schritt aus. Die Schaltfläche **Hände** zoomt
in den Kontaktbereich. Die Annäherungsbewegung ist ein prozeduraler Test
mit kinematisch geführten Roots, noch keine Gang-/Schrittplanung.

Die vier Ansichten:
1. **Zielpose:** originales IK-/Animations-Rig (die autoritative Spiel-Physik
   ist hier noch nicht eingebunden).
2. **Ragdoll:** sichtbarer Skin nach Havok und Positions-IK.
3. **Vergleich:** beide Skelette, tatsächliche Collider, Positionsmarkierungen
   und Fehlerlinien am aktiven Handgelenk. Gelb = Soll, hellblau = rohes
   Havok-Handgelenk, mint = Skin/IK.
4. **Havok-Collider:** tatsächliche Körperformen ohne Skin und ohne sichtbare
   Nachkorrektur. Die Hand-Capsules sind besonders hervorgehoben.

Rote Punkte markieren echte Havok-Ereignispunkte und Linien ihre
Kontaktnormalen (Länge proportional skaliert). Die Markierungen bleiben
18 Physikticks sichtbar, um kurze Kontakte zu analysieren. Die Anzeige nennt
das Collider-Paar, aktuelle/gespeicherte Peak-Impulse, Handabstände sowie
Havok- und sichtbare Abweichung zur Zielpose je Figur. Kontaktmeldungen
sind nicht eindeutige Kontaktanfänge, sondern enthalten Meldungen pro Tick.

**Kontakt-Nachgiebigkeit** (im Duo standardmäßig 85 %, 0–100 %): nur echte
Peer-Kontakte reduzieren kurz die Positions-/Rotationsbindung des getroffenen
Arms. Die sichtbare IK bezieht die gemessene reale Handkörperposition ein
und kehrt nach dem Kontakt mit kurzer Abklingzeit zur normalen Bindung zurück.
Dies ist eine rein kosmetische Darstellung. Die unveränderten Referenzposen
bestimmen weiterhin die Gameplay-Zielzustände. Beim Einzelfigur-Lab bleibt
die ursprüngliche Positionspriorität standardmäßig unverändert. Bone-Lengths
bleiben konstant, Handpositionen können bei Kollision über den Grundspielraum
hinaus abweichen; keine garantierte Kontaktauflösung des Skin-Meshes.

Test: 360 Schritte je Durchlauf mit identischer Annäherung. Hand an Hand:
535 echte Peer-Meldungen an, 0 aus, 535 nach erneutem Aktivieren. Die mittlere
Walk/Run-Skin-Abweichung ohne Peer-Kontakt beträgt 2,75 cm Hände / 1,45 cm
Füße bei 60 Hz. Im stationären Handkontakt-Test stieg der sichtbare
Handgelenkabstand von ca. 1,85 cm (Kollision aus) auf 13,27 cm (an).
Seitlicher Kontakt: Hand/Hand. Oberkörper: Hand/Spine2 und Hand/Hips.
Der Spielphysik-Testkörper wird nicht beeinflusst. 14 Node-Tests, Browser-
WebGL-Test der drei Presets, vier Ansichten, Marker, Freeze/Einzelschritt,
und native TypeScript-/Havok-LH-Play-Smoke-Prüfung bestanden. Der macOS-Editor
selbst wurde nicht gestartet. Das Duo bleibt ein Browser-Lab.

Jetzt 13 Figurenkörper und 11 Constraints pro Figur, 27 Bodies inkl. gemeinsamem
Testboden für zwei. NullEngine-CPU-Benchmark ohne Peer-Kontakt und ohne Rendering:
1 Figur 0,708 ms Median (P95 0,873 ms); 2 Figuren 1,171 ms (P95 1,447 ms);
8 Figuren 2,825 ms (P95 5,835 ms). Kein FPS-Versprechen. Keine neue npm-Abhängigkeit.

Der kleine Browser-Patch für 0.2.5 muss das große .babylon-Asset nicht
ersetzen: `hand-proxy-data.mjs` wird aus den gespeicherten RH-Szenendaten
generiert; `hand-proxies.mjs` fügt nur fehlende Hand-Proxies hinzu. Die
vollständige native Editor-Szene enthält sie bereits als gespeicherte Nodes.

### RAG-35 — Ausdrucksstärkere Oberkörper-Reaktion (Duo-Lab)

Im **2-Figuren-Lab** das Beispiel **Hand an Oberkörper** auswählen und abspielen.
Der neue Regler **Oberkörper-Reaktion** erlaubt den Vergleich der bisherigen
Havok-Reaktion (0 %) mit dem stärkeren optischen Zurückfedern (85 % standardmäßig,
bis 100 %). Die vorhandene Kontakt-Nachgiebigkeit der Hände bleibt separat.
Die Live-Messung zeigt je Figur den sichtbaren Oberkörper-Winkel zur Zielpose
und die momentane Stärke des zusätzlichen Effekts.

Nur tatsächliche kosmetische Peer-Kontakte an Spine2/Hips treiben den zeitlich
abklingenden Zusatzwinkel am bestehenden Havok-Servo. Er ist auf 25° am
Servo-Ziel begrenzt; das ist keine harte Begrenzung des tatsächlichen
physikalischen Winkels. Die bisherigen Kollisionsformen und Constraints bleiben
unverändert. Kein Schreibzugriff auf Zielpose, Root-Position, Spielphysik oder
Kopf-Weltrotation. Der Effekt ist zunächst bewusst auf das Duo-Lab beschränkt,
bis der wiederverwendbare Actor die geprüfte Funktion übernimmt.

### RAG-36 — Sparring als wiederholbare Actor-Animation

Im **2-Figuren-Lab** unter Bewegungsbeispiel **Sparring · Wechselnde Animation**
auswählen und **Abspielen** drücken. Eine 7,2-s-Schleife animiert abwechselnd
beide Roboter und beide Hände; am Ende folgt eine Ruhephase. Die prozeduralen
IK-Zielbewegungen gehören ausschließlich zum Demo-Host. Die bestehende
Havok-Ragdoll-Reaktion entsteht aus realen kosmetischen Kontakten; es gibt
kein Kampfsystem, keine Trefferwertung und keine Spielphysik-Auswirkungen.

- **Oberkörper-Reaktion 0 / 100 %** vergleichen; Kontakt-Nachgiebigkeit der Hände separat einstellen.
- **Gegenseitige Havok-Kollision** an/aus: gleiche Zielanimation, aber ohne/mit Kontaktreaktion.
- **Ablauf** zeigt die Zeitposition und aktuelle animierte Figur/Hand. Mit
  0,25× oder 0,5× verlangsamen, pausieren oder **Physik anhalten → +1 Tick**
  für einen festen Animations-/Physikschritt (1/60 s) nutzen.
- In der Ansicht **Vergleich** Zielpose und kosmetische Reaktion untersuchen.

Die Sequenz ist ein wiederholbarer Bewegungstest, keine autonome
Kampfsteuerung. Die statischen drei Kontaktbeispiele bleiben erhalten.

### RAG-51 — Sparring mit gelieferten Originalanimationen

Im **2-Figuren-Lab** unter Bewegungsbeispiel **Sparring · Gelieferte FBX-Animationen**
auswählen und **Abspielen** drücken. Die beiden Figuren spielen die auf Mimico
übertragenen Originalclips Punching und Receive Uppercut To The Face in
wechselnden Rollen ab. Die Demo-Roots werden nur durch das Testskript
positioniert; importierte Root-Translation bleibt deaktiviert. Die visuelle
Havok-Simulation reagiert unabhängig auf echte kosmetische Berührungen.
Der zusätzliche Oberkörper-Reaktionsregler bleibt steuerbar. Die
Originalanimations-Ansicht und Vergleichsansicht helfen, die Zielbewegung
und die physikalische Reaktion zu unterscheiden.

Diese Vorschau verwendet 75 % Visual-Physics-Mix, damit die Originalbewegung
gut erkennbar bleibt. Sie ist eine wiederholbare, inszenierte Actor-Sequenz,
keine Spiel- oder Trefferlogik. Zeitlupe, Pausieren und Einzelschritt sind
auch hier verfügbar. Die vorherigen prozeduralen Beispiele bleiben bestehen.

### RAG-38 — PlayerBody · Trennungstest

Unter Bewegungsbeispiel **PlayerBody · Trennungstest** animiert der Testhost
zwei getrennte native PlayerBodies mit je einem eigenen Capsule-Collider
auf dem Gameplay-Layer. Die Ragdoll-Actor-Roots folgen ausschließlich
diesen Host-Transforms. Die kosmetischen Havok-Körper bleiben auf ihren
visuellen Layern; die PlayerBody-Kollision wird nicht aus dem Ragdoll abgeleitet.
Das ist ein kinematischer Mock-Host mit beispielhafter Capsule, kein
Gameplay-Controller und keine Festlegung der späteren Spielform.

Die Live-Messung zeigt je PlayerBody seine Position, den Abstand
PlayerBody → Actor-Root und die sichtbare Oberkörperabweichung.
Die Host-Bewegung kann abgespielt, gescrubbt oder schrittweise getestet
werden. Contact an/aus beeinflusst die visuelle Bewegung, nicht die
PlayerBody-Position. Bei Wechsel des Modus werden die zwei Mock-Bodies
wieder entfernt. Separate native Collider-Debug-Ansichten folgen mit RAG-52.

### RAG-52 — PlayerBody- und Ragdoll-Collider getrennt anzeigen

Im **PlayerBody · Trennungstest** und im **Sparring · Gelieferte FBX-Animationen**
sind jetzt zwei eigenständige native Mock-PlayerBodies mit Gameplay-Capsules
vorhanden. Sie steuern die Actor-Roots; die kosmetischen Ragdoll-Capsules
und der Kopf-Proxy haben separate Kollisionsmasken. Die ursprüngliche
Autorität wird niemals aus den visuellen Körpern abgeleitet.

Im Inspector unter **Collider-Debug** lassen sich zwei Mesh-Overlays
unabhängig ein-/ausblenden:

- **PlayerBody-Collider (grün)**: tatsächliche kinematische Host-Capsule.
- **Ragdoll-Collider (blau/orange)**: echte kosmetische Havok-Proxy-Geometrien.

Beide, nur eines oder keines anzeigen; auch die Zielpose, Ragdoll-, Vergleichs-
und Collider-Ansichten bleiben verfügbar. Diese Debug-Meshes haben selbst
keine PhysicsBody-Instanz und verändern keine Kollisionsmasken. Die Schaltfläche
für gegenseitige Havok-Kollision betrifft weiterhin nur die kosmetischen
Figuren, nicht das Gameplay. Der Host definiert spätere echte Spielform und
Kollisionslogik; die Mock-Capsule ist ein nachweisbarer Test der Trennung,
kein vollständiger Bewegungscontroller.

### RAG-43 — OnHit · Actor-Test

`git pull`, dann `deno task start` und im Browser
`http://127.0.0.1:5173/duet.html` öffnen. Im Bewegungsbeispiel
**OnHit · Actor-Test** wählen.

1. Figur A oder B, Körperregion, visuelle Richtung und Intensität auswählen.
2. **Visuelles OnHit auslösen** anklicken. Die Figur durchläuft zunächst die
   kurze Receive-basierte Reaktion und kehrt automatisch zur aktuellen
   Host-Zielpose zurück (0,72 s Simulationszeit).
3. Reaktionsanimation, kosmetischen Impuls und temporären Spielraum
   einzeln ein-/ausschalten und vergleichen. Während der kurzen Reaktion
   werden neue Cues zusammengefasst, nicht als weitere Impulse gestapelt.
4. Über 0,25× / 0,5× die Simulation verlangsamen, oder **Physik anhalten**
   und mit **+1 Tick** schrittweise untersuchen. Die Demo-Host-Bewegung
   kann während einer Reaktion optional gehalten werden.
5. Grüne PlayerBody- und blau/orange Ragdoll-Collider separat anzeigen.
   Optional sind die visuellen Collider nur während einer aktiven
   OnHit-Reaktion sichtbar. Das ändert keine Kollisionsmasken.

Der Host-PlayerBody bleibt die einzige autoritative Position. Das OnHit
ist ein äußerer Test-Cue, keine Treffererkennung, Schadensberechnung,
Spielsteuerung oder Input-Sperre. Die anderen Sparring-Beispiele bleiben
erhalten. Die visuelle Freigabe am echten Browser folgt separat in RAG-45.

### RAG-54 — Live Actor-Status

Oberhalb der 3D-Ansicht im 2-Figuren-Lab ist jetzt ein einklappbarer
**Live Actor-Status** für A und B verfügbar. Er zeigt die tatsächlich
aktive Zielpose, Tracking / wartenden Cue / Reaktion / Rückkehr,
aktive Cue-ID, Körperregion und Fortschritt, angewandte Animation/
Impuls/Spielraum sowie zusammengefasste Wiederholungen. Die Schalter
im OnHit-Formular konfigurieren den nächsten Cue; der Status zeigt
hingegen die laufende Reaktion.

Zusätzlich sind die aktuelle native PlayerBody-Position und der Abstand
zum Actor-Root, die tatsächlichen sichtbaren Collider-Anzahlen und der
Simulations-Tick mit Pause/Zeitlupe sichtbar. Die Anzeige liest nur
Diagnosedaten; sie beeinflusst keine Physik oder Gameplay-Entscheidungen.
Außerhalb der Host-Modi steht ausdrücklich „kein PlayerBody“.

Den Entwicklungsstand der Roadmap/Tickets kannst du unabhängig davon
nach `git pull` mit `deno task plan serve` im Plantool auf
`http://127.0.0.1:4000` sehen.

### RAG-61 — Einzelclips für A und B

Im Fight Lab wähle **01 · Fight-Replay**, öffne unter der Zeitleiste
**Animationen je Figur** und drücke **Einzelclips testen**. Für A (Blau)
und B (Orange) gibt es je eine unabhängige Auswahl aller elf tatsächlich
gelieferten und konvertierten Bewegungen mit Original-FBX-Dateiname und
Länge. Punching (2).fbx ist als identische Motion von Punching (1).fbx
gekennzeichnet und nicht als zusätzliche Animation dupliziert.

Die gemeinsame Zeitleiste läuft mit 60 Ticks/s bis zum Ende des längeren
Clips; der kürzere hält seine letzte Pose. Abspielen, Pause, Scrubbing,
Zurücksetzen und erneutes Abspielen nutzen dieselbe Host-Uhr. Beim
Clip-Wechsel bleibt der andere Actor unverändert. Die PlayerBodies stehen
an getrennten host-gesteuerten Positionen; die Clips liefern ausschließlich
Rotationen, keine importierte Root-Motion oder Skalierung. In **Technik &
Einstellungen → Ansicht & Kamera** kann zwischen Zielpose und Ragdoll
gewechselt werden. Der normale Fight-Replay und die drei anderen
Haupttests bleiben unverändert. Mit **Zurück zum Fight-Replay** kehrst du
zur vorbereiteten Choreografie zurück.

Falls der vollständige Katalog nicht geladen werden kann, ist nur das
tatsächlich vorhandene Originalpaar (Punching / Receive) auswählbar.
Ohne Clips bleiben die Bewegungs- und manuellen Reaktionstests verfügbar.

### RAG-106 — Runde Handschuhe und kompakter Kopf

In **Solo Lab** und **Fight Lab** bleiben die runden Handschuhe (Radius
0,19 m) an beiden Hand-Slots über alle Clips, Clip-Wechsel, Replay und
Ziel-/Ragdoll-Ansicht befestigt. Die runden Mesh-Platzhalter sind Kinder
von echten Babylon-TransformNodes an den ausgewählten Hand-Joints;
das spätere Modell muss nur an diesen Austauschpunkt. Im Fight Lab
bleibt die Ausrüstungseinstellung unabhängig vom Modus erhalten.

Der sichtbare Kopf einschließlich Gesicht ist um 20 % verkleinert.
Die Kopfposition und Quellanimation bleiben unverändert. Eine gemessene
Kugel mit Radius 0,512 m und passender lokaler Mittelpunktposition wird
für den kosmetischen Kopfcollider, die dynamischen Kopfkugeln und die
Host-Trefferabfrage benutzt. Der Hit-Query-Collider bleibt rein
lesend. [Geometrie und Verifikation](docs/COMPACT-APPEARANCE.md).

### RAG-105 — Boxhandschuhe und echte Handschuhkontakte

Im Fight-Replay und in **Treffererkennung** sind beide Hände pro Figur
mit prozeduralen Boxhandschuhen ausgerüstet. Unter **Technik & Einstellungen →
Weitere technische Tests → Boxhandschuhe · Faust an Faust** werden beide
Fäuste gleichzeitig ausgestreckt. **Ragdoll-Abstimmung → Boxhandschuhe**
schaltet sie zum Vergleich aus. **Collider anzeigen → Ragdoll** zeigt die
tatsächlich angepassten Hand-Collider. Handschuh-/Körper- und
Handschuh-/Handschuh-Kontakte werden separat protokolliert.

Die Handschuhe nutzen die vorhandenen dynamischen Handkörper am Unterarm,
keine losen zusätzlichen RigidBodies. Die Actor-Slots stellen lokale,
Quellpose-, sichtbare und physische Kontaktpunkte zur Verfügung. Der Host
entscheidet weiter über Trefferfenster, Treffer/Block und Spielregeln;
der native kosmetische Kontakt löst selbst keinen Gameplay-Treffer aus.
Der Lab-Host fragt bei ausgerüsteter Hand ausdrücklich die Quellpose des
Handschuhs ab. [Details und Grenzen](docs/BOXING-GLOVES.md).

### RAG-104 — Dynamische Kopf-Kollision

Im Fight-Replay berühren sich zwei echte dynamische Havok-Kugeln (Radius
0,64 m) und die gemessene Reaktion steuert die begrenzte sichtbare Kopf- und
Oberkörperneigung. PlayerBody, Gameplay-Trefferabfrage und die ursprünglichen
Rig-Collider bleiben unverändert. Unter **Technik & Einstellungen →
Ragdoll-Abstimmung** lässt sich der physische Kopfkontakt abschalten oder
mit dem bisherigen virtuellen Ausweichen vergleichen. **Collider anzeigen →
Ragdoll** zeigt auch die Kopf-Kugeln. Details und Messwerte: [Head Clearance](HEAD-CLEARANCE.md#rag-104--actual-dynamic-head-to-head-contact-fight-lab).

### RAG-109 — Sichtbare Kopfangleichung (optional)

In **Ragdoll-Abstimmung** kann die sichtbare Kopfrotation zusätzlich sanft an
die vorhandene physische Kopfkugel angenähert werden. Der Vergleich bleibt
standardmäßig aus; PlayerBody, Handschuhgröße und Trefferboxen sind unverändert.
[Evaluation der kleineren PlayerBody-Kopfkugel und der visuellen Alternative](docs/HEAD-PRESENTATION-EVALUATION.md).


### RAG-102 — Adaptive Kampf-Kamera

Im Fight-Replay ist die automatische **Kampf-Kamera** standardmäßig aktiv.
Sie folgt dem Mittelpunkt der Figuren und passt den Abstand an die Breite
und die Figurenpositionen an. Über die gleichnamige Schaltfläche oder
Front/3D/Hände unter **Technik & Einstellungen** ist die freie Kamera
weiter verfügbar. Die Kamera verändert weder die Actor-Physik noch die
Trefferabfrage. [Kameradesign und Prüfnachweis](docs/FIGHT-CAMERA.md).

### RAG-55 — Statischer Webexport (ohne Backend)

```bash
deno task build:web
```

Der lokale, ignorierte Ordner `dist/web/` enthält ausschließlich die
benötigten Dateien beider Lab-Ansichten, inklusive Babylon.js, Havok-WASM,
der exakt wiederhergestellten Szene, Texturen und der vorhandenen
Animationsvorschau. Es gibt keine Node.js-Runtime und keine Server-API;
der Browser führt die Simulation aus. Die relativen Pfade funktionieren
auch unter einem Repository-Unterpfad wie `/mimico_active_ragdoll/`.
`index.html`, `duet.html` und `replay.html` sind die Einstiegspunkte. Wiederholen
des Builds ersetzt nur einen zuvor von diesem Tool erzeugten Ordner.

**Build-Stand (RAG-71):** Beide exportierten Lab-Seiten zeigen im Footer
das tatsächliche Build-Datum und die kurze Git-Revision. CI übernimmt
ausschließlich `GITHUB_SHA`; lokal kann man den passenden Commit explizit
angeben: `deno task build:web --revision <git-sha>`. Ohne Revision steht
„Git unbekannt“ und der normale Deno-Entwicklungsserver zeigt „Lokale
Entwicklung · kein statischer Build“. Der UTC-Zeitstempel ist direkt in
der exportierten HTML-Datei enthalten und wird, wenn JavaScript verfügbar
ist, in die lokale Browser-Zeitzone umgerechnet. Das ist die **Buildzeit**,
nicht die genaue Uhrzeit der Pages-Veröffentlichung. Ein URL-Parameter
allein identifiziert keinen Build; maßgeblich ist der sichtbare Footer.


Der Export allein veröffentlicht nichts. Ein statischer Host muss den
Ordner ausliefern, insbesondere WASM mit `application/wasm`; GitHub Pages
kann einen solchen Ordner per Actions-Artefakt ausliefern, wenn das Repo
und der Tarif dies unterstützen. Eine öffentliche Seite macht die
enthaltenen Modelle/Animationen sowie Browser-Code abrufbar, auch wenn
das Quellrepository privat bleibt. Erst nach Freigabe veröffentlichen.

### RAG-56 — GitHub Pages (manuell veröffentlichen)

Die öffentliche Demo wurde vom Owner freigegeben, das Quellrepository
soll jedoch privat bleiben. Der Workflow **Publish public Ragdoll demo**
verwendet ausschließlich den statischen Runtime-Export `dist/web` und
läuft nicht automatisch bei jedem Push, um unnötige CI-Durchläufe zu vermeiden.

Falls der Organisationstarif Pages aus einem privaten Repository erlaubt:

1. In GitHub im Repository **Settings → Pages**, Build and deployment –
   Source **GitHub Actions** wählen. Das Repository selbst nicht öffentlich
   schalten und keinen kostenpflichtigen Tarif ohne separate Entscheidung buchen.
2. Unter **Actions → Publish public Ragdoll demo → Run workflow** den Branch
   `main` wählen und das Kontrollkästchen `publish` explizit aktivieren.
3. Den Build- und Deployment-Status prüfen; erst die tatsächlich bestätigte
   Pages-URL weitergeben. Bei öffentlicher Pages ist zu erwarten, dass die
   Demo unter `https://erfan-robot.github.io/mimico_active_ragdoll/duet.html`
   erreichbar wird; die URL erst nach erfolgreichem Deployment verifizieren.

Die Demo ist öffentlich, inklusive der geladenen Browser-Dateien,
Modelle und Animationen. Das Repository selbst, Quellarchive, Plantool
und Editordaten bleiben privat. Falls Pages nur durch Öffentlichstellen
des Repos oder Upgrade angeboten wird, nicht umstellen: stattdessen
ein separates öffentliches Demo-only-Repository erwägen.

### RAG-57 — Öffentliche Demo verfügbar

[Active Ragdoll Online-Lab](https://erfan-robot.github.io/mimico_active_ragdoll/duet.html)

Der Owner hat das Repository am 25.12.2026 selbst öffentlich gestellt,
Pages aktiviert und den manuellen Workflow ausgelöst. Das Quellrepository
ist damit inzwischen ebenfalls öffentlich; der Workflow veröffentlicht
weiterhin nur `dist/web` (einschließlich der öffentlichen Roadmap unter `roadmap/`). Der erste
[Deployment-Lauf](https://github.com/erfan-robot/mimico_active_ragdoll/actions/runs/51700851368)
war erfolgreich. Die Demo-HTML-Datei, Hauptmodule, Animationsvorschau,
Havok-WASM und Originalszene antworteten mit HTTP 200. Die echte visuelle
Freigabe auf einem Zielgerät bleibt RAG-45. Keine eigene Domain nötig.

### RAG-58 — Kosmetischer Kopfabstand

Im **Sparring · Gelieferte FBX-Animationen** ist jetzt die optionale
Kopf-Abstandsreaktion im Lab standardmäßig eingeschaltet. Unter
**Kosmetischer Kopfabstand** kann man sie ein-/ausschalten oder mit
dem Stärke-Regler verringern. In anderen Bewegungsbeispielen kann man
sie bewusst aktivieren. Der Actor besitzt weiterhin standardmäßig
die unveränderte gepinnte Kopfhaltung, wenn der Modus aus ist.

Die Figuren weichen rein visuell mit Oberkörper und begrenzter
Kopfneigung aus. Der Kopf bleibt fest mit dem Hals verbunden und
kinematisch; keine zusätzlichen Körper/Gelenke und kein Impuls auf
den Kopf. Der PlayerBody samt Gameplay-Collider bleibt autoritativ.
Der Live-Wert zeigt geschätzte Überlappung (virtuelle Kopfhülle) und
Überlappung der tatsächlich vorhandenen nativen Kopfkugeln.
Bei sehr engen PlayerBody-Positionen kann eine Restüberlappung bleiben;
die Anzeige ist keine exakte Mesh-Kollision.

Die öffentliche [Demo](https://erfan-robot.github.io/mimico_active_ragdoll/duet.html)
enthält diese Version; künftig wird sie bei Runtime-Änderungen automatisch aktualisiert (RAG-59).

### RAG-59 — Automatische Pages-Updates

Der Owner hat die automatische Veröffentlichung freigegeben.
Bei jedem Push auf `main`, der Laufzeitdateien der Demo, Assets,
Deno-Abhängigkeiten oder den Web-Build/Workflow ändert, laufen zunächst
die Deno-Tests und danach der statische Build samt Pages-Deployment.
Schlägt ein Test oder Build fehl, bleibt die bisherige veröffentlichte
Version aktiv. Änderungen an `.plan/` und am Plantool-Pin lösen ebenfalls
automatisch einen Build mit Roadmap-Export aus. Reine Dokumentations-Commits starten keinen neuen CI-Lauf. Der manuelle `publish`-Workflow bleibt verfügbar.
Die Live-URL ändert sich nicht; es wird weiterhin ausschließlich
`dist/web` als Pages-Artefakt hochgeladen.

### RAG-60 — Aufgeräumter Duet-Lab-Inspector

Die 3D-Ansicht und die Testmodus-Auswahl stehen im Mittelpunkt.
Original-FBX-Sparring ist als direkte Schaltfläche sichtbar und startet
bei verfügbarer Bibliothek als Standard-Beispiel (bei bevorzugter
reduzierter Bewegung erst manuell abspielen). Aktuell sind die zwei
tatsächlich geladenen Originalclips **Punching** und **Receive Uppercut**
mit Dauer aufgeführt; die übrigen gelieferten Dateien sind RAG-49/50/61.
Der Selector enthält weiterhin alle bisherigen Kontakt- und Host-Tests.

Timeline und Transport liegen direkt an der Vorschau. OnHit,
Kopfabstand, Kontaktparameter, Collider und Messwerte sind als
einklappbare Inspector-Gruppen organisiert; der kompakte Actor-Status
ist weiterhin mit aufklappbaren Details vorhanden. Auf schmalen Geräten
werden Navigation, Vorschau und Inspector gestapelt. Keine Änderung an
Host-Autorität, Collider-Layern oder physikalischen Reaktionsalgorithmen.

Fertige lokale Replay-Dateien: RAG-63/64/65 planen ein versioniertes,
validiertes Zwei-Actor-Szenarioformat mit Import und Wiedergabe. Die
Netzwerk-Reconciliation des Multiplayer-Lira-Projekts ist hierfür nicht
erforderlich; siehe docs/INTERACTION-REPLAY-DESIGN.md.

### RAG-67 / RAG-69 / RAG-70 — Interaktions-Replay

**Interaktions-Replay · Rollenwechsel** ist der neue Standardmodus des
Duet-Labs, sofern die Original-FBX-Clips geladen wurden. Es läuft eine
12-Sekunden-Visualisierung mit zwei bewegten/gedrehten Mock-PlayerBodies,
wechselnden Original-Punching/Receive-Zielposen, weich ein-/ausgeblendeten
Bewegungen und vier explizit vorbereiteten kosmetischen OnHit-Cues.
Die Rollen wechseln, Figuren gewinnen/verlieren Abstand und die
Kopf-Abstandsreaktion ist zuschaltbar. Kein automatischer Kampf, keine
Treffererkennung, Schadensberechnung, AI oder Netzwerklogik.

Die Timeline zeigt Phasen und vorbereitete Cue-Zeitpunkte. Play/Pause,
Zeitlupe, Physik-Anhalten, Einzelschritt und Reset sind wie zuvor verfügbar.
Jeder vollständige Durchlauf setzt den visuellen Zustand und die
Cue-Historie zurück. Manuelles Scrubben zeigt die Quellpose am ausgewählten
Zeitpunkt (keine Wiederherstellung vergangener dynamischer Havok-Zustände);
beim Abspielen werden nur die tatsächlich erreichten Marker ausgelöst.
RAG-63/64/65 erweitern später das lokale Import-/Replay-Format.

Die vorherigen Original-FBX-, prozeduralen, OnHit- und PlayerBody-Modi
bleiben separat auswählbar. RAG-49/50 ergänzen die restlichen gelieferten
Clips und RAG-68 erweitert die Choreografie. Die visuelle Qualität soll
der Owner am Web-Lab beurteilen.

### RAG-68 — vollständiger Katalog in der Interaktionsszene

Öffne [Fight Lab](https://erfan-robot.github.io/mimico_active_ragdoll/duet.html)
oder lokal `deno task start` und wähle **Interaktions-Replay · 26 s**.
Der Standardlauf verwendet alle elf unterschiedlichen Originalbewegungen
aus zwölf gelieferten Dateien. A/B haben unabhängige Zielanimationen,
weiche Übergänge, sich ändernde Host-Roots und neun explizit vorbereitete
kosmetische Cue-Marker. Die Timeline nennt die gerade gewählte
Originalanimation pro Figur; weitere Details sind eingeklappt.
Play/Pause, Zeitlupe und Zurücksetzen bleiben direkt zugänglich; im
Debug-Bereich sind Physikpause und Einzel-Tick verfügbar. Bei fehlendem
oder ungültigem erweiterten Katalog bleibt das 12-Sekunden-Originalpaar
als Fallback verfügbar. Die separaten bisherigen Testmodi bleiben erhalten.

Die Szene ist eine wiederholbare visuelle Animation, kein automatisches
Spiel. Der Host besitzt Position/Rotation; alle Cues sind lokal
vorbereitet. Es wird weder FBX-Root-Motion importiert noch ein Treffer aus
einer Kollision berechnet. Das native Havok-Modell, die Layer und
Kopf-Abstandsoption bleiben unverändert.

Zwei automatisierte native 26-s-Durchläufe: jeweils 72 kosmetische
Kontaktmeldungen und exakt neun Cue-Marker; maximaler Host-Root-Fehler
unter 0,000001 m, keine Quellpose-, lokalen Längen-, Masken- oder
Body-Count-Schreibeffekte. Beide Akteure kehren in den Trackingzustand
zurück. Gemessene maximale sichtbare Abweichung anderer Gelenke ~0,557 m;
das lange terminale HeadTop_End erreicht ~0,892 m in einer
Bewegungsphase, final max. ~0,143 m über alle Knoten. Dies ist ein
transparenter Grenzwert für diesen vielseitigeren Testlauf, keine
ästhetische Freigabe. Bitte im Browser prüfen, ob Bewegungsübergänge,
Kopf und Fußkontakt überzeugend aussehen; RAG-26 bleibt die abschließende
Owner-Review. Die UI bleibt bewusst einfach.

### Optional deterministic architecture and ticket context

```sh
deno task architecture:setup
deno task architecture:generate
deno task architecture:quality
deno task architecture:context --seed src/actor/host-pose.ts --budget 64000
```

Open `dist/architecture/architecture.html` and `dist/quality/quality.html`. The
external architecture generator is pinned to
`c2f3d2acd130a4a7b414bc1bf42797747aac6d06`, checked before running, and installed locally
without recursive submodules; its compiler is cached by Deno. Runtime and
ordinary runtime tests remain unchanged. Graphs and quality findings are scoped
to committed JavaScript and TypeScript sources; nonliteral calls, external APIs and import-map aliases can remain
unresolved. Context includes actual source and must stay local. Generated
artifacts are ignored; no private data is published by this local command.

The published roadmap, architecture (including the SVG) and quality report share
navigation and represent the same committed revision. Quality findings are
advisory candidates with coverage limits, not confirmed bugs, a quality score,
or automatic PR gates. Only allowlisted generated metadata and diagrams are
published; never raw context packets, source snippets or private verification
commands. If setup detects an old pin, move the clean, ignored
`.architecture-tool` directory aside and rerun setup (local modifications are
never overwritten).

### Mixed-source architecture

The pinned architecture generator now resolves scoped JavaScript and TypeScript
files and local Deno inline import-map aliases from the committed revision.
Use `deno task architecture:context --seed src/lab/actor-status.ts --budget 64000`
for a local bounded context. HTML entrypoints, external modules and dynamic
runtime references are still outside the static graph.

### Solo: kuratierter Animationskatalog

Das normale Solo-Menü startet mit `idle_02` und zeigt ausschließlich
Grundhaltungen (Idle), Bewegung (Walk, Run, Running, Dash, Jump und Fall),
Kampf (Punch, Stunned) sowie alle 11 eindeutigen gelieferten Kampf-Motions
aus dem validierten, gemeinsamen Rotationskatalog mit ihren Originalnamen
und Dauern. Die Alias-Datei Punching (2) erzeugt keinen weiteren Eintrag.
Native Sitting-, Taunt-, Flying- und Tot-Clips bleiben unverändert in
der Quellszene, werden aber nicht im normalen Menü angezeigt.

Unter „Pose bearbeiten, Replay & Debug“ → „Animation“ kann die technische
Bind-Pose/FK bei Bedarf im Menü eingeblendet werden. Beim Ausblenden einer
aktiven Bind-Pose wird die normale Grundhaltung gewählt. Die gelieferten
Clips verwenden dieselbe IK/FK-, Scrub-, Play- und Bake/Replay-Pipeline
wie native Clips; ihre lokalen Rotationen verändern nicht den Host-Root.
Der Fight Lab verwendet weiterhin seinen bestehenden separaten Picker.

### Visuelle Prüfung (RAG-25 / RAG-26)

Die [Kontakt- und Animations-Review-Checkliste](docs/CONTACT-REVIEW.md)
verlinkt Replay/Fight/Solo, dokumentiert aktuelle Fixture-Messungen und
führt durch Erholung, Profilvergleich, Empfangsreaktion, Fußdrift und
Clipping. Technische Verifikation ersetzt keine Owner-Freigabe (RAG-26).
