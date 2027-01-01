# OtraVelo product review 02 brief

**Draft for maintainer review** · One review round covering independent improvements and research.

## User and outcome

An indoor rider can start without an account or a saved profile, see which values drive the simulation, and choose how a ride should feel. They can change the virtual climbing challenge independently of trainer resistance, understand the result before starting, and see it reflected in the ride record.

## Scope

- **Included** — Rider Settings, Ride Setup, terrain and route views, workout editing, History mockups, and verification of remembered devices. Investigate simulation accuracy, route duration estimates, optional accounts and direct imports.
- **Excluded** — Shipping cloud sync, provider integrations, a new estimator or a replacement physics solver as part of discovery. Preserve offline riding, manual backups, file imports and original course data.

## Constraints and prerequisites

- Follow the [engineering standards](../engineering-standards.md). Use synthetic courses, a manual clock and simulated devices for deterministic checks. Review changed screens at 1280 × 720. Verify real trainer behavior separately.
- The [domain model](../cycling-companion-domain-model.md) currently calls the resistance-only setting *Terrain difficulty*. This brief proposes renaming that behavior *Trainer difficulty* and introducing a new simulation setting. Update the model with implementation. Preserve the meaning of existing preferences and historical rides. Document persistent format or trainer safety changes in an ADR.
- Keep measured power, workout targets and trainer requests distinct. Respect device limits and [control acknowledgments](../decisions/0002-simulated-trainer-control.md). Show unavailable or unconfirmed control accurately. Never send a stale command on reconnect.

## Acceptance examples

### Rider settings and ride setup

- **R02-01 · Visible defaults.** With no profile, show the same values used for riding — 75 kg rider, 9 kg road bike, metric units and optional FTP left unset. Changing one field and saving succeeds without entering FTP or ride preferences. Bike weight starts populated. Support rider weight in kg and lb. Switching units and reopening preserves the underlying mass.
- **R02-02 · Ride choices.** Move ride type into Ride Setup alongside the relevant controls. Prefer buttons or toggles and show which options are available for the selected source. Remove both starting-grade readouts. Remove the replay, workout and free ride preference section from Rider Settings. Keep intensity and other ride-specific choices in setup.
- **R02-03 · ERG.** For replay and custom workouts, offer an ERG toggle. On follows power targets. Off requests terrain control. Free rides use terrain without an ERG toggle. Hide trainer difficulty while ERG is on. Keep the ride usable without a controllable trainer and explain when terrain control is unavailable, including a replay without course data. Never show an unsupported mode as active.
- **R02-04 · Replay averaging.** In replay setup, default to 30 seconds. Two upward steps yield 1:00 then 1:30. Stepping down stops at 0:30. Reject typed values below 30 seconds or outside 30-second multiples. Refresh the replay preview and use the selected window for the ride.

### Terrain and trainer difficulty

**R02-05 · Independent sliders.** In Ride Setup, use whole percentages from 0% to 200%, both defaulting to 100%. Explain each effect beside its slider. Terrain difficulty scales signed course grade for virtual motion and elevation changes. Trainer difficulty scales that result only for terrain control. ERG continues to follow its power target.

| Source grade | Terrain | Trainer | Simulated grade | Requested grade before device limits |
|---:|---:|---:|---:|---:|
| +5% | 100% | 100% | +5% | +5% |
| +5% | 200% | 50% | +10% | +5% |
| −5% | 200% | 100% | −10% | −10% |
| +5% | 0% | 100% | 0% | 0% |
| +5% | 100% | 0% | +5% | 0% |
| +5% | 200% | 200% | +10% | +20% |

At identical measured power and starting speed, doubling a climb reduces simulated speed. Changing trainer difficulty alone leaves simulated motion unchanged. A 0% request means flat grade, with no guarantee of zero physical resistance. Keep missing grades distinct from measured flat terrain.

- **R02-06 · Route preview and live terrain.** Show elevation and gain when available. As terrain difficulty changes, redraw the adjusted profile against a faint dashed original on a shared scale. Color the map by adjusted grade. A continuous 10 km climb gaining 500 m previews 0, 500 or 1,000 m gain at 0%, 100% or 200%. Keep coordinates, route length and crop boundaries fixed. Show gaps where elevation is missing.
- **R02-07 · Rider-centered zoom.** Replace the live distance dropdown with + and − buttons. Zoom the map and terrain profile together around the current rider. Keep following the rider as they move, including near route ends.
- **R02-08 · Ride record.** Record both difficulty settings and the simulated elevation actually ridden. Finishing the example climb at 200% terrain and 50% trainer shows 1,000 m of virtual gain over 10 km. Reopening the original at 100% still shows 500 m. Keep earlier records readable. **Open decision** — if terrain can change mid-ride, define how to preserve elevation continuity and record changes without revising earlier samples.

### Workout builder and History

- **R02-09 · Builder layout.** Place Rider FTP below Open workout and Workout name. Remove the interval-count and duration hint while retaining both limits. Remove the redundant watt scale and duplicate unit text. Show the target unit once at workout level.
- **R02-10 · Workout units.** Choose watts or %FTP once for a new workout. All intervals, preview and execution use that choice. At 250 W FTP, 80% resolves to 200 W. Save and reopen without losing the chosen unit. **Open decision** — define conversion versus reinterpretation when changing units, handling absent FTP and editing existing mixed-unit workouts. Never silently rewrite saved targets.
- **R02-11 · Interval order.** Copying the first of three intervals appends its duplicate fourth. Dragging it to second place changes the preview and execution order. Save and reopen to verify order, durations and targets.
- **R02-12 · History totals.** Produce desktop mockups of the ride totals section in the existing History layout. Show populated, empty and incomplete totals with clear units and hierarchy. Review the mockups before implementing the styling.

### Verification and discovery

Each investigation should return evidence, limitations and a recommendation that can be reviewed independently.

- **R02-13 · Known devices.** Check CC-37 and [remembered device behavior](../decisions/0008-device-setup.md) before proposing new work. After reload, reconnect permitted, available, previously selected devices automatically. Verify missing devices, denied permission and explicit disconnect. Preserve role choices without switching power sources. Separate simulated results from CC-31 hardware findings.
- **R02-14 · Simulation accuracy.** Inventory virtual speed and distance tests and build on the [existing review](../virtual-speed-review.md). Compare reproducible flat, climb, descent, launch and coast cases with published models and comparable apps where evidence permits. Identify applicable standards, distinguish numerical checks from field validation, and recommend benchmarks and tolerances.
- **R02-15 · Route duration.** Distinguish an imported ride’s recorded time from a prediction. Compare fixed reference power and mass, rider-selected power and a percentage of FTP using the existing physics. Include missing FTP, missing elevation and adjusted terrain. Recommend labels, assumptions and a fallback before choosing a method.
- **R02-16 · Optional accounts.** Compare IndexedDB plus manual backup with optional Firebase Authentication (email and third-party sign-in) and Firestore for profiles, preferences, routes and rides. Assess recovery, multi-device sync, offline conflicts, guest migration, privacy, storage limits and cost. Demonstrate how a signed-out rider could continue riding and accessing local data offline.
- **R02-17 · Direct imports.** Assess Ride with GPS, Strava and other viable providers separately for rides, routes and workouts. Report API access, authorization, supported data, restrictions, costs and duplicate handling. Establish whether an OtraVelo account is necessary before making it a dependency.

## Decisions and planning readiness

**Ready for planning** — R02-01–07, fixed-setting recording in R02-08, R02-09, new single-unit workouts in R02-10, R02-11, mockups in R02-12 and verification or research in R02-13–17. Use R02-05 as the shared calculation rule for preview, live motion and recording. Zoom and unrelated UI work can proceed independently.

**Blocked for planning**

| Affected work | What resolves it |
|---|---|
| R02-08 live terrain changes | Decide whether terrain is fixed at start or adjustable during a ride. If adjustable, approve continuity and recording rules. |
| R02-10 unit changes and mixed workouts | Approve conversion, missing-FTP and legacy editing behavior. |
| R02-12 History styling | Select a mockup. |
| R02-13 additional device work | Identify gaps against CC-37 and verify relevant browser permissions and hardware capabilities. |
| R02-14–17 product changes | Review each investigation and approve its scope separately. No provider, estimator or model change is selected. |

## Sources

- Maintainer’s second product review and follow-up discussion on ERG and independent difficulty controls.
- [Implementation backlog](../implementation-backlog.md) — CC-09, 14, 18–21, 24, 28–32, 37, 39, 42–45 and 50. Check current issue status during breakdown.
- [Rider settings and snapshots](../decisions/0003-rider-settings.md), [library backup](../decisions/0006-library-backup.md), [offline app shell](../decisions/0007-offline-app-shell.md) and [virtual distance](../decisions/0009-virtual-distance.md).
