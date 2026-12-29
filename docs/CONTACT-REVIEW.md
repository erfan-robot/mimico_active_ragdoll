# RAG-25 · Visueller Review: Prüflauf und Checkliste

**Status:** Technische Überprüfung und Prüfanleitung. Die ästhetische
Freigabe und Auswahl des Standardprofils bleiben bei RAG-26 und beim Owner.
Keine Änderung an Actor, Fight/Solo, Profil- oder Kontakt-Defaults.

## Auf dem Zielgerät prüfen

[Replay Lab](https://erfan-robot.github.io/mimico_active_ragdoll/replay.html) ·
[Fight Lab](https://erfan-robot.github.io/mimico_active_ragdoll/duet.html) ·
[Solo Lab](https://erfan-robot.github.io/mimico_active_ragdoll/) ·
[Roadmap](https://erfan-robot.github.io/mimico_active_ragdoll/roadmap/)

1. Replay Lab → **Trefferreaktion · Erholung**. Wähle ¼×. Betrachte B
   (Orange) am OnHit-Marker bei 0,75 s (Tick 45); halte kurz danach an,
   dann bei ca. 2 s. Ist der Treffer als Bewegung sichtbar, folgt der
   Oberkörper natürlich zurück zur Zielpose, ohne abrupten Sprung oder
   dauerhaftes Zittern? Wiederhole mit Neustart.
2. Replay Lab → **Sparring · Rollenwechsel**. Sieh A/B jeweils beim
   Empfangen und beim Zurückfedern. Halte z. B. bei Tick 145 an, wechsle
   Standard → Verspielt → weichere Arme. Der Tick bleibt gleich. Wirkt
   das Ellenbogen-Nachschwingen überzeugend und nachvollziehbar? Welches
   Profil ist bevorzugt (keine automatische Änderung des Defaults)?
3. Am gleichen Tick gegenseitigen visuellen Kontakt aus- und einschalten.
   Kontrolliere, ob sich die sichtbare Reaktion plausibel unterscheidet;
   der Boden bleibt aktiv. **Zielpose (Skelett)** und **Handgelenke**
   zum Vergleich aktivieren. Sind Hand-/Armabweichungen plausibel,
   besonders beim Wechsel zwischen Kontakt und Erholung?
4. **Getrennte Bewegungen** und den 26-s-Fight-Replay ansehen. Füße in
   Standphasen prüfen (Rutschen, übermäßiges Driften), Kopf, Arme,
   Handschuhe und Körper von vorn und seitlich auf sichtbares Durchdringen
   / Clipping kontrollieren. Bei Bedarf Fight Lab → Technik & Einstellungen
   → Ansicht & Kamera und Collider anzeigen. Nicht aus einer Kontaktzahl
   auf sichtbare Kollisionsfreiheit schließen.
5. Fight Lab → **Trefferreaktion (OnHit)** → B/Oberkörper, auslösen;
   Beobachtung aus verschiedenen Winkeln. Danach A/Arm testen und Reset.
   Reagiert nur die empfangende Figur wie vorgesehen? Notiere Auffälligkeiten
   mit Szenario, Profil, Tick/Zeit und optional Screenshot.

Feedback für RAG-26: Gerät/Browser, bevorzugtes Profil, natürliche Erholung,
Empfangsreaktion, Fußdrift, Clipping und konkrete Tuning-Wünsche. Eine offene
oder negative Beobachtung ist kein automatischer Testfehler; sie ist ein
Grund für ein gezieltes Folgeticket.

## Was automatisiert gemessen wird

Aktueller Prüfstand: Main `3076d63c1437284aa3421d5ab0e0b139923227a5`,
Git-Tree `0ef594fcc6287ea800dce10b11b3c4447d121dd3`. Pages-Workflow
[52590804117](https://github.com/erfan-robot/mimico_active_ragdoll/actions/runs/52590804117)
erfolgreich; öffentlicher Replay-Lab- und Roadmap-Build lieferten dieselbe
Revision. Isolierter Linux-x86_64-Prüflauf, Deno 2.9.10, Babylon.js 9.40.0,
vorhandene gepinnte native Havok-WASM-Abhängigkeit.

```sh
deno task test
deno task build:web
deno task plan:roadmap
# Optional: Python Playwright mit installiertem Chromium/Chrome Headless Shell;
# kein zusätzlicher Laufzeitbestandteil des Actors.
python tools/contact-review-smoke.py --browser /path/to/chromium --screenshot-dir /tmp/contact-review
```

Der native Test `tests/timeline-player.test.mjs` prüft echte Havok-Takte,
endliche Gelenkpositionen, unveränderte Quellposen beim Physikschritt,
unabhängige Host-Positionen, Cues, Seek und Reset. Gemessene lokale
Wiederholungen (Kontaktmeldungen sind keine Treffer):

| Fixture | Ticks | vorbereitete Cues | Kontaktmeldungen Lauf / Wiederholung | max. wiederholte sichtbare Abweichung |
| --- | ---: | ---: | ---: | ---: |
| Sparring | 240 | 2 | 70 / 68 | 1,13 cm |
| Recovery | 120 | 1 | 16 / 18 | 1,17 cm |
| Separated | 180 | 0 | 0 / 0 | 0,99 cm |

Die drei Vergleichsprofile und Kontakt umschalten prüfen identische
Host-Eingaben pro Tick, getrennte Darstellung und bei deaktiviertem
gegenseitigem Kontakt exakt null Meldungen. Native Havok-Kontakte sind
nicht bitgenau reproduzierbar; der Test erlaubt max. 2,5 cm bei dem festen
Fixture und verlangt endliche Werte, unabhängige Quellen und Host-Roots.

Zwei vollständige 26-s-Fight-Lab-Fixtures (`tests/interaction-lab.test.mjs`)
ergaben jeweils 68 Kontaktmeldungen, 9 Cues, maximalen Host-Root-Fehler
0,000000359 m und wieder Tracking. Spitzenabweichung beim langen terminalen
`HeadTop_End` 0,892 m, andere Gelenke 0,557 m, am Ende 0,143 m – kein
Beweis für gute Animation. Der bewegte OnHit-Stresstest für sechs Regionen
meldete maximal 0,221 m kosmetische Auslenkung, maximal 0,000149 m
Abweichung nach Erholung, alle Reaktionen in 68 Ticks beendet, keine
Root-Schreibeffekte. Die Fußabweichung zur Zielpose war im Soft-Arms-Fixlauf
maximal 0,0326 m (nicht gleich tatsächlichem Fußdrift auf dem Boden).

Weitere Grenzen: NullEngine-Warnungen zu GPU-Uniformen machen die nativen
Tests nicht zu Rendering-Beweisen. Kontaktzahlen und Wrist-Diagnostik
belegen keine allgemeine Mesh-Clipping-Freiheit, keine optische Qualität,
keine native Havok-Deterministik und keine FPS auf einem Zielgerät. Nicht
getestet: physische GPU, macOS/Windows-Zielgerät, Safari/Firefox, Mobilgerät,
nativer Editor oder reale visuelle Präferenz des Owners.

Der wiederholte native Press-/Glove-Clash-Test (`tests/repeated-contact.test.ts`)
führte je vier Zyklen ohne Zwischenreset durch: an/an/aus/an. Press: 101,
101, 0, 101 aktive Kontaktframes; Glove-Clash: 172, 172, 0, 172.
Die gemessene sichtbare Handschuhüberlappung beim Clash lag mit Kontakt
unter 0,073 mm, ohne Kontakt bei 0,379 m. Das ist eine begrenzte
Kugel-/Proxy-Messung, keine gesamte Mesh-Überprüfung. Der Grounded/Playful-
Vergleich hielt die native Kontakt-/Impulsspur unverändert (gemessene
Differenz 0), bei zusätzlichem Ellenbogen-Ausschlag von maximal 0,146 m und
Wrist-Differenz 0,136 mm.

**Tatsächlich ausgeführt:** Deno Typecheck und vollständige Regression,
98 bestanden / 0 fehlgeschlagen (1 min 55 s), Web-Export mit 83 Dateien,
Roadmap mit 110 Tickets. Kein geändertes Runtime-Modul.

## Tatsächlich gerenderter Browser (Linux)

Chromium Headless Shell 151.0.7922.34, ANGLE/SwiftShader (Software-WebGL),
1280 × 920. Der neue optionale Browser-Smoke lief gegen die frisch erstellte
statische Exportversion mit Main-Build-Stamp. Keine HTTP-Fehler, keine
fehlgeschlagenen Requests, keine JS-Ausnahme, keine externen Requests.
Die Browser-Fixtures nutzen standardmäßig Handschuhe, anders als die
oben gemessenen nativen Baseline-Fixtures. Zahlen sind daher nicht direkt
vergleichbar.

| Fixture | Kontakte (zwei Wiederholungen) | beobachteter Endstatus |
| --- | ---: | --- |
| Sparring | 164 / 157 | 240 Ticks, 2/2 Cues, A und B idle |
| Recovery | 67 / 60 | 120 Ticks, 1/1 Cue, B torso/idle 100 % |
| Separated | 0 / 0 | 180 Ticks, 0/0 Cues, beide idle |

Im Replay Lab alle drei Profile mit Kontakt aus/an am unveränderten
Tick 145 geprüft, Kontaktmeldungen aus = 0, an > 0. Zielpose und
Handgelenk-Anzeige aktiviert, Einzelschritt bis Tick 146. Im Fight Lab
den Standardmodus geladen, manuellen OnHit für B ausgelöst, angenommenen
Cue geprüft, Reset und Rückkehr in Fight-Replay geprüft. Zehn echte
Canvas-Screenshots lokal erzeugt; Recovery-Mitte und Fight-OnHit mit
beiden farbigen Modellen und Handschuhen visuell gesichtet. Die Köpfe
überdecken sich im Bild teils bei nahen Figuren; das ist ein konkreter
Prüfpunkt aus mehreren Kamerawinkeln, kein Beweis für tatsächliche
3D-Durchdringung oder visuelle Freigabe. Kein Geräte-FPS-Versprechen.
Screenshots sind optional lokale Artefakte und werden nicht veröffentlicht.
