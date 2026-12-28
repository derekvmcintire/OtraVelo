# Cycling Companion · Execution workflow

Use one command to work through one or more tickets. Each ticket gets its own branch and, in draft mode, its own PR. You decide what merges, what changes the product and when to use physical equipment.

The four repository skills below support the 34-ticket MVP.

## 1. What a normal day looks like

| When | Sample prompt | Expected result |
|---|---|---|
| Start | `$cc-queue next` | One recommendation, its prerequisites and the nearest blocker |
| Build | `$start-work CC-04 draft` | Focused change, tests, self-review, linked draft PR and one short handoff |
| Pick from GitHub | `$start-work 4 tickets` | Work through up to four eligible issues in backlog order, open a draft PR for each and give one report |
| Work until blocked | `$start-work until blocked` | Skip blocked issues and open one draft per eligible ticket. The final report links each next ticket to the PRs that must merge to unlock it |
| Work a list | `$start-work bundle CC-02 CC-04` | Work through the named tickets in order and report each draft PR or blocker |
| Inspect | `$cc-review CC-04` | Read-only findings on the current PR revision |
| Revise | `$start-work CC-04 revise draft. Address the delayed acknowledgment finding only.` | Regression test, fix and updated evidence on the same PR |
| Accept | Review the diff and current CI, then merge in GitHub | The next dependency becomes eligible |
| Repeat | `$start-work next draft` | Next eligible ticket, or a clear reason to resume existing work |
| Prove a milestone | `$cc-checkpoint session` | End-to-end evidence and remaining gaps |

Before each pick, check which prerequisites have landed. For example, a run can open a draft for CC-09 after CC-07 lands. CC-10 becomes eligible once CC-09 lands. Queue inspection, separate review and checkpoints are available when useful. A routine ticket needs neither a planning meeting nor a separate reviewer session. Use a fresh review for complex state transitions, calculations, persistence and trainer behavior.

## Repository skills

- [cc-queue](../.agents/skills/cc-queue/SKILL.md) selects eligible work and seeds missing issues.
- [start-work](../.agents/skills/start-work/SKILL.md) defaults to local work for a single ticket and draft PRs for a list, count or `until blocked` run. Use `plan` to preview the selection.
- [cc-review](../.agents/skills/cc-review/SKILL.md) reviews the current PR revision.
- [cc-checkpoint](../.agents/skills/cc-checkpoint/SKILL.md) verifies a named milestone.

The backlog defines scope and dependencies. GitHub records issue and PR state. Use the actual GitHub issue number when linking work.

## 4. Automation and human review

| Area | Automate | Human decision |
|---|---|---|
| Planning | Parse dependency graph, preview issues, detect duplicates and find next work | Approve changed scope, splits and conflicting requirements |
| Execution | Isolate work, implement, test, inspect diff and prepare draft | Resolve consequential choices that have no precedent |
| CI | Reproducible install, lint boundaries, types, tests, build and configured browser journeys | Check failures, skipped evidence and changes to CI permissions |
| Numerical behavior | Synthetic reference cases, invariant tests and independent FIT decoding | Confirm assumptions for timing, gaps, smoothing and physics |
| Interface | Browser interactions and screenshots at 1280 × 720 | Judge readability from the bike, contrast and control placement |
| Data and safety | Recovery tests, duplicate finalization, invalid restores, simulated command failures | Review persisted format changes, migration consequences and trainer safety policy |
| Equipment | Prepare a checklist and summarize supplied observations | Select devices, initiate each bench or live test and confirm observations |
| Delivery | Draft PR, link issue, report results and identify what becomes eligible | Review the current revision, mark ready, merge and decide release |

Record an ADR only for changes to layer boundaries, persisted formats, trainer safety policy or project-wide conventions. A new ADR should explain the decision, reason and consequences. Routine implementation choices belong in code and tests.

### Short PR body

```markdown
## Outcome
<Observable change and scope boundary>

## Evidence
| Criterion | Test or artifact | Result |
|---|---|---|
| <one behavior> | <test name or screenshot> | <pass, fail or skipped with reason> |

## Review
<Decision, remaining uncertainty or manual step>
<Checked revision and local check totals. Link CI when available.>

Closes #<actual-issue-number>
```

**Before merging**, verify every linked issue is covered, evidence matches the latest commit, required checks passed and the diff contains only expected changes. Review any relevant ADR, screenshot or hardware record. Never paste private ride files, precise GPS traces, identifiers or health telemetry into GitHub. Use synthetic artifacts.

### GitHub operations

Use one interface per operation. These CLI examples assume the correct repository, an existing ticket branch pushed to the remote and a locally prepared PR body outside the source tree. The MCP equivalent is to list matching issues and PRs, create a draft only when absent, then read check results for its latest commit.

```bash
# Read first. Use the actual numbers from the results.
gh repo view --json nameWithOwner,defaultBranchRef
gh issue list --state all --limit 100 --json number,title,state,labels
gh pr list --head "$branch" --state all --json number,state,url,headRefOid

# Only on an authorized draft run with no existing PR.
gh pr create --draft --base "$base" --head "$branch" --title "$title" --body-file "$body_file"

# Read once during review.
gh pr checks "$pr_number"
```

The issue listing shows an initial page. Expand the query if it hits the limit. A closed, unmerged PR needs investigation before reuse. If checks or review findings reference an older revision, refresh them against the current head.

## 5. Keep the automation inexpensive

- Use the CLI or MCP for issue and PR operations. Use local Git for branches and diffs. Use project scripts for repeatable checks. The model handles scope, implementation and judgment.
- Keep the backlog, tests and PR as durable context. Avoid a second task database, an ongoing chat transcript or generated design notes per ticket.
- Simulate time in code. Even the one-hour constant-power reference case in CC-10 can use generated input and a single assertion summary. Never send a sample stream to the model.
- Let CI run unattended. Fetch results once when reviewing. For a failure, read only the failing step. Avoid continuous polling, automatic model runs on every push and unbounded repair loops.
- Use one branch and worktree per ticket. Once CC-01 lands, CC-02, CC-04 and CC-07 can each start from the default branch. Recheck against the updated base after a sibling merges.
- Add a deterministic queue helper once repeated lookups justify it. Give it a saved issue snapshot and the backlog as inputs. Return ordered IDs and exclusion reasons. Keep GitHub writes separate. Reuse a workflow runner you already trust.

## 6. Equipment stays on a separate path

The current graph permits **29 software tickets** with no physical equipment. CC-03 and CC-31 require bench evidence. CC-32 and CC-33 require separately initiated live checks. CC-34 depends on CC-30 and CC-33. Unavailable equipment leaves those tickets open.

```text
$cc-checkpoint equipment
Prepare the CC-03 read-only bench checklist from TF-01 A. Include model,
firmware, macOS, Chrome, available services, sensor coexistence and
reconnection. Separate observations from unknowns. Do not connect to
hardware, send commands or mark the issue complete.
```

## 7. Test the workflow before trusting it

Use fixtures for GitHub state. These examples check selection, resumption and write safety without opening real issues.

| Fixture | Expected result |
|---|---|
| Fresh backlog | CC-01 is the only eligible ticket |
| CC-01 merged | CC-02 first, followed by CC-04 and CC-07 as alternatives |
| CC-01 and CC-02 merged, equipment unavailable | Skip CC-03 and select CC-04 |
| Same state, CC-04 has a draft | Offer resume. CC-05 stays blocked. CC-07 is available for an explicitly separate task |
| CC-04 closed without merge evidence | Flag inconsistency. Keep CC-05 blocked |
| `4 tickets` with only CC-01 merged, all remaining issues open and unclaimed | Open separate drafts for CC-02, CC-04 and CC-07 in order. Report 3 of 4 and why nothing else qualifies |
| `until blocked` with CC-01, CC-02, CC-04 and CC-05 merged, an existing draft for CC-06, and all other software issues open and unclaimed | Pass over blocked rows and draft CC-07 and CC-23. Report that merging CC-07 unlocks CC-08, CC-09 and CC-16. CC-11 needs both the existing CC-06 draft and the new CC-07 draft to merge |
| `bundle CC-10 CC-09` after CC-07 lands, with CC-09 and CC-10 unstarted | Skip CC-10 because it needs CC-09. Open the CC-09 draft and include both outcomes in the handoff |
| Seed the same range twice | Second pass creates zero issues and preserves edits |
| Push succeeded, PR creation timed out | Look up the branch and PR before retrying. End with one PR |
| Checks pending or skipped | Report the actual state. Never claim a green build |
| Software complete, no hardware evidence | CC-03 and CC-31–34 remain unresolved |

After the first three PRs, look at repeated manual corrections, unnecessary context and missed acceptance checks. Turn repeatable problems into small tests or scripts. Keep the daily prompt short.

## Tool references

- [OpenAI skill structure and invocation](https://developers.openai.com/codex/skills/)
- [GitHub CLI draft PR creation](https://cli.github.com/manual/gh_pr_create) and [PR checks](https://cli.github.com/manual/gh_pr_checks)
- [GitHub issue linking and default-branch behavior](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
