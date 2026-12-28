---
name: start-work
description: Implement, resume or revise a single OtraVelo ticket, with local, plan and draft PR modes.
---

Accept a CC ID, a GitHub issue number, or `next` (default). Resolve issue numbers from their actual titles. For eligibility and resumption, use the [queue rules](../cc-queue/SKILL.md).

**Use for** `next`, an explicit CC ID, `resume` or `revise`. The default is local. `plan` is read-only. `draft` authorizes committing the scoped changes, pushing the ticket branch and creating or updating one draft PR. It never authorizes merge, release or device access.

1. **Resolve.** Apply the queue rules. For a named ticket, report unmet prerequisites and stop instead of substituting another ticket. Check repository identity, default branch, issue, remote branch, local state and PR. Reuse the matching work. If another person owns it or identity is uncertain, flag the conflict. Preserve unrelated edits.
2. **Scope.** Read the issue, its backlog row, referenced rules or wireframe pages, owning module, tests and one precedent. Map each acceptance criterion to a check. Keep the plan to a few lines. Resolve reversible choices from precedent. Ask one question only when different answers change the contract or risk data loss.
3. **Implement.** Test at the lowest useful layer. For bugs, demonstrate the failing case first. Cover the normal case and a boundary or failure. Make the smallest conforming change. Leave unrelated cleanup out. If the ticket needs two independently valuable changes, propose a split and preserve the parent acceptance criteria.
4. **Verify.** Run focused checks first, then the configured type, lint and build checks and affected integration or browser tests. Inspect changed screens at 1280 × 720. Use short synthetic traces and a manual clock. Keep logs local. Report totals, failures and skips.
5. **Review.** Compare the actual diff with each criterion. Check layer imports, new dependencies, fixture privacy, unintended files and regressions. If a check fails, diagnose and retry a focused fix. Stop after two unsuccessful attempts at the same failure. Keep unresolved work local and give a reproducible handoff.
6. **Deliver.** In draft mode, stage only owned changes, inspect the staged diff, commit and push without force. Recheck for an existing PR before creating one. Target the default branch. Use `Closes #<actual-issue-number>` only for a fully covered ticket. Preserve reviewer notes on updates. After an uncertain network response, reconcile remote state before retrying.
7. **Stop.** Return the PR or local branch, checked revision, evidence, skips and next human action. Report pending CI as pending. End the run without monitoring or selecting a second ticket. If interrupted, the next session reconstructs state from the issue, branch, diff and PR.

```text
$start-work CC-01 draft
Bootstrap the strict TypeScript project. Prove that a temporary domain
import from UI fails lint, remove the example, and rerun clean checks.
Keep application features out. Report the exact commands for later tickets.
```

```text
$start-work CC-04 draft
Use the shortest deterministic trace that demonstrates scripted power,
disconnect, delayed acknowledgment and rejection. Replay it twice and
compare events. No Bluetooth, network, real-time sleeps or ride logs.
```

```text
$start-work CC-05 resume draft
Inspect the current branch and PR first. Continue from the first unmet
criterion. Preserve existing edits and rerun checks on the final revision.
```
