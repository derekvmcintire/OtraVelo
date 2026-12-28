---
name: cc-checkpoint
description: Verify an OtraVelo milestone against its integration scenario and report remaining evidence.
---

**Use for** integration confidence after a group of changes. Run against a named revision, normally the updated default branch. Report pass, fail or deferred for each assertion. Link a failing result to the smallest responsible ticket. Propose follow-up work without opening issues automatically. Never initiate a physical test.

| Checkpoint | What should be demonstrated |
|---|---|
| Session · CC-04–06 | One fake ride with pause, resume, workout completion, free riding and repeated end. Preserve 185 W actual separately from 200 W target. |
| Replay · CC-12 | Import a synthetic FIT, preview, rescale mid-ride, continue freely, export and independently decode. Prior samples stay unchanged. |
| Preparation · through CC-22 | Trim a route, save a workout and reopen it. Verify loop or reverse behavior, route bounds and independent workout duration. |
| Ride and recovery · through CC-30 | Run an offline fake ride, interrupt, recover, reopen history, export and restore into a clean profile. Check desktop controls and visible failures. |
| Equipment and release · CC-03, CC-31–34 | Summarize human evidence, versions, supported configurations, unknowns and downstream file compatibility. A fake-device pass leaves physical compatibility unverified. |

```text
$cc-checkpoint session
Run one deterministic scenario on the default branch. Advance 4 active
seconds, pause for 3 virtual seconds, resume for 6 active seconds, then
ride freely for 5 seconds. Include zero cadence while active. End twice.
Expect 15 active seconds, one result and no target in free riding.
Report only assertion totals, failures and missing evidence.
```
