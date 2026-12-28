---
name: start-work
description: Implement, resume or revise an OtraVelo ticket, or work through named tickets or the next eligible GitHub issues in succession with one draft PR per ticket.
---

For one ticket, accept a CC ID, a GitHub issue number or `next` (default). For a sequence, accept a list or a count as described under Bundle mode. Resolve issue numbers from their actual titles. Use the [queue rules](../cc-queue/SKILL.md) for eligibility and resumption.

A single ticket defaults to `local`. A sequence defaults to `draft`. Honor an explicit mode in either case. `plan` is read-only. `local` keeps work local. `draft` authorizes committing the scoped changes, pushing the ticket branch and creating or updating its draft PR. Merge, release and device access require separate authorization.

1. **Resolve.** Check the ticket’s prerequisites against the queue rules. Record any blocker and skip implementation for that ticket. Check repository identity, default branch, issue, remote branch, local state and PR. Reuse the matching work. If another person owns it or identity is uncertain, flag the conflict. Preserve unrelated edits.
2. **Scope.** Read the issue, its backlog row, referenced rules or wireframe pages, owning module, tests and one precedent. Map each acceptance criterion to a check. Keep the plan to a few lines. Resolve reversible choices from precedent. Ask one question only when different answers change the contract or risk data loss.
3. **Implement.** Test at the lowest useful layer. For bugs, demonstrate the failing case first. Cover the normal case and a boundary or failure. Make the smallest conforming change. Leave unrelated cleanup out. If the ticket needs two independently valuable changes, propose a split and preserve the parent acceptance criteria.
4. **Verify.** Run focused checks first, then the configured type, lint and build checks and affected integration or browser tests. Inspect changed screens at 1280 × 720. Use short synthetic traces and a manual clock. Keep logs local. Report totals, failures and skips.
5. **Review.** Compare the actual diff with each criterion. Check layer imports, new dependencies, fixture privacy, unintended files and regressions. If a check fails, diagnose and retry a focused fix. Stop after two unsuccessful attempts at the same failure. Keep unresolved work local and give a reproducible handoff.
6. **Deliver.** In draft mode, stage only owned changes, inspect the staged diff, commit and push without force. Recheck for an existing PR before creating one. Target the default branch. Use `Closes #<actual-issue-number>` only for a fully covered ticket. Preserve reviewer notes on updates. After an uncertain network response, reconcile remote state before retrying.
7. **Report.** Record the PR or local branch, checked revision, evidence, skips and next human action. Report pending CI as pending. Include a **Manual testing** section in the final handoff. Write “None needed” when no manual check remains. For each remaining check, give the steps, expected result and whether it blocks merging. If interrupted, reconstruct state from the issues, branches, diffs and PRs.

## Bundle mode

- **Count.** `$start-work 4 tickets` requests the next four eligible software tickets. A count must be a positive integer followed by `ticket` or `tickets`. A bare number still identifies a GitHub issue. Before each pick, refresh GitHub issue and PR state and use the queue rules to select the first eligible backlog row. Skip existing PRs and in-progress work when selecting fresh tickets. Stop at the requested number of distinct tickets started, or when the queue has no eligible issue left. In `plan` mode, preview up to that many eligible tickets.
- **List.** `$start-work bundle CC-02 CC-04` or `$start-work CC-02 CC-04` requests only the named tickets, in the given order. Resolve CC IDs and issue numbers to distinct issues. Process each once. Recheck each ticket when its turn arrives. Use `resume` or `revise` for matching existing work. Record missing, blocked, completed or conflicting entries and continue with the others.
- **Execution.** Finish the single-ticket workflow for each pick before starting the next. Start each new branch and worktree from the current remote default branch. In draft mode, deliver one draft PR per ticket, with its own evidence and closing reference. Software prerequisites must have landed even when both tickets were requested together. Bench and Live tickets follow the equipment workflow.
- **Completion.** Keep a failed ticket’s work isolated and continue with eligible tickets while the queue and repository state can be verified. Give one final report with the requested and delivered totals, each issue’s outcome and handoff details, and the reasons for skips or a shortfall. End at the requested scope without waiting for merges.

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
