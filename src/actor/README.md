# Reusable Visual Actor — TypeScript source

RAG-81: owner-prioritized migration of the reusable actor into this folder.
The current module is the first incremental step, not the finished migration.

- [visual-hit-cue.ts](visual-hit-cue.ts): canonical typed host-to-visual
  OnHit contract and router (RAG-82). No Babylon/UI/host dependency.
- RAG-83: source binding and reusable rig math.
- RAG-84: clip catalog and host pose sampling.
- RAG-85: native visual physics and reaction modules.
- RAG-86: typed public Actor API and complete dependency verification.
- RAG-28: later independent integration example and release documentation.

The host/UI remain outside this folder. Source modules use browser-compatible
relative `.mjs` specifiers; Deno resolves migrated modules through the
explicit `imports` entries in `deno.json`. Deno transpiles these allowlisted
TypeScript files to matching `.mjs` paths when starting the local lab or
exporting for Pages. Existing `src/visual-hit-cue.mjs` is a one-line
forwarding entry, not another implementation. Generated files live under
ignored `dist/`; they are not checked into Git. Restart the local Deno server after
a TypeScript edit to emit a fresh browser module. No Node/npm CLI needed.

With Deno 2.9.10 (pinned CI version):

```sh
deno task actor:check   # strict actor and compile-time API checks
deno task test
deno task start
deno task build:web
```

The existing Babylon/Havok behavior, source pose authority and single host
clock are unchanged by this migration. See [Actor contract](../../docs/ACTOR-CONTRACT.md)
and [roadmap](../../ROADMAP.md).
