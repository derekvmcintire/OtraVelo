# Cycling Trainer Companion — Proposed Domain Model

**Status:** Proposed conceptual entities and invariants. This is not a finalized database schema, transport protocol, or externally exposed API.  
**Companion:** Architecture specification, MVP requirements and user experience specification.  
**Principle:** Separate original observations, derived route/workout definitions and a rider's actual session.

## 1. Entity relationships

```mermaid
flowchart LR
  File[Original FIT / GPX file]
  Import[Imported activity and capabilities]
  Route[Route version]
  Section[Route section]
  Replay[Replay workout version]
  Custom[Custom workout version]
  Profile[Rider / bike profile]
  Plan[Prepared ride plan snapshot]
  Session[Ride session]
  Recorded[Recorded activity]
  File --> Import
  File --> Route
  Route --> Section
  Import --> Replay
  Section --> Plan
  Replay --> Plan
  Custom --> Plan
  Profile --> Plan
  Plan --> Session
  Session --> Recorded
```

A GPX can provide a route without recorded sensor activity. A FIT with no usable GPS can provide a replay without a course; built-in course fallback is proposed and is not a fabricated source observation. A custom workout may be applied to the built-in or any selected saved course. An imported replay may only use its own source course/section (or approved built-in fallback), not a different imported source route in MVP.

## 2. Common values and provenance

Use explicit units in type names/fields. Candidate internal representation: SI for distance, elevation, speed and weight; watts for power; milliseconds for duration/timestamp; grade ratio (0.10 = 10%); degrees for WGS84 coordinate latitude/longitude; percent for intensity scale. Convert at UI, file and device boundaries. A monotonic reading is not a UTC timestamp.

- IDs: stable opaque identifiers assigned once. Persist derivation version and format/schema version where relevant.
- Missing values: explicit unavailable/null with validity/source metadata where needed, never hidden numeric sentinels.
- Observation time: source timestamp when available, observed/received monotonic time and session-relative elapsed time as appropriate. Define synchronization and gap rules through feasibility.
- Numeric bounds: reject non-finite values and invalid coordinates/durations, normalize documented units. Physical bounds, trainer limits and supported rates require validation.
- Provenance: distinguish imported observation, real sensor measurement, simulated course value, planned target and derived predicted/actual metric. Do not report simulated GPS as measured outdoor GPS.
- Immutable definition versions and profile snapshot for historical calculations. Display names may change without rewriting source or actual activity facts.

## 3. Source and import entities

| Entity | Proposed fields | Responsibilities / invariants |
|---|---|---|
| SourceFile | id, name, type (FIT/GPX), byte blob reference, importedAt, optional checksum, format metadata | Retain original bytes unchanged; checksum may support duplicate detection |
| ImportedActivity | id, sourceFileId, canonical records, events, source summary, capabilities, diagnostics, decodeVersion | Immutable observations; power/GPS/elevation/time capabilities independently determined |
| ImportedRecord | source timestamp, distance, optional lat/lon/elevation, power/cadence/HR/speed, validity flags | Optional data remains distinct from zero |
| ImportedEvent | timestamp, event type, timer/start/stop details where available | Interpret active time with documented rules; retain source events |
| ImportCapabilities | validPower, validCourseGeometry, validElevation, validTiming, warnings | Informed UI mode availability; no hidden fallback or invented observations |

GPX import may omit activity-specific observations and produce a route directly from source geometry. File parser mapping and malformed-input behavior are adapter responsibilities. Import diagnostics distinguish unsupported, absent, malformed and incomplete channels.

## 4. Routes and sections

| Entity | Proposed fields | Invariants |
|---|---|---|
| Route | id, version, sourceFileId or built-in provenance, name, ordered points, derived length/elevation statistics, derivationVersion | Distance-indexed course; immutable geometry version |
| RoutePoint | cumulativeDistanceM, lat/lon if valid, altitudeM if valid, optional source-time reference | Nondecreasing distance; handle duplicates/gaps during preprocessing |
| RouteSection | id/version, routeId/version, startDistanceM, endDistanceM, selected geometry or reference, isClosed/closure policy result | Start < end; inside course extent; loop detection considers selected geometry |
| RouteCursor | offsetAlongSectionM, direction, traversal count, cumulativeDistanceM, cumulativeAscentM, virtual speed/motion state | Starts at selected beginning; no jump at endpoint; repeated route contributes cumulative totals |

Route identity is separate from a rider's position. A section represents a range on a route—not a mutable copied course that overwrites the source. Direction may reverse at endpoint; absolute cumulative session distance always increases during virtual motion, while route-coordinate offset decreases. On a closed selection, wrap continuously. The closure tolerance is a validated, versioned route-processing rule.

Route processing version 1 indexes each continuous segment by horizontal great-circle distance. Consecutive coincident points share one distance entry and keep the first known elevation. Sections use distance offsets on that index and interpolate their endpoints, taking the shortest longitude change across the antimeridian. A selection is closed when its endpoint gap is at most 10 m and at most 10% of its selected length.

A closed section with distinct endpoints includes the short connecting segment in each ridden lap. Open sections reverse at each endpoint. FIT record positions follow the ridden direction and distance stays cumulative across wraps and reversals.

Grade is elevation change over a 30 m window centered at the sample and clipped to the source segment. An elevation gap anywhere in that window yields an unknown grade. Juniper Loop is the original synthetic built-in course.

Free-ride preparation previews one continuous selected segment. Elevation gain sums positive changes between its interpolated endpoints and is unavailable across missing elevation. Terrain scales signed source grade for virtual motion. Trainer scales that simulated grade for terrain commands, subject to trainer limits. Setup uses whole percentages from 0 to 200 and defaults to 100. Terrain stays fixed during the ride. The stored difficulty remains the initial Trainer percentage. A missing source grade stays unknown.

## 5. Workouts and prescriptions

| Entity | Proposed fields | Invariants |
|---|---|---|
| Workout | id/version, name, type (replay/custom), intervals or validated derivation, optional source references | Time-based definition; does not itself control trainer |
| ReplayDefinition | sourceActivityId, associated section, source time coverage, averaging duration, stopped-time rule, derivationVersion | Generated from source power; no alternate imported route association in MVP |
| WorkoutInterval | order/ID, durationMs, target value, target unit (W / % FTP) | Positive valid duration; supported target bounds; order defines timing |
| ResolvedWorkout | definition version, FTP snapshot, initial scale, resolved intervals, duration, planned metrics, algorithm versions | One session-specific plan; watt/% FTP conversions reproducible |
| WorkoutCursor | status (none/active/complete), active elapsed workout time, interval index, in-interval time, current targetScale | Time advances only while ride active; complete flag does not complete ride session |
| IntensityChange | timestamp/active offset, previous and new scale, effective remaining interval/targets | Affects only current/future targets; previous actual observations unchanged |

Replay uses successive 30-second blocks by default and retains the true duration of the final partial block. Source coverage runs from the first record timestamp to the last, with no extrapolation past the end. Timestamps must be ordered and present. At a duplicate timestamp, the last record supplies the following interval.

FIT timer transitions remove stopped time at the event timestamps. A fresh record with zero speed and no positive cadence or power also marks stopped time. Missing speed alone cannot establish a stop, and a moving zero-watt observation counts. A record applies forward until the next record or for at most five seconds. Timer transitions clear any held power, so a restart between records waits for fresh data. Missing or stale power keeps its active time but contributes no weight to the block average. A block with no usable power has an unavailable target. A block with partial coverage uses the duration-weighted mean of its usable power.

Preview metrics use the generated block durations and targets after scaling. Recorded metrics use selected power on the active ride timeline. The five-second hold for recorded power is reduced by the observation age at capture. The caller supplies the ride's FTP snapshot for recorded metrics.

Both paths use duration-weighted average power (AP) over covered time. Normalized power (NP) is the fourth root of the mean fourth power of complete 30-second rolling means, using time-weighted one-second bins. Missing power restarts the rolling window. NP is unavailable without a full window. Intensity factor (IF) is NP divided by FTP, and training stress score (TSS) is covered hours × IF² × 100. IF and TSS are unavailable without NP and a positive FTP.

A single custom interval is sufficient for a constant target. Preserve percentages in saved definitions, resolving them against the active-session FTP. Recalculate plan preview when preparation settings change; actual historical metrics use the session's recorded data and FTP snapshot.

## 6. Rider, devices and configuration

| Entity | Proposed fields | Invariants |
|---|---|---|
| RiderProfile | id, FTP W, rider mass kg, display-unit preference | Single local profile initially; validate required values |
| BikeProfile | type (road/TT/mountain/gravel/track/fat), mass kg, physics preset version | Single bike; document preset assumptions without implying measured drag |
| RidePreferences | last-used mode-specific scale, averaging, gradient difficulty, control mode, configurable defaults | Separate replay/autopreset values to avoid overwriting unrelated mode settings |
| DeviceDescriptor | local ID/handle, label, capability flags, protocol/adapter type | Platform handle may not be portable; capability does not guarantee command success |
| DeviceRoles | trainer, selected power source, optional HR/cadence source | Power source independent of trainer control; optional roles may be unassigned |
| ConnectionState | per-device status, freshness, actual/unknown status, last error | No stale data labeled live; no implicit source substitution |
| ControlState | requestedMode, acknowledgedMode, control ownership/status, relevant requested target, acknowledged target if available, failure/pending status | Distinguish requested from actual state; one active command owner |
| TrainerCapabilities | supported modes/ranges/telemetry, device-specific constraints | Derived from actual observations/validated adapters, not merely equipment name |

Additional hardware identifiers and Bluetooth credentials/permissions are not assumed to be portable in a backup.

## 7. Ride preparation and session

| Entity | Proposed fields |
|---|---|
| RidePlan | selected route/section version, optional workout version, rider/bike physics snapshot, effective selected device roles, initial trainer control, scale/difficulty settings, algorithm/preset versions |
| Session | sessionId, plan snapshot, lifecycle, UTC start, active elapsed, route cursor, workout cursor, trainer control state, telemetry validity, recording state |
| TelemetryObservation | received event time, timestamp, device/source, channel, value/validity; events can arrive independently |
| RecordedSample | sessionId, active/wall offset, actual selected power, optional HR/cadence, simulated speed/distance/position/elevation, control metadata/target if applicable, provenance |
| SessionEvent | time, type, reason, small structured payload: start, pause/resume, control acknowledgment/failure, connection change, intensity adjustment, route reversal/loop, workout completion, end |
| SessionCheckpoint | sessionId, journal position, last durable time, recording status, relevant summary/provenance |
| RecordedActivity | activityId, source sessionId, plan snapshot or stable reference, start/end, completion/recovery status, recorded data/chunks, actual metrics, algorithm versions |

Preserve planned targets separately from measured actual power. No activity record is created by merely importing an original ride unless it is classified as imported source data; the local history consists of sessions recorded by this app.

During a ride, a manual lap closes at the current active time and the next lap begins at that boundary. Lap averages weight fresh measured power by covered active time, including zero watts. Ending the ride closes the final partial lap. Manual lap feedback is session-local.

The recorder captures a UTC anchor at ride start and uses monotonic offsets for subsequent samples and timer events. FIT export uses the recording timeline at whole-second precision. It writes one virtual cycling lap and session, with separate elapsed and active timer totals at millisecond precision. Missing sensor readings remain missing, and planned targets stay in the session record. Export requires at least one recorded sample.

### Session lifecycle

```mermaid
stateDiagram-v2
  [*] --> Preparing
  Preparing --> Active: validated start
  Active --> Paused: manual pause
  Paused --> Active: manual resume
  Active --> Active: workout complete / endpoint / mode change
  Active --> Finalizing: manual end
  Paused --> Finalizing: manual end
  Finalizing --> Completed: durable save
  Finalizing --> RecoveryNeeded: save interrupted or failed
  Active --> RecoveryNeeded: interrupted application
  Paused --> RecoveryNeeded: interrupted application
  RecoveryNeeded --> Recovered: recover saved portion
  Completed --> [*]
  Recovered --> [*]
```

Model hardware connection failure as a separate condition, not a normal terminal session lifecycle transition. A validated fallback may suspend control/virtual advancement and mark invalid data; whether active time continues or requires rider action is a technical and UX decision. Do not silently fabricate values or reapply unexpected commands. Manual pause/resume is the normal user-driven lifecycle, not automatic pausing due to zero cadence.

### Virtual motion

Each step takes the previous virtual speed, elapsed time up to 1 s, measured power, signed route grade, rider mass, bike mass and bike type. Split longer intervals at simulation and input boundaries. The model uses 97% drivetrain efficiency, still air at 1.225 kg/m³ and gravity at 9.80665 m/s². Grade is rise over run, so `θ = atan(gradeRatio)`. The combined mass `m` includes both rider and bike. Preset version 1 uses illustrative coefficients for bike, tires and riding position. Entered masses are independent of the preset.

| Bike type | Drag area (m²) | Rolling resistance ratio |
|---|---:|---:|
| Road | 0.32 | 0.004 |
| TT | 0.25 | 0.004 |
| Mountain | 0.50 | 0.010 |
| Gravel | 0.40 | 0.007 |
| Track | 0.28 | 0.003 |
| Fat | 0.55 | 0.015 |

For starting speed `u`, solve for ending speed `v` using the implicit force balance below. `Δt` is in seconds, `P` is measured watts, `η` is drivetrain efficiency, `ρ` is air density, `Crr` is rolling resistance ratio and `CdA` is drag area.

```text
R = m g (sin θ + Crr cos θ)
D = ρ CdA / 2
v (v − u + Δt (R + D v²) / m) = Δt η P / m
distance = Δt (u + v) / 2
```

The step solves for the positive speed when forward motion is possible and otherwise returns zero speed. With zero power, a descent can accelerate the rider if gravity exceeds rolling resistance. Evaluating the force balance at the ending speed and solving without dividing by speed keeps launch and coasting stable near rest. The distance uses the mean of the starting and ending speeds as a step approximation. Missing measured power returns `missing-measured-power` for a positive-duration step. An actual zero-watt reading allows coasting. The caller supplies a finite grade and owns the policy for unavailable grade or power.

Reference cases use a 1 s step, 75 kg rider and 8 kg road bike unless specified. The positive speeds were checked by solving the cubic independently with Newton's method and applying the distance equation. The near-stop case uses the zero floor.

| Case | Start (m/s) | Power (W) | Grade | End (m/s) | Distance (m) |
|---|---:|---:|---:|---:|---:|
| Flat | 8 | 200 | 0% | 8.094785873 | 8.047392936 |
| Climb | 8 | 200 | +6% | 7.548584031 | 7.774292015 |
| Descent | 8 | 200 | −6% | 8.642268526 | 8.321134263 |
| Flat coast | 8 | 0 | 0% | 7.816494753 | 7.908247377 |
| Downhill coast from rest | 0 | 0 | −6% | 0.547478747 | 0.273739374 |
| Powered uphill start | 0 | 200 | +6% | 1.245887418 | 0.622943709 |
| Heavier bike on a climb (18 kg bike) | 8 | 200 | +6% | 7.530964414 | 7.765482207 |
| TT bike on flat | 8 | 200 | 0% | 8.126554652 | 8.063277326 |
| Near stop | 0.0000000001 | 0 | 0% | 0 | 0.00000000005 |

### Key orthogonal state rules

1. Workout complete changes workout status, not session lifecycle. The user continues riding freely.
2. If ERG was active at completion, release automatic control and enter uncontrolled ride after validated safe transition; preserve terrain/manual/uncontrolled if already active.
3. Course endpoint changes direction or traversal count, not active workout time or session lifecycle.
4. Trainer mode change does not reset workout cursor, route cursor or recording identity.
5. Session time, workout time and route distance are independent; manual pause freezes active progression.
6. At the end, transition to finalizing, relinquish control using validated semantics and persist the ride. If finalization fails, retain the recoverable journal.
7. Recovery produces an explicitly incomplete recorded activity, not an automatically resumed trainer session.

## 8. Pure transitions and virtual time

The proposed core interface is conceptually `next = transition(state, event, explicitTimeDelta)`; it returns updated state and requested effects without running them. Exact types/signatures are engineering design work.

Test harnesses inject a manual clock and fake device observations and acknowledgments. Advancing 30 minutes means processing the needed numerical and event steps as ordinary code, not waiting 30 minutes or asking an agent to respond to every tick. Prefer tiny tests for individual transitions, and use extended virtual simulations only when a requirement warrants them.

An explicit state-transition and telemetry pipeline makes simulated testing and real hardware use share the same deterministic behavior. Real trainer control remains a distinct, validated adapter path and is never used in default simulated tests.

## 9. Persistence mapping decisions to finalize

- Source files/decoded canonical streams and named derived definitions may have distinct storage lifecycles; enforce referential integrity or keep snapshots sufficient to preserve saved sessions.
- Session snapshots retain FTP and physics preset values/versions. Editing rider profile or saved workout cannot retroactively change historical recorded outcomes.
- Prefer compact time-series chunks over a mutable giant ride object; partition by session and record ordering. Choose specific representation after data-volume and recovery tests.
- Define sequence IDs, idempotent finalization, valid backup versions/checksums and migration rules.
- Define duplicate imports, rename/delete semantics and preserving depended-on sources/sections. Ask for confirmation for destructive operations.
- Backup stores local definitions, source bytes, activities and preferences; device pairing permissions may need reacquisition.
- No exact IndexedDB schema, SQL schema or remote database is specified here.

## 10. Review and next decisions

Before coding, convert the domain invariants into deterministic fixture tests and settle the remaining ADRs from the architecture and technical feasibility plan. Important unknowns are timestamp gaps, source range mapping, elevation/closure rules, physics presets, power-matching safeguards, telemetry freshness, control release semantics, record persistence and exported virtual activity representation.

Future multiplayer participant state should be a new projection of route/session state (route version, direction, offset, speed and timestamp), not a dependency of the MVP session or a reason to move trainer control to a server.
