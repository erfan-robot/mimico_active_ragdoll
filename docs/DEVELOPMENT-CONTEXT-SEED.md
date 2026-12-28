# Ragdoll development context seed · 2026-12-28

The seed is a **historical reference**, not a new experiment or a change to the
development workflow. Continue normal Plantool roadmap work, prioritize
strict TypeScript and the reusable actor, and keep the regular quality gates.
No tooling performance experiment runs in Ragdoll.

- Frozen source revision: `9a07723986b66000428b6409d53cc7ce12a420b8`
- Frozen plan, source and test tree IDs, exact tool pins, readiness and verification:
  [machine-readable seed](evidence/ragdoll-context-seed-2026-12-28.json).
- Baseline: 100 tickets, 70 done, 25 todo, 4 in planning, 1 cancelled;
  17 tracked .mjs and 24 .ts under src/, 71 tests last verified green.
- Next ready work: RAG-86 reusable Actor, RAG-14 animation-quality baseline,
  RAG-63 validated local timeline, RAG-66 Solo catalog. Open drafts #9–12
  need current-main review; their existence is not completion.
- Product and constraints: [Actor contract](ACTOR-CONTRACT.md),
  [collider layers](COLLIDER-LAYERS.md), [replay design](INTERACTION-REPLAY-DESIGN.md).
- Previous comparison: [tooling trial report](TOOLING-TRIAL-REPORT.md). It found
  no defensible causal coding-velocity gain; no new comparison here.

For a future intentional comparison, clone the frozen revision into isolated
branches, use the same plan and original code/test trees, tool versions,
model and work allowance. Freeze acceptance and milestone definitions before
implementation; count correct accepted progress, not the number of commits
or tickets claimed. Separate setup, actual work, tests and CI waits. Do not
estimate tokens or active inference from file bytes/wall time. The frozen
Git tree is the source of truth; do not copy completed code from the other arm.
The production worker may continue beyond this seed normally; reproducing the
historical reference requires checking out the exact revision above, not main.
