# Character Lab 0.2.6 import verification

**Date:** 2026-12-24. The uploaded full HandContactLab archive and Browser-Update archive were compared: all 10 overlapping source/browser update files are byte-identical; the additional `UPDATE.txt` is preserved. No handwritten game behavior, original model, editor assets, animations or replay data were changed during import.

The large `assets/character-lab.babylon` was stored losslessly as `assets/character-lab.babylon.gz` and restored with `deno task assets:restore`. A fresh restoration was compared byte-for-byte against the 19,402,551-byte uploaded scene; SHA-256 `474405a36d4b74fcd5a7e031e6913c5cb1df16c5a3189b14bb4897d5f0f0c6a2` matched. The restore refuses to overwrite a locally modified scene.

| Verification | Observed result |
| --- | --- |
| Deno 2.9.10 `deno task lab:test` | 14 passed, 0 failed |
| Deno `deno task lab:start` local HTTP server | index, duet page, restored Babylon scene and Havok WASM all returned successful responses |
| Plantool 0.1.3 `deno task plan validate` and `deno task plan check` | valid, no design warnings |

Tests used the exact existing pinned npm dependencies installed in the isolated test environment; Deno-only registry installation (`deno task lab:setup`) was not verified from a fresh dependency download. The tests used Babylon NullEngine and native Havok; a headless-device uniform-limit warning was emitted. No interactive browser rendering or native desktop editor play was performed. These limitations are not claims of a product defect.

## RAG-6 — Deno-only startup and Plantool fix (2026-12-24)

Reproduced the missing uncompressed scene condition from a Git-only checkout.
The old server's catch-all HTTP 500 and legacy npm start documentation did not
ensure restoration. The new Deno.serve entry point performs scene restoration
and file preflight. Existing edited scenes are not overwritten. The shared
Plantool CLI is now the unmodified, integrity-verified MIT-licensed 0.1.3
distribution under tools, so no separate npm package installation is required
for planning.

| Check | Result with Deno 2.9.10 (Linux) |
| --- | --- |
| Clean checkout, no node_modules, no uncompressed scene: deno task start | Deno installed 5 exact browser packages, restored and verified 19,402,551-byte scene, started server |
| HTTP requests | 200 for index, duet, scene, all five textures, Babylon, loaders, Havok JS and WASM; scene SHA-256 matched; HEAD valid; unlisted package.json returned 404 |
| Frozen Deno lock cold-start repeat | Passed with the same package hashes; editor setup installed pinned 4 packages |
| deno task test | 15 passed, 0 failed (14 existing tests and new scene restore/no-overwrite/bad-checksum regression) |
| deno task build:scene / assets:pack | Both completed in isolated checkout (regenerated output not committed) |
| deno task benchmark:ragdoll / benchmark:endpoints | Both completed |
| deno task editor:check / editor:smoke | Type check passed; Deno bundle and native script metadata/lifecycle/Havok LH smoke passed |
| Plantool clean checkout without node_modules or registry | version, tree, validate, check and local serve HTTP 200 succeeded |

Cloud direct Deno registry requests timed out. For clean installation tests,
the exact original public package archives were fetched through the cloud's
available HTTP connection, verified against the package-lock SHA-512 entries,
then served through a temporary loopback registry for Deno's installer.
The checked-in Deno lockfiles retain the package identities and integrity
hashes, not the test registry URL. No Node or npm CLI was invoked by the
project tasks. Deno's bundle downloaded its platform bundler in the test
environment. The external desktop Editor's installation and real interactive
browser rendering on Windows were not performed; the user should confirm
the visual startup. Existing Babylon/Havok versions, original model, browser
scene, and gameplay behavior are unchanged.
