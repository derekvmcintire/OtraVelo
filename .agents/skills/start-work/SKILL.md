---
name: start-work
description: Implement, resume or revise an OtraVelo ticket or explicit bundle, with local, plan and draft PR modes.
---

Accept a CC ID, a GitHub issue number, or `next` (default). Resolve issue numbers from their actual titles. For eligibility and resumption, use the [queue rules](../cc-queue/SKILL.md).

**Use for** `next`, an explicit CC ID, `bundle`, `resume` or `revise`. The default is local. `plan` is read-only. `draft` authorizes committing the scoped changes, pushing the work branch and creating or updating one draft PR. It never authorizes merge, release or device access.

1. **Resolve.** Apply the queue rules with the dependency exception in Bundle mode. Report unmet prerequisites and stop. Check repository identity, default branch, issue, remote branch, local state and PR. Reuse the matching work. If another person owns it or identity is uncertain, flag the conflict. Preserve unrelated edits.
2. **Scope.** Read the issue, its backlog row, referenced rules or wireframe pages, owning module, tests and one precedent. Map each acceptance criterion to a check. Keep the plan to a few lines. Resolve reversible choices from precedent. Ask one question only when different answers change the contract or risk data loss.
3. **Implement.** Test at the lowest useful layer. For bugs, demonstrate the failing case first. Cover the normal case and a boundary or failure. Make the smallest conforming change. Leave unrelated cleanup out. If the ticket needs two independently valuable changes, propose a split and preserve the parent acceptance criteria.
4. **Verify.** Run focused checks first, then the configured type, lint and build checks and affected integration or browser tests. Inspect changed screens at 1280 × 720. Use short synthetic traces and a manual clock. Keep logs local. Report totals, failures and skips.
5. **Review.** Compare the actual diff with each criterion. Check layer imports, new dependencies, fixture privacy, unintended files and regressions. If a check fails, diagnose and retry a focused fix. Stop after two unsuccessful attempts at the same failure. Keep unresolved work local and give a reproducible handoff.
6. **Deliver.** In draft mode, stage only owned changes, inspect the staged diff, commit and push without force. Recheck for an existing PR before creating one. Target the default branch. Use `Closes #<actual-issue-number>` only for a fully covered ticket. Preserve reviewer notes on updates. After an uncertain network response, reconcile remote state before retrying.
7. **Stop.** Return the PR or local branch, checked revision, evidence, skips and next human action. Include a **Manual testing** section in every ticket or bundle handoff. Write “None needed” when no manual check remains for this change. For each remaining check, give the steps, expected result and whether it blocks merging. Report pending CI as pending. End the run after the requested scope without monitoring or selecting more work. If interrupted, the next session reconstructs state from the issues, branch, diff and PR.

## Bundle mode

Use `$start-work bundle <ticket> <ticket> [more tickets] [plan|local|draft]` for two or more explicitly named software tickets that form one reviewable change. Each ticket can be a CC ID or a GitHub issue number. Use the same ticket set with `resume` or `revise` to continue the bundle.

- Resolve every issue before editing. Reject duplicate tickets after resolving IDs. Stop if any ticket is missing, already completed, blocked, owned by someone else, or has separate work in progress. Bench and Live tickets follow the equipment workflow.
- Order the selected tickets by dependency. A prerequisite inside the bundle can be implemented and verified earlier in the same change. Every prerequisite outside the bundle must satisfy the normal queue rules before work starts. For the rest of the queue, the bundled changes count as landed when they reach the default branch.
- Use one branch and, in draft mode, one PR. Reuse existing work for the same ticket set after checking each issue, branch, worktree and PR for overlap. If the scope overlaps a different branch or PR, report the conflict before writing.
- Keep each issue's acceptance criteria and evidence identifiable in the plan, PR and handoff. Once every selected ticket is covered and verified, use a separate `Closes #<actual-issue-number>` line for each in the draft PR body. Preserve existing issue descriptions and let the default-branch merge close the issues.

```text
$start-work bundle CC-09 CC-10 draft
```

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
