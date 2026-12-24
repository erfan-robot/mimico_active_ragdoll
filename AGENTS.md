# Working together on Mimico Active Ragdoll

- Use Deno 2 for project tooling. Use the pinned local Plantool via `deno task plan` for planning commands (no installation required); no required Node.js runtime. Use deno task start, test, build:scene and the other Deno tasks; do not reintroduce Node/npm CLI instructions.
- Sync the current Git state, inspect the shared plan, and follow [WORKFLOW.md](WORKFLOW.md). Do not assume missing project requirements, target engine or a specific physics implementation.
- Before any implementation, record the intended behavior, acceptance criteria, project boundaries, and source evidence. Keep decisions and open questions explicit. Work on one small ready leaf at a time; split larger tasks into bounded children.
- Preserve existing engine/native physics boundaries and original behavior if a prototype is added. Do not silently substitute an unverified solver or claim unexecuted tests passed.
- Use Plantool commands to claim tasks, record evidence, and update tickets. Validate the plan (`deno task plan validate` and `deno task plan check`) and commit plan changes with relevant work. Respect other contributors' changes and claims. Do not force push or auto-merge risky changes.
- Keep secrets, credentials and local caches out of Git. The plan is shared project context, not a grant of permissions.
