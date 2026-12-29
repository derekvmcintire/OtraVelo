---
name: start-work
description: Implement, resume or revise an OtraVelo ticket, or work through named tickets or the next eligible GitHub issues in succession with one draft PR per ticket.
---

For one ticket, accept a CC ID, a GitHub issue number or `next` (default). For a sequence, accept a list, a count or `until blocked` as described under Bundle mode. Resolve issue numbers from their actual titles. Use the [queue rules](../cc-queue/SKILL.md) for eligibility and resumption.

A single ticket defaults to `local`. A sequence defaults to `draft`. Honor an explicit mode in either case. `plan` is read-only. `local` keeps work local. `draft` authorizes committing the scoped changes, pushing the ticket branch and creating or updating its draft PR. Merge, release and device access require separate authorization.

1. **Resolve.** Check the ticket’s prerequisites against the queue rules. Record any blocker and skip implementation for that ticket. Check repository identity, default branch, issue, remote branch, local state and PR. Reuse the matching work. If another person owns it or identity is uncertain, flag the conflict. Preserve unrelated edits. Record the exact path of any temporary worktree created by this run, separately from pre-existing worktrees.
2. **Scope.** Read the issue, its backlog row, referenced rules or wireframe pages, owning module, tests and one precedent. Map each acceptance criterion to a check. Keep the plan to a few lines. Resolve reversible choices from precedent. Ask one question only when different answers change the contract or risk data loss.
3. **Implement.** Test at the lowest useful layer. For bugs, demonstrate the failing case first. Cover the normal case and a boundary or failure. Make the smallest conforming change. Leave unrelated cleanup out. If the ticket needs two independently valuable changes, propose a split and preserve the parent acceptance criteria.
4. **Verify.** Run focused checks first, then the configured type, lint and build checks and affected integration or browser tests. Inspect changed screens at 1280 × 720 when the browser environment is available. If infrastructure prevents an otherwise valid check, record the limitation once, document the deferred review steps in the draft PR, and continue with other eligible tickets. See backlog section 6. Use short synthetic traces and a manual clock. Keep logs local. Report totals, failures and skips.
5. **Review.** Compare the actual diff with each criterion. Check layer imports, new dependencies, fixture privacy, unintended files and regressions. If a check fails, diagnose and retry a focused fix. Stop after two unsuccessful attempts at the same failure. Keep unresolved product failures local and give a reproducible handoff. Confirmed infrastructure skips alone do not block draft delivery.
6. **Deliver.** In draft mode, stage only owned changes, inspect the staged diff, commit and push without force. Recheck for an existing PR before creating one. Target the default branch. Use `Closes #<actual-issue-number>` only for a fully covered ticket. Preserve reviewer notes on updates. After an uncertain network response, reconcile remote state before retrying.
7. **Release the worktree.** After successful draft delivery only, read back the intended open draft PR and confirm its repository, base, head branch and head SHA match the delivered ticket and the verified remote branch tip. From outside the ticket worktree, confirm all of the following immediately before removal:
   - This run created the temporary worktree at the recorded path; it is still registered and checked out on the intended ticket branch.
   - Its `HEAD` and local branch tip equal the verified published SHA. If the remote tip or PR cannot be verified or any SHA differs, preserve it.
   - `git -C "$worktree" status --porcelain=v1 --untracked-files=all --ignored=matching` succeeds and is empty. Preserve tracked changes, untracked or ignored files, and unpublished commits.

   Only then run normal `git worktree remove "$worktree"` from the main workspace. Never force removal, prune registrations, reset changes, delete files or delete the branch. If a check or removal fails, preserve the worktree and report its exact path and reason. Do not release pre-existing worktrees or worktrees from local-only, failed, or interrupted delivery. Confirm removal via `git worktree list` and confirm the local branch still points at the delivered SHA; report a checkout command (`git switch <ticket-branch>`) for the main workspace without switching the user's branch.
8. **Report.** Record the PR or local branch, checked revision, evidence, skips, worktree cleanup result (including the exact retained path and reason, when applicable), checkout command when released, and next human action. Report pending CI as pending. Include a **Manual testing** section in the final handoff. Write “None needed” when no manual check remains. For each remaining check, give the steps, expected result and whether it blocks merging. If interrupted, reconstruct state from the issues, branches, diffs and PRs.

## Bundle mode

For automatic selection (count or `until blocked`), refresh GitHub issue and PR state before each pick. Scan in backlog order for the first eligible software ticket, continuing past blocked rows, existing PRs, in-progress work and tickets already attempted in this run. In `plan` mode, preview the same selection from the current snapshot.

- **Count.** `$start-work 4 tickets` requests up to four distinct eligible tickets. A count must be a positive integer followed by `ticket` or `tickets`. A bare number still identifies a GitHub issue. Stop after starting the requested count or exhausting the queue.
- **Until blocked.** `$start-work until blocked` has no ticket count. Deliver each eligible ticket in turn. Stop when a full scan finds no further eligible ticket. If queue state cannot be verified, report the interruption.
- **List.** `$start-work bundle CC-02 CC-04` or `$start-work CC-02 CC-04` requests only the named tickets, in the given order. Resolve CC IDs and issue numbers to distinct issues. Process each once. Recheck each ticket when its turn arrives. Use `resume` or `revise` for matching existing work. Record missing, blocked, completed or conflicting entries and continue with the others.
- **Execution.** Finish the single-ticket workflow for each pick, including worktree release after each successful draft, before starting the next. Start each new branch and worktree from the current remote default branch. In draft mode, deliver one draft PR per ticket, with its own evidence and closing reference. Software prerequisites must have landed even when both tickets were requested together. Bench and Live tickets follow the equipment workflow.
- **Completion.** Keep a failed ticket’s work isolated and continue with eligible tickets while the queue and repository state can be verified. Give one final report with the delivered total (and requested count, if any), each issue’s outcome and handoff details, and reasons for skips or a shortfall. End at the requested scope without waiting for merges.
- **Which merges unlock work.** In the final `until blocked` report, use the last verified queue state to list each software ticket that would become eligible after specific open PRs merge into the default branch. Link the issue and every PR still required, including PRs that predate this run. Group prerequisites that must land together. Check all other queue rules before calling a ticket unlocked. If no combination of current PRs suffices, say so and identify the remaining blocker, even when this run opened zero drafts.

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
