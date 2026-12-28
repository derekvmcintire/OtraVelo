---
name: cc-review
description: Review the current revision of an OtraVelo ticket pull request and report findings.
---

**Use for** a read-only review before merge. Read the issue, relevant rules, current base-to-head diff, tests and CI status. Identify the head revision. Review observable behavior and missing evidence. Return material findings ordered by severity, with file and line, triggering input, impact and the smallest test that would expose it. Separate blockers, optional suggestions and unverified assumptions. Do not edit files, post a review or approve a PR.

```text
$cc-review CC-09
Independently derive expected replay targets. Check moving zeroes versus
missing power, stopped time, irregular samples and a final partial block.
Check that two 15 s spans at 100 and 200 W yield one 150 W target at the
30 s default. Flag undocumented timing decisions. Skip stylistic comments.
```

```text
$cc-review CC-19
Inspect the 1280 × 720 evidence and test the range handles and exact
inputs. Can a user change scale or averaging and see an estimate from
the wrong source window? Report the shortest reproduction if so.
```
