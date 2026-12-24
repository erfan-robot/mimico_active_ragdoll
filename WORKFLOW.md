# Incremental development workflow

1. Sync the latest shared Git revision. Read AGENTS.md and `deno task plan tree`; use `deno task plan next` and `deno task plan context RAG-N` to inspect work.
2. Before implementation, turn large or ambiguous features into 2–5 small child tickets, each with a concrete outcome, why, acceptance checks and dependencies. Keep unclear work in `in_planning`; do not invent requirements or begin implementation before scope is clear.
3. Claim one ready leaf with `deno task plan claim RAG-N --agent NAME`, respect existing claims, and publish the start as a plan-only Git commit when collaborating.
4. Make the smallest testable improvement. Run relevant checks and record actual results, limitations, and changed files. Keep work focused on the ticket.
5. Mark acceptance items only after evidence exists. Use `deno task plan done RAG-N --agent NAME --note "..." --verified "..."` only for completed work. Validate the plan and publish the small tested change with its plan update. Leave parents open until their acceptance is met.
6. If blocked or if a design decision requires the project owner, record the blocker, release the claim and keep the work in planning; do not mark it done or endlessly retry. Do not start a parallel conflicting task. Git and the plan are shared, so pull before updating and never overwrite another contributor's work.

This repository contains the imported Character Lab prototype and the versioned plan. The owner authorized an incremental Dot ticket worker for this private repository on 24.12.2026. One bounded cycle at a time; honor the current Plantool dependencies and manual owner-review gates. Interaction preview RAG-35/36 is prioritized before RAG-9. Do not start a parallel conflicting task. Work directly with Deno and avoid paid tools or extra services.

For recovery on a fresh checkout, PLAN-INDEX.json lists the complete versioned .plan record set; regenerate this manifest after every plan-file addition or deletion.
