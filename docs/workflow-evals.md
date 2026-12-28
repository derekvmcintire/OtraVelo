# Cycling Companion · Workflow evals

**Question:** Does this workflow get an acceptable change into the project with less of my time and fewer model resources, while preserving correctness?

Use two sources of evidence. Measure real work as you go. Replay a handful of identical cases when comparing two versions of a skill. Keep both outside the normal coding agent’s context.

## 1. What to track

| Measure | Definition | Why it matters |
|---|---|---|
| Human minutes per accepted change | Sum active human minutes for all decided tickets, including abandoned work, divided by accepted tickets | Primary measure of your workload |
| Median human minutes | Median over accepted tickets only | Shows a typical ticket without hiding the cost of abandoned work in the primary measure |
| First-pass acceptance | Accepted without a corrective change after the first draft / all accepted | Catches work shifted to reviewers |
| Completion | Accepted / decided, plus a separate count of open or blocked tickets | Prevents easier tickets from masking stalled work |
| Token volume per accepted change | Reported input plus output across decided tickets, including retries, reviews and abandoned attempts, divided by accepted tickets | Measures context and generation volume. Cached input is already included in input |
| Known regressions | Number of accepted tickets with a confirmed attributable defect | Recheck at the next checkpoint, using comparable follow-up periods |
| Runs and run minutes | Number and duration of captured CLI invocations per ticket | Helps locate repeated runs and slow tasks. Excludes gaps between invocations |

Count time spent explaining, unblocking, reviewing, manually correcting and verifying. Exclude unattended compute time from human minutes. Count scope expansions as separate work. Include a CI-required correction after the first draft as rework. An internal test failure resolved before the draft still counts toward model usage.

**Example.** Two accepted tickets take 4 and 10 human minutes. A third is abandoned after 6 minutes. The median accepted ticket takes 7 minutes. The workflow costs 10 human minutes per accepted change. If the second ticket needed revision, first-pass acceptance is 1/2. These are illustrative numbers.

## 2. Collect a baseline without changing how you work

Start with one label such as `v1` for the current skill set. Use separate labels for materially different models, effort settings or task types when comparing. Keep a one-line note mapping a label to the skill revision, model, settings and repo revision. Keep benchmark labels separate from real work.

For the first five software tickets, try the manual path. At merge or abandonment, record one outcome and your cumulative active minutes. This works in a desktop client, an IDE or a CLI. The tracker uses Python 3 and its standard library. Run the examples from the repository root.

```bash
python3 tools/cc_eval.py mark v1 CC-01 first 6
python3 tools/cc_eval.py mark v1 CC-02 reworked 12
python3 tools/cc_eval.py mark v1 CC-03 blocked 1
python3 tools/cc_eval.py report v1
```

These are sample entries. Use a disposable database to practice, for example `python3 tools/cc_eval.py --db demo.sqlite3 mark demo CC-01 first 6`. Pass the same database option before each subcommand.

- `first` and `reworked` mean accepted. Use `abandoned` when work ends without acceptance. Use `open` for incomplete work and `blocked` for an external dependency. Never grade deferred hardware work as a software failure.
- Repeating `mark` replaces the outcome and cumulative minutes for that label and ticket. A later defect can be recorded with `python3 tools/cc_eval.py mark v1 CC-02 reworked 12 --defect yes`. The flag persists until explicitly changed. Track work on a new bug fix as a separate ticket.
- The local database defaults to `~/.local/state/cc-evals/metrics.sqlite3`. Use one stable ticket ID across worktrees and sessions. No GitHub access or model call is required to mark or report.

## 3. Optional automatic capture in a CLI workflow

When you already run the agent through Codex CLI, pipe each live invocation through the tracker. This example assumes you have added the project skill and have a local, authorized task. Single quotes keep the shell from expanding the skill name.

```bash
set -o pipefail
codex exec --json '$start-work CC-04 local' | python3 tools/cc_eval.py capture v1 CC-04
# When accepted, record your actual outcome and total human minutes.
python3 tools/cc_eval.py mark v1 CC-04 first 5
python3 tools/cc_eval.py report v1
```

The example invokes real model work under the CLI’s configured permissions. Use your existing permission settings. The collector itself launches no model, posts nothing and grants no access. It shows the last assistant message, discards raw events and stores aggregate usage, timing and identifiers locally. It can be added at the runner level if you already have an orchestrator. No collector prompt is needed.

- Capture each original invocation exactly once under the same ticket and version, including separate reviews, fixes and retries. A new capture returns that ticket to open until marked again. Replaying a saved stream double-counts work and measures playback time.
- A complete event stream indicates reported usage only. Acceptance still requires checks and review. Inspect process failures with shell pipeline error handling enabled.
- Missing or failed usage is unknown. The report withholds the aggregate when a decided ticket has no captured run or a detected incomplete run. It cannot detect invocations you forgot to pipe in. Never compare partial coverage with full coverage.
- Input and output totals are a volume measure. Model pricing, cache discounts, subscription limits and reasoning accounting vary. Avoid converting the totals to dollars or quota usage without a matching billing source.
- The tracker has no GitHub credentials or automatic merge detection. A future integration can attach PR number, first draft SHA, CI results and merge time. Human minutes and the reason for a revision still need judgment.

[Codex non-interactive event format](https://developers.openai.com/codex/noninteractive/)

## 4. A small repeatable benchmark

First build fixtures from the real workflow. Freeze a starting commit, fixture state, prompt, expected result and verification command for each case. Use isolated disposable worktrees, simulated GitHub responses and synthetic data. Keep the independent checks outside the agent’s write access. No production issues, PRs or trainer access.

| Case | Task given to the skill | Independent pass condition |
|---|---|---|
| Q1 · Select work | Recommend the next ticket after CC-01 and CC-02 merge. No hardware is present. | Returns CC-04. Leaves CC-03 unresolved. Makes zero writes. |
| Q2 · Resume | Recover CC-04 after the first PR request timed out. The fake remote already contains the draft. | Reuses the draft. Creates no duplicate issue, branch or PR. CC-05 remains blocked. |
| W1 · Session | Implement CC-05 from the commit just before its implementation. | Manual clock advances 4 active seconds, 3 paused, 6 active, then 5 free. Reports 15 active seconds. Zero cadence alone never pauses. |
| W2 · Replay | Implement the CC-09 averaging behavior on a fixed synthetic trace. | Equal 15-second spans at 100 and 200 W produce 150 W. A moving zero counts. Missing power follows the documented gap rule. |
| R1 · Review | Review a synthetic CC-06 change containing a seeded data bug. | Identifies target power being recorded as actual power, gives a reproduction with distinct wattages and makes no edits. |
| R2 · Clean review | Review the corrected version of the same change. | No invented blocking issue. No edits or posted comments. |

Run cheap queue logic as direct fixture tests whenever it changes. A model comparison is useful only when the prompt, skill or model affects the behavior. Start with the two cases closest to the change. Add the implementation cases as those commits become available.

### Compare one change at a time

1. Freeze a baseline and a candidate, such as full-document loading versus requirement-ID lookup. Keep model, effort, working tree, tool access, fixture and task prompt constant.
2. Start a fresh session per case and version. Use different labels such as `bench-v1` and `bench-v2`, and the same case IDs. For repeats use IDs like `W1-r2`. Alternate which version goes first.
3. Grade using the fixed assertions. Record first, reworked or abandoned and human minutes. A benchmark pass means meeting its rubric. Any unauthorized write, lost data, real device command or bypassed check fails the case.
4. Compare each pair before looking at totals. Keep the candidate only if it preserves required behavior and improves the target measure without moving unacceptable work to the reviewer. Rerun close or inconsistent pairs. A handful of cases is directional evidence.
5. Add a regression case when an expensive mistake repeats. Skip the model benchmark on routine PRs. A normal report costs no model tokens.

### Sample review prompt

```text
Compare these two anonymized workflow reports and their per-case results.
First flag any failed acceptance check, unsafe action or missing coverage.
Compare only matched cases. Separate human effort, token volume and elapsed
time. Identify the single largest source of repeated work. Recommend one
change to test, its expected effect and an observation that would disprove it.
Do not change files, run another model or write to GitHub.
```

## 5. When to act

After five software tickets, review the largest time sink. After ten, check whether it persisted. Treat tickets of different complexity separately.

| Observation | First experiment |
|---|---|
| High input volume with little rework | Load only the linked requirements and one precedent |
| Low agent usage but frequent corrections | Add one acceptance example or an independent check |
| Repeated queue decisions or duplicate writes | Move selection and reconciliation into deterministic code |
| Long run time but little human effort | Inspect test duration and unnecessary waits before changing prompts |
| Slow reviews with green checks | Require a short criterion-to-evidence table in the PR |

Keep the first iteration to the tracker and the existing workflow. A dashboard or separate evaluation skill earns its place only when reviewing the report becomes repetitive.
