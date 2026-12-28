# Fight camera (RAG-102)

The owner-provided Player Camera Lab served as a design reference: sample a
virtual camera goal independently of the output and damp the output toward it.
The Fight Lab adapts that pattern to its existing Babylon ArcRotateCamera.
No external dependency, new renderer, editor scene, or source archive is needed.

The automatic Fight Replay camera tracks the midpoint of the two host roots,
frames a conservative 2.56 m Mimico visual envelope, widens immediately when
needed, and damps contraction and target changes. It snaps on reset/scrub and
respects reduced motion. The existing front/orbit/hand controls disable the
follow camera. The visible playback toolbar also offers an on/off switch.
Camera state never feeds back into the Actor, Havok, hit queries or host clock.

Visual evidence: compared eight scrubbed timeline states (0, 4.5, 10, 15, 25,
40, 65, 85 percent) with the previous fixed radius 4.5 framing. An initial close
candidate cropped the large heads; the final calibrated framing keeps both
actors in frame in those checked states. Initial radius is 3.78 on a 1280×800
viewport, 4.70 on 390×844, reflecting the different canvas aspect ratios.
This improves inspection of the same poses. It is not proof of more believable
physics or a finished combat animation. No camera shake is used to conceal the
actual motion; visual combat quality is a separate acceptance gate.
