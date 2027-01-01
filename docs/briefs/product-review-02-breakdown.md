# Product review 02 · GitHub issue proposal

For maintainer review in [OtraVelo](https://github.com/derekvmcintire/OtraVelo/issues). [Brief](product-review-02.md) · [Backlog context](../implementation-backlog.md) · [Engineering standards](../engineering-standards.md)

## Queue and eligibility

**First new draft — CC-73.** It adds pound entry against existing profiles. Keep [#171](https://github.com/derekvmcintire/OtraVelo/issues/171) for visible defaults and CdA. Its prerequisite #170 is completed. The proposed clarification below can be reviewed independently.

- **CC-73 through CC-88** have no outstanding prerequisites. Start any independently after filing. Prioritize CC-77 and CC-78 alongside the first ticket to unlock the terrain work. Coordinate overlapping edits in setup, Rider Settings and the builder.
- **CC-89** needs CC-77 for scaled grades and CC-78 for the base preview. **CC-90** needs CC-77 for effective settings and simulated motion. Recording does not depend on chart rendering.
- File CC-77 and CC-78 first among those dependencies. Replace each bracketed placeholder below with its GitHub issue number including the hash. Remove the hold notice before filing dependent issues. Start dependent work only after the required issues are completed.
- GitHub snapshot at drafting — eight open issues, all unassigned, no open PRs. Open #164 and #173 touch dashboard layout and backup navigation respectively. Coordinate if active. Manual #31, #32, #33 and #36 carry live-verification labels. Keep release review #34 separate. No hardware completion assumed.
- CC-73–90 are proposed keys following CC-72 in GitHub. Eligibility assumes the current snapshot and available maintainers. Recheck assignments, labels, open PRs and key availability before filing. Apply repository checks to implementation, including changed screens at 1280 × 720 and synthetic devices for ride tests.

## Coverage and decisions

| Brief | Proposed work | Existing scope or decision |
|---|---|---|
| R02-01 | #171, CC-73 | Keep #171 for defaults. Add the clarification below. |
| R02-02 | CC-74 | Extend #115 and #172. |
| R02-03 | CC-76 | Retain #135 safety behavior. Live checks remain #32 and #33. |
| R02-04 | CC-75 | Extend #9 with setup validation. |
| R02-05 | CC-77 | Split the single control from #161 and #172. |
| R02-06 | CC-78, CC-89 | Extend #160 beyond cropping. Separate base preview from adjusted views. |
| R02-07 | CC-79 | Build on #79 and #80. Coordinate with #164. |
| R02-08 | CC-90 | Fixed settings only. Live Terrain changes blocked until continuity and recording rules are approved. |
| R02-09 | CC-80 | Preserve #169 and #174. |
| R02-10 | CC-81 | New workouts only. Populated unit changes and legacy mixed editing blocked on conversion and missing-FTP rules. |
| R02-11 | CC-82 | Extend #71. |
| R02-12 | CC-83 | Refresh #157 and #168. Styling waits for mockup selection. |
| R02-13 | CC-84 | Audit #69. Additional implementation waits for gaps and relevant #31 bench evidence. |
| R02-14 | CC-85 | Extend #170. Model changes need benchmark review. |
| R02-15 | CC-86 | Estimator implementation waits for method and fallback selection. |
| R02-16 | CC-87 | Account and sync implementation waits for an architecture decision. |
| R02-17 | CC-88 | Importer implementation waits for provider and access decisions. |

## Proposed clarification for existing #171

Keep the existing CdA and profile criteria. Add this check for R02-01.

- [ ] On first launch show the simulation defaults of 75 kg rider, 9 kg road bike, metric units and unset optional FTP. Save a single changed field with FTP empty. Reopen and confirm the other defaults remain visible and match the next ride.

## Issue drafts

Use each keyed heading as the title and its four sections as the issue body. References identify requirements in the Product Review 02 brief. Related issues provide context only.

# [CC-73] Enter rider weight in kilograms or pounds

## Outcome

Use the rider’s chosen display unit without changing the mass used by the simulation.

## Dependencies

None.

## Acceptance

- [ ] Switch 75 kg to approximately 165.35 lb and back. Save, reopen and verify the same underlying mass within display precision. Repeated unit changes must not cause drift.
- [ ] Enter a valid pound value, leave FTP blank and save. Reject zero or invalid mass without overwriting the profile. Preserve bike mass and existing settings.

## References

Product Review 02 · R02-01. Related to #171 for initial values. Unit conversion works with an existing profile.

# [CC-74] Group ride type and configuration in Ride Setup

## Outcome

Put compatible ride types beside their setup controls, using buttons or toggles with a visible selection.

## Dependencies

None.

## Acceptance

- [ ] Switch types on a powered route and confirm the chosen source stays selected. On a route without power, free riding remains available and replay cannot start.
- [ ] Remove starting course and trainer grades from preparation. Keep the existing intensity controls, separate session choices and both Routes and Workouts entry paths.

## References

Product Review 02 · R02-02. Extends #115 and #172.

# [CC-75] Set replay averaging in 30-second steps during setup

## Outcome

Move averaging from Rider Settings to replay setup and apply it to the preview and ride.

## Dependencies

None.

## Acceptance

- [ ] Default to 0:30. Two up clicks produce 1:00 and 1:30. Down stops at 0:30. Reject typed 0, 15, 45 and fractional seconds.
- [ ] Compare a minute split equally between 100 and 200 W. At 0:30 show two targets and at 1:00 show one 150 W target. Start with the same blocks.
- [ ] Check a legacy nonconforming setting. Offer a valid choice without rewriting saved source data or blocking unrelated profile saves.

## References

Product Review 02 · R02-04. Extends #9 and #172.

# [CC-76] Use an ERG toggle for replay and custom workouts

## Outcome

Move mode selection out of Rider Settings. Let riders choose target power or terrain in setup.

## Dependencies

None.

## Acceptance

- [ ] From Routes and Workouts, ERG on follows targets and hides trainer difficulty. Off requests terrain. Free rides offer terrain without ERG. Remove empty preference groups after their last control moves.
- [ ] With no grade, unsupported mode or absent trainer, allow uncontrolled riding and explain the limitation. Never claim control until acknowledged.
- [ ] Use fake devices to check rejected commands, lost confirmation and reconnect without stale requests. Preserve existing in-ride safety and release behavior.

## References

Product Review 02 · R02-03. Build on #135 and #172. Live validation stays with #32 and #33.

# [CC-77] Separate simulated terrain from trainer resistance

## Outcome

Give setup two whole-percent sliders from 0 to 200, default 100. Explain that Terrain changes the virtual course and Trainer changes resistance only.

## Dependencies

None.

## Acceptance

- [ ] Multiply signed source grade by Terrain/100 for physics and multiply that result by Trainer/100 only for terrain requests. At 200/50 a +5% climb becomes +10% simulated and +5% requested. At 200/100 a −5% descent becomes −10% for both.
- [ ] Verify 100/100 identity, 0/100 flat simulation, 100/0 flat request and 200/200 requesting +20% on +5% before hardware limits. Keep missing grade unknown. Respect validated limits and surface unconfirmed requests.
- [ ] Replay identical measured power with a manual clock. A steeper climb slows progress. Trainer changes alone leave speed and distance unchanged. Preserve ERG targets, workout time, course length and coordinates.
- [ ] Treat the old difficulty as Trainer, including saved zero. Preserve session choices and existing live resistance adjustment. Keep new Terrain fixed during a ride pending review. Update the domain model and document any storage or safety changes in an ADR.

## References

Product Review 02 · R02-05. Revises #161 and #172. Coordinate with the ERG toggle without requiring it.

# [CC-78] Show route elevation and gain before riding

## Outcome

Expose original course elevation in route preview, including the selected section.

## Dependencies

None.

## Acceptance

- [ ] For a 10 km continuous climb gaining 500 m, show its profile and 500 m gain. Select half a uniform climb and verify 250 m.
- [ ] Use interpolated crop boundaries. Preserve gaps and show unavailable gain for missing elevation. Do not alter imported geometry.

## References

Product Review 02 · R02-06. Reuse the crop profile from #160 and preview from #75.

# [CC-79] Keep the live map and elevation zoom centered on the rider

## Outcome

Replace the distance dropdown with shared + and − controls on routed free rides and workouts.

## Dependencies

None.

## Acceptance

- [ ] Both views follow the same rider and distance window after zooming, near start and finish, and when direction reverses. Bound zoom at both ends.
- [ ] Verify missing geometry and elevation gaps without losing ride controls. Zooming leaves timing, resistance and recorded progress unchanged.

## References

Product Review 02 · R02-07. Extends #79 and #80. Coordinate with open #164 if the chart layout changes.

# [CC-80] Simplify workout builder labels and FTP placement

## Outcome

Show Rider FTP below Open workout and Workout name. Remove duplicate target units and the redundant watt scale.

## Dependencies

None.

## Acceptance

- [ ] Remove the 500-interval and 24-hour hint. Verify validation still rejects 501 intervals or a plan longer than 24 hours.
- [ ] Check a 230 W FTP and an unset FTP. Remove the redundant scale caption and keep one clear unit indication for each target until workout-level selection lands. Preserve 10 W steps.

## References

Product Review 02 · R02-09. Preserve #169 and #174.

# [CC-81] Choose one target unit when creating a workout

## Outcome

Offer watts or %FTP once for the whole new workout, with no per-interval selector.

## Dependencies

None.

## Acceptance

- [ ] Create three intervals in each unit. Save and reopen with the chosen unit and values intact. At 250 W FTP an 80% target previews and runs at 200 W.
- [ ] Preserve the existing FTP gate for new percentage targets and allow watt workouts without FTP. Do not silently convert populated targets or rewrite legacy mixed workouts. Keep their existing editing path pending a decision.

## References

Product Review 02 · R02-10. Extends #71 and #112.

# [CC-82] Append copied intervals and drag intervals into order

## Outcome

Let riders build a sequence by copying an interval to the end and dragging it into place.

## Dependencies

None.

## Acceptance

- [ ] Copy the first of A, B, C to get A, B, C, A′. Drag A′ to second place. Verify the preview, saved order, reopened values and execution match A, A′, B, C.
- [ ] Edit the copy independently. Cancel a drag without losing changes. Reject a copy exceeding either duration or interval limits without altering the plan.

## References

Product Review 02 · R02-11. Extends #71.

# [CC-83] [Design] Refine the History totals panel

## Outcome

Produce reviewable desktop mockups of the current totals panel alongside the ride list.

## Dependencies

None.

## Acceptance

- [ ] Compare the current panel with the previous designs. At 1280 × 720 show populated, empty and partial-distance states, including large yearly totals.
- [ ] Retain Week, Month and Year selection, date range, units, count and active time. Make partial distance distinguishable from zero. Deliver mockups and a recommendation for selection before styling.

## References

Product Review 02 · R02-12. Refresh #157 and #168. Keep #141 calculations.

# [CC-84] Verify remembered-device reconnection and document gaps

## Outcome

Compare current startup behavior with the remembered-device contract and separate simulation evidence from bench work.

## Dependencies

None.

## Acceptance

- [ ] With simulated devices, reload and verify permitted selected identities reconnect and retain manual roles. Exercise absent devices, denied permission, explicit disconnect and multiple power sources.
- [ ] Verify a missing assigned device remains identifiable, no silent substitution occurs and no trainer commands are restored. Report reproducible gaps or evidence of coverage.
- [ ] Map unverified real-browser cases to the existing bench issue. Record permission and hardware unknowns separately. No live exercise is required to finish this audit.

## References

Product Review 02 · R02-13. Review #69 and docs/decisions/0008-device-setup.md. Bench work stays in #31 and #36.

# [CC-85] Compare virtual speed tests with published models and other apps

## Outcome

Extend the physics review with a reproducible evidence table and recommended tolerances.

## Dependencies

None.

## Acceptance

- [ ] Inventory tests and reproduce flat, climb, descent, launch and coast cases at documented power, mass, grade, presets and time steps. Include missing power versus zero.
- [ ] Cite published models, applicable standards and verifiable app comparisons. State where assumptions or evidence prevent a comparison. Distinguish numerical consistency from field calibration.
- [ ] Recommend thresholds and further experiments, including launch sensitivity. No solver change.

## References

Product Review 02 · R02-14. Build on #170 and docs/virtual-speed-review.md.

# [CC-86] Evaluate route duration estimates and recorded-time labels

## Outcome

Recommend a prediction method and presentation that distinguishes imported duration from an estimate.

## Dependencies

None.

## Acceptance

- [ ] Compare a 60 kg rider at 150 W, rider-selected power and a percentage of FTP on the same synthetic courses using the existing physics. Document bike mass and other assumptions.
- [ ] Compare flat, climbing and scaled terrain cases. Explain missing FTP, elevation gaps and absent recorded time. Propose labels, fallback rules and uncertainty with sample outputs. No estimator implementation.

## References

Product Review 02 · R02-15. Use #170 as a baseline. Scaled grades can be supplied as fixtures.

# [CC-87] Compare optional Firebase accounts with local storage and backups

## Outcome

Evaluate email and third-party sign-in with Firebase Authentication and Firestore against the current IndexedDB and manual backup workflow.

## Dependencies

None.

## Acceptance

- [ ] Compare profiles, preferences, routes, source files and rides for recovery, multi-device sync, conflicts, limits, cost, privacy and guest migration. Cite assumptions and sources.
- [ ] Walk through a signed-out offline ride, reopening local history, reconnecting after conflicting edits and restoring a manual backup. Recommend a scope or retaining local storage. No service provisioning or data upload.

## References

Product Review 02 · R02-16. Review #29, #30 and ADRs 0006–0007.

# [CC-88] Assess direct ride, route and workout imports by provider

## Outcome

Produce a feasibility matrix for Ride with GPS, Strava and other viable providers.

## Dependencies

None.

## Acceptance

- [ ] For each object type and provider, cite API support, authorization, approval restrictions, costs and available data. Distinguish unavailable from unverified capabilities.
- [ ] Describe duplicate imports, revoked access and retaining file import. Establish whether an OtraVelo account is necessary. Recommend a first integration or deferral without connecting accounts.

## References

Product Review 02 · R02-17. Evaluate independently of cloud storage.

# [CC-89] Redraw the course profile and map for adjusted terrain

## Outcome

Show the simulated hills in setup and live views while preserving the original course as a visual reference.

## Dependencies

**Held for issue numbers.** Depends on: [CC-77], [CC-78]

## Acceptance

- [ ] On a 10 km climb gaining 500 m, move Terrain through 0%, 100% and 200%. Show 0, 500 and 1,000 m gain. Draw a faint dashed original and adjusted line on a shared scale that makes changes visible.
- [ ] Recolor map segments by adjusted signed grade. Verify descents, missing elevation, unchanged coordinates and crop boundaries. Trainer-only changes leave both charts unchanged.

## References

Product Review 02 · R02-06. Use the same grade calculation as virtual motion.

# [CC-90] Record both difficulty settings and the virtual ascent ridden

## Outcome

Preserve ride settings and show simulated elevation gain for the portion actually ridden.

## Dependencies

**Held for issue numbers.** Depends on: [CC-77]

## Acceptance

- [ ] Complete a uniform 10 km, 500 m climb at 200% Terrain and 50% Trainer. Reopen the ride and verify both settings and 1,000 m virtual gain. Ending halfway gives 500 m. The original still gains 500 m.
- [ ] Check descents, missing elevation, interrupted recovery and backup round-trip. Keep older rides readable without fabricating settings or gain. Preserve historical samples and document format changes in an ADR.
- [ ] Cover fixed settings here. Do not retroactively rescale a ride or introduce live Terrain changes.

## References

Product Review 02 · R02-08. Preserve #136 and docs/decisions/0009-virtual-distance.md.
