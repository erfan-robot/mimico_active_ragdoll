# Stable pinned Plantool (Deno/TypeScript)

The MIT-licensed [Plantool fork](https://github.com/erfan-robot/plantool)
is a Git submodule at `tools/plantool`. The Gitlink pins `16d70839b41740a20b281b2444a5cbf8ec395836`, the tested PLAN-205 project-check commands enhancement on top of the
Linux/macOS/Windows accepted stable base `e64098198b4aa0916943d7505553129274f33ec8`.
Thanks to Milad for the original Plantool.

```sh
deno task plan:setup
deno task plan validate
deno task plan next
deno task plan serve
deno task plan:roadmap
```

Setup fetches the pinned public Git source; afterward the CLI/exporter runs
offline with Deno 2.9.10, no npm/Node CLI or registries. The current project's
`.plan/` stays the single source of truth; no records are reinitialized or copied
from Plantool's own planning repository. `plan:roadmap` writes only the approved
public projections to `dist/plantool-pages`. Pages CI combines that snapshot
with the existing static lab at `dist/web/roadmap/`, on changes to the plan,
pin or lab. Raw records, comments, descriptions and assignees are not exported.
The source repository itself is public.

The optional `checks.quick` and `checks.full` fields of the project config
record reviewed Deno instructions, visible via CLI/HTTP/MCP ticket context and
the local Web UI; they are not executable configuration or public dashboard data.
See the [project verification instructions](../README.md#project-verification-commands).

To upgrade, review and test an exact new commit in the submodule, then
commit the updated Gitlink. To roll back, restore the previous Gitlink
and run setup again. Do not edit the submodule for project-specific changes.
