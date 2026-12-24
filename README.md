# Mimico Active Ragdoll

This repository is initialized with a shared project plan. No prototype or engine implementation has been imported yet; define the intended scope and runtime or supply the existing code before making implementation decisions.

## Shared project plan

The [Plantool plan](.plan/) is versioned alongside the project. Use Deno 2; no separate Node.js installation or global npm CLI is needed.

From the repository root:

```powershell
deno task plan:setup
deno task plan tree
deno task plan next
deno task plan serve
```

Open http://127.0.0.1:4000/ to view the local plan. The one-time setup requires access to the npm registry and installs the pinned Plantool package into ignored `node_modules/`. The CLI works independently of the browser UI. Sync with Git and reload the UI when plan commits are published.

Read [WORKFLOW.md](WORKFLOW.md) and [AGENTS.md](AGENTS.md) for the incremental planning and collaboration rules. The first planning ticket, RAG-3, captures the project scope and existing prototype requirements before coding starts.
