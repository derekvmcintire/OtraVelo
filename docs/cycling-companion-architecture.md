# Cycling Trainer Companion — Proposed Architecture

**Status:** Proposed architecture, conditional on the technical feasibility plan. No production code or hardware test is implied.  
**Scope:** Local-first desktop web application, initially macOS/Chrome; extensible to desktop packaging, other platforms and multiplayer.  
**References:** MVP requirements, user experience specification, technical feasibility plan, complete desktop wireframes.  
**New constraint:** Automated simulations must not wait for real-world ride duration or require repeated agent interaction. Use virtual time and concise, bounded test output.

## 1. Architectural approach

Use a **modular monolith with a functional core and imperative shell**. There is one application, one shared set of deterministic domain calculations, and no required cloud service. Organize by domain responsibility with small, explicit boundaries.

Provisional stack:

| Concern | Candidate | Rationale / confirmation |
|---|---|---|
| Language | TypeScript, strict | Explicit domain values, one language across core/UI/adapters |
| UI | React + Vite | Familiar web workflow; validates desktop layouts rapidly |
| Charts | SVG where appropriate; Canvas if profiling warrants it | Route/elevation/power graphics, no 3D engine |
| Bluetooth | Web Bluetooth BLE, FTMS and standard sensor services where supported | Conditional on actual KICKR/sensor results; isolate adapter |
| File parsing | Browser-compatible FIT SDK, focused GPX XML parser | Validate current API, license, import/export behavior per feasibility plan |
| Persistence | IndexedDB behind a repository interface | Confirm durability, origin/offline behavior and backup |
| Unit/integration tests | Vitest, deterministic fake devices and manual clock | Fast ordinary program execution |
| Browser/UI tests | Playwright against fake devices | No hardware or wall-clock ride requirement |
| Application distribution | Local browser or installable offline web application first | Validate offline behavior; Electron/native adapter optional later |

The stack is a candidate, not a substitute for observed feasibility. A port/adapter is justified by an actual environment boundary, not by an abstract desire for a generic plugin system.

### Logical diagram

```mermaid
flowchart TD
    UI[React screens and view models]
    App[Application orchestration and use cases]
    Core[Deterministic domain and session core]
    Ports[Explicit IO ports owned by application]
    BLE[Web Bluetooth adapter]
    Fake[Simulated device adapter]
    Files[FIT / GPX adapter]
    Storage[IndexedDB / backup adapter]
    Clock[Real or virtual clock]
    UI --> App
    App --> Core
    App --> Ports
    BLE --> Ports
    Fake --> Ports
    Files --> Ports
    Storage --> Ports
    Clock --> Ports
```

**Dependency direction:** UI and environment adapters depend inward on application contracts and domain types. The domain has no knowledge of React, Bluetooth browser APIs, databases, wall-clock timers, file dialogs, real sensor APIs, logs or remote services. The application is responsible for coordinating side effects. A composition root injects actual implementations.

## 2. Module responsibilities

| Module | Owns | Does not own |
|---|---|---|
| Domain shared | Unit-safe values, IDs, time/range validation, typed errors | IO or platform capabilities |
| Activities / routes | Canonical input records, range extraction, geometry/elevation, direction/loop processing | FIT byte decoding or map display |
| Workouts | Replay target generation, ordered interval builder, W/% FTP resolution and scaling | Trainer commands or rendering |
| Metrics | Average power, rolling metrics, NP/IF/TSS, validity and summary functions | UI formatting or persistence |
| Physics | Force/power-balance model, stepwise virtual speed and distance, bike presets | BLE control or actual trainer timing |
| Session core | Lifecycle transitions, route cursor, workout cursor, combined state and intents | Side-effect execution |
| Application | Import, library, preparation, start/stop, recording, recovery, device management, backup use cases | Rendering and protocol parsing |
| Devices adapter | Discover/connect/listen, decode standard service telemetry, capability-specific commands/results, safe release | Workout generation, physics, historical FTP |
| Files adapter | FIT/GPX decoding/encoding, bytes, schema mapping, validation | Domain selection, target scaling |
| Storage adapter | Transactions, durable journal, repositories, file blobs, backup | Business rules and derived metric policies |
| UI | Layout, view model, interaction, permission invocation, status/feedback | Authoritative simulation state or direct trainer command writes |

Domain functionality should be exported through a few well-defined public APIs. Avoid a global service locator, generic event bus, shared mutable cross-module state, speculative microservices or plugin infrastructure.

## 3. Proposed repository organization

```text
src/
  domain/
    common/
    activity/
    route/
    workout/
    metrics/
    physics/
    session/
  application/
    ports/
    library/
    ride/
    devices/
    recovery/
    backup/
  adapters/
    bluetooth/
    simulated-device/
    fit/
    gpx/
    persistence/
    clock/
  ui/
    screens/
    components/
    view-models/
  bootstrap/
  main.tsx
tests/
  fixtures/
  unit/
  integration/
  browser/
spikes/
  hardware-readonly/
  file-formats/
  metrics/
  physics/
  persistence/
docs/
  decisions/
```

Use a single source package initially. Add subdirectories or separate packages only when their content or platform reuse justifies the boundary. Production and simulated adapters share narrowly defined contracts, not implementation code that could accidentally send real commands. The structure is a suggestion, not a requirement to create empty folders.

## 4. Domain model overview

Keep original imported file, imported observations, derived route, derived workout, attempt and recorded result separate. Mutable library names and profile settings are not the authoritative history of a completed session.

```mermaid
erDiagram
  SOURCE_FILE ||--o| IMPORTED_ACTIVITY : decodes_to
  SOURCE_FILE o|--o{ ROUTE : derives
  IMPORTED_ACTIVITY o|--o{ WORKOUT : generates
  ROUTE ||--o{ ROUTE_SECTION : defines
  ROUTE_SECTION ||--o{ RIDE_PLAN : selected_for
  WORKOUT o|--o{ RIDE_PLAN : optional_in
  RIDE_PLAN ||--o{ SESSION : snapshots_into
  SESSION ||--o{ TELEMETRY_RECORD : collects
  SESSION ||--o{ SESSION_EVENT : records
  SESSION ||--o| RECORDED_ACTIVITY : finalizes
  RIDER_PROFILE ||--o{ RIDE_PLAN : supplies_settings
  DEVICE o|--o{ TELEMETRY_RECORD : source
```

Relations describe concepts; implement as simple TypeScript types plus storage records. See the companion domain model for proposed fields, invariants and lifecycle distinctions.

## 5. Application ports (proposed)

Prefer explicit use-case-oriented ports over generic CRUD abstractions. Actual TypeScript signatures will be defined after protocol/data feasibility.

| Port | Responsibilities and boundaries |
|---|---|
| Clock | Real monotonic elapsed time and wall-clock timestamp; injected manual/virtual clock for tests. Never infer elapsed time from render count. |
| Device discovery and telemetry | User-initiated device selection, capability discovery, connection state, timestamped sensor events and source identity. No session semantics. |
| Trainer control | Request/release control, select supported mode, set bounded target/grade/resistance, return actual acknowledgment/error/status. Only the application control coordinator may call it during a real session. |
| Activity file codec | Decode authorized local bytes into normalized observations + diagnostics; encode recorded activities as FIT after validation. |
| Library repository | Save and retrieve source blobs, imported observations, route/workout definitions and settings with integrity/version checks. |
| Ride journal | Append telemetry and significant events, checkpoint/flush; enumerate recoverable interrupted recordings; finalize idempotently. |
| Backup/restore | Serialize validated versioned data and restore transactionally. |
| Observability | Structured, bounded diagnostics with selective sampling and no sensitive raw ride/person data by default. |

Application use cases are the only entry points that execute workflow side effects. UI sends explicit commands and reads a projected state. Browser permission requests must originate from the proper user interaction; the UI invokes the adapter through an application entry point that preserves that requirement.

## 6. Session engine and timing

This is the core of the product. Maintain independent state for:

- Lifecycle: prepared, active, paused, finalizing, completed/recovered or failed-to-finalize.
- Route: selected start/end, current offset, direction, loop count, cumulative virtual distance/ascent and motion state.
- Workout: optional resolved plan, active elapsed workout time, interval cursor, current and remaining target scale, complete flag.
- Trainer control: requested mode, acknowledged mode, ownership/availability, pending control request, error.
- Telemetry: latest valid values by source, freshness, observation timestamps and selected roles.
- Recording: active journal and checkpoint state.

The domain core accepts explicit current state, input events and time delta, and returns next state plus declarative effects. It does not directly read a global time source or execute an IO effect. A session coordinator serializes state-changing input events and owns dispatch, scheduling, hardware acknowledgment, journaling and controlled shutdown.

### Proposed single-step data flow

1. Adapter receives timestamped device observations and connectivity/control events.
2. Application validates input, source selection, freshness and session identity; enqueue relevant domain events.
3. Session state advances from explicit elapsed time and valid observations. Active time drives the workout; measured power and route physics drive distance.
4. Domain returns state, metric updates and requested effects (e.g., desired next trainer target or record event).
5. Application sends only the permitted validated command through the active trainer adapter, gets acknowledgment or failure and reconciles state. Do not issue conflicting commands or pretend an unacknowledged mode is active.
6. Persist telemetry and meaningful events through the journal at a validated cadence; update the UI projection independently.

Avoid using React renders, a component timer or BLE callback arrival counts as the authoritative ride clock. UI refresh frequency may differ from simulation, sensor arrival, command and recording rates. Exact rates and permitted time-step sizes must be set by validation. A smooth route dot can interpolate presentation without changing canonical session state.

### Clock semantics

Four separate notions:

| Clock/value | Meaning |
|---|---|
| Wall time (UTC) | Actual event/activity timestamps and provenance |
| Monotonic elapsed | Scheduling and measurement intervals, robust to system clock changes |
| Active ride time | Accumulated session time excluding explicit manual pauses |
| Workout active time | Active time spent following the planned workout; freezes at completion, independent of route progress |

Virtual distance is not a clock. It advances only from the deterministic physics calculation using valid measured power and route state. Manual pause freezes active ride/workout progress and virtual advancement. A stopped rider is not an automatic pause. Derive or detect excessive scheduling gaps; do not replay missed real hardware commands in a burst after sleep/reconnect.

## 7. Trainer control safety boundary

Control policy is separated from the workout generator, physics and UI. An application coordinator owns exclusive control intent for an active session and validates capability/range, connection, telemetry freshness and mode transition. Hardware adapters encode transport/protocol commands and report outcomes, not product mode semantics.

Requirements:

- No commands during read-only discovery or tests that use the simulated adapter.
- Explicit control acquisition before writes; one active controller/command sequence. Commands must be capability-checked and bounded with validated limits.
- Separate desired target from confirmed trainer state. Mode switches are acknowledged or explicitly report unknown/error state.
- External meter selection drives measured power for session/physics and bounded power matching when ERG is active. The actual feedback algorithm, cadence/latency, anti-windup or other safeguards and command rate require real-device validation.
- At workout completion, release ERG control and enter uncontrolled free riding; maintain terrain/manual/uncontrolled if already active. Never retain an expired target as an implicit free-ride target.
- On pause, disconnect, invalid telemetry, shutdown, command failure or end, follow a validated release/fallback policy. Do not promise release when hardware transport cannot confirm it; surface unknown state and offer supported recovery.
- Avoid an unexpected automatic reacquisition or target application following reconnect.
- No automatic trainer control implementation is deemed safe or compatible until tested with actual equipment.

Model device capability and mode availability independently of product features, so a traditional trainer with power meter can use the same session engine without an FTMS implementation.

## 8. Storage and offline behavior

IndexedDB is a provisional adapter. Store imported original bytes independently of canonical records, and version derived routes/workouts. Use stable IDs and source references; persist a session's resolved plan and profile snapshot. Do not overwrite previous completed metrics because settings or a derivation algorithm changes.

Candidate data collections: source files, imported activities, route versions/sections, workout versions, rider/device preferences, session headers, telemetry chunks, significant session events, checkpoints, finalized recordings and summary indexes. Determine actual storage schema in a persistence ADR. Do not create a separate database engine merely for these collections.

Keep activity recording durable with append/checkpoint operations rather than rewriting the entire ride on every sensor update. Commit related changes transactionally. Bound in-memory buffers. Finalization should safely recover/retry without duplicate recorded activities. If unexpected interruption occurs, recover recorded portion as a partial activity; full resumption not required.

Single-file backup is a versioned package with integrity validation and references sufficient to reconstruct source, library, history and settings. Validate before destructive changes; restore atomically where reasonable. Browser Bluetooth permission need not transfer. App shell and assets must be usable offline after initial setup, with stable origin/storage and a documented fallback for storage limitations.

## 9. Fast simulation and test execution budget (explicit user constraint)

A fake device is a deterministic input generator, not an AI agent, remote service or real-time trainer emulator. Tests drive the core directly. The **default simulation must never wait for the simulated ride's wall-clock duration**.

### Two complementary execution paths

| Test path | Behavior |
|---|---|
| Core/session integration | Inject a manual clock; explicitly advance time or process scripted trace steps in ordinary code; no sleeps. |
| UI browser smoke | Use the fake adapter and an advance-time hook controlled by a test harness; verify relevant screen states without riding or waiting. |

The real browser/hardware scheduler and test harness must invoke the same core transitions. For numerical integration, split virtual time into validated simulation steps or jump to exact next event when mathematically safe; do not replace a long ride with a single giant delta that skips interval changes, endpoint transitions or physics. A 30-minute fixture at one-second steps is only 1,800 steps; this should be cheap in memory. Never involve the LLM per sample.

### Test design

- Default unit tests: small synthetic fixtures and short event sequences; use the shortest virtual scenario that proves the requirement.
- A few extended virtual scenarios may be necessary for recording, checkpoint and route-loop behavior, but execute as fast as practical without real-time delay.
- Do not wait 30 minutes to test a 30-minute ride. Tests should not call real timer sleeps to emulate workout duration, and the agent must not poll or interact with each simulated tick.
- Keep test data in memory or compact deterministic generators. Use bounded telemetry batches for persistence tests; don't write a separate huge log per sample.
- Use fixed seeds and explicit clocks; failure reproducible with a small input trace.
- Test only selected cases during incremental work; run the full deterministic suite at meaningful checkpoints.
- Keep default output to concise pass/fail summaries, failed assertion details and optional small trace excerpts. Suppress routine telemetry, command spam and repetitive logs; store verbose diagnostics locally only when requested for debugging.
- Do not call any model API, real Bluetooth adapter or network service from automated simulation. Test runners run independently of the coding assistant.
- Add a timeout for each virtual test and report execution time. Proposed initial targets: simple unit/integration cases under one second, long virtual core scenarios a few seconds, normal local suite under roughly 30 seconds. Measure and adjust with evidence rather than making these benchmark claims.
- Actual hardware reliability and under-load tests may require real time, but run separately and only when deliberately initiated. No long live test is a routine dependency of CI or development.

### Example virtual scenario (illustrative pseudocode)

```ts
const harness = createHarness({ clock: manualClock(), devices: simulatedDevices() });
harness.start({ route: shortOpenCourse, workout: tenSecondWorkload });
harness.setPower(200);
harness.advanceBy(10_000); // simulated milliseconds; returns after processing steps, not sleeping
expect(harness.state.workout.status).toBe("complete");
expect(harness.state.lifecycle).toBe("active");
expect(harness.state.control.requestedMode).toBe("uncontrolled");
harness.advanceBy(5_000);
harness.end();
expect(harness.recordedActivity.activeDurationMs).toBe(15_000);
```

The example uses a very short scenario to prove completion and continued recording. Neither the time values nor mock API signatures prescribe a final implementation.

## 10. Testing layers and acceptance gates

| Layer | What to prove |
|---|---|
| Domain unit | Known metrics, intervals, range and route traversal, physics stability, session transitions, invalid inputs |
| Contract | Fake and real adapter interfaces agree on capabilities and event/acknowledgment semantics; codec repository contracts |
| Integration | State and side-effect ordering, simulated hardware failure, import → prepare → ride → finalize, journal recovery |
| Browser | Navigation, screen states, keyboard controls, mode-specific controls, no-scroll desktop, errors using fake data/devices |
| Hardware (opt-in) | Real trainer discovery/control/power matching/reconnection and release; longer reliability test deliberately executed |
| Downstream export (opt-in) | FIT output parsed and opened in actual downstream target tooling, with user authorized data |

CI MUST NOT require physical equipment, credentials, remote service or wall-clock ride duration. Simulated adapter and test data must be isolated from actual hardware and personal files. The technical feasibility plan contains the real-device pass/fail decisions.

## 11. Expansion boundaries (not MVP implementation)

- Multiplayer can later synchronize a small, serializable participant state (route version, route position/direction, speed, session timestamp and state) over a network adapter. Keep local physics, trainer control and recording local; no multiplayer server today.
- Ghost riders can consume recorded activity and route-relative progression without changing trainer logic.
- Video playback may bind to route progress and video metadata independently of control.
- Additional platforms can keep TypeScript core and change UI/clock/device/storage adapters as justified.
- New file formats map to the canonical import model rather than duplicating the workout engine.

Do not create unused network services, universal plugin APIs, accounts, migrations for non-existent remote schema or competitive racing validation.

## 12. Outstanding ADRs and decision gates

| ADR topic | Current candidate / decision pending |
|---|---|
| Platform and device transport | Web BLE, subject to KICKR proof of concept |
| FIT/GPX codecs | Official/candidate SDK and GPX decoder after license/fixture review |
| Units and timing conventions | Explicit units; finalize edge cases and sampling policies |
| Metrics definitions | Document reference conventions and missing/short trace policy |
| Physics and route data | Model equations, presets, elevation smoothing, closure tolerance and numerical integration |
| Trainer state and safety | Protocol acknowledgments, limits, release/reconnect and external power matching |
| Recording persistence | IndexedDB, journal/backup schema, recovery policy, migration and offline caching |
| Testing and execution | Virtual time and simulated devices are required; propose thresholds and benchmark them |

The core and simulator may be designed before real hardware testing, conditional on the feasibility plan. Do not freeze physical control behavior or declare end-to-end hardware compatibility without evidence. Generate implementation tickets after architecture/domain review; the first production slice should be small and testable.
