# Character Lab 0.2.6 import verification

**Date:** 2026-12-24. The uploaded full HandContactLab archive and Browser-Update archive were compared: all 10 overlapping source/browser update files are byte-identical; the additional `UPDATE.txt` is preserved. No handwritten game behavior, original model, editor assets, animations or replay data were changed during import.

The large `assets/character-lab.babylon` was stored losslessly as `assets/character-lab.babylon.gz` and restored with `deno task assets:restore`. A fresh restoration was compared byte-for-byte against the 19,402,551-byte uploaded scene; SHA-256 `474405a36d4b74fcd5a7e031e6913c5cb1df16c5a3189b14bb4897d5f0f0c6a2` matched. The restore refuses to overwrite a locally modified scene.

| Verification | Observed result |
| --- | --- |
| Deno 2.9.10 `deno task lab:test` | 14 passed, 0 failed |
| Deno `deno task lab:start` local HTTP server | index, duet page, restored Babylon scene and Havok WASM all returned successful responses |
| Plantool 0.1.3 `deno task plan validate` and `deno task plan check` | valid, no design warnings |

Tests used the exact existing pinned npm dependencies installed in the isolated test environment; Deno-only registry installation (`deno task lab:setup`) was not verified from a fresh dependency download. The tests used Babylon NullEngine and native Havok; a headless-device uniform-limit warning was emitted. No interactive browser rendering or native desktop editor play was performed. These limitations are not claims of a product defect.
