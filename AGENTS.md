# Cycling Companion

Read `docs/engineering-standards.md` once per session.

1. Identify the requested behavior and acceptance criteria. Read the owning module, its tests and one similar implementation. Look up only relevant requirement IDs, wireframe pages or decisions.
2. Make the smallest change that satisfies the task. Preserve unrelated work. Use existing dependencies and repository scripts where possible.
3. If a choice is local and reversible, follow the nearest consistent precedent. Flag conflicting requirements or unverified hardware behavior instead of guessing.
4. Run focused checks first. Keep test output to totals and relevant failures. Never stream per-sample telemetry into chat.
5. Summarize the change, verification and remaining uncertainty. Update documentation only when a documented rule or behavior changes.

## Domestique

- Read the selected backlog row and its dependencies. Consult the architecture, domain model, ADRs and wireframe pages only as relevant to the ticket.
- Use the Node version pinned in `.nvmrc`. Run `npm ci` once in a fresh worktree before focused checks. Reuse the installation for subsequent checks unless dependencies change.
