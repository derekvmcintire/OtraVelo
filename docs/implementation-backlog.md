# Cycling Companion · MVP backlog

Start with **CC-01**. Each row is one proposed ticket. Treat TF references as sections of the technical feasibility plan. Read its requirement IDs in the MVP requirements and the indicated pages of the 13-screen PDF. Use the engineering standards for shared checks. Follow the first unfinished row with satisfied dependencies, skipping unavailable equipment. Check GitHub for current issue and PR status.

“After” lists ticket numbers. “Bench” requires local hardware. “Live” requires a separate, explicitly initiated trainer test. Use a manual clock and fake devices everywhere else. Keep output to a summary plus relevant failures. Never wait through a simulated ride.

## 1. Prove a short session works

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-01 | — | Bootstrap one strict TypeScript project. Provide reproducible install, test, typecheck, lint and build commands. Verify lint catches a forbidden domain-to-UI import with a temporary example. | PLT-02, standards |
| CC-02 | 01 | Build a read-only Chrome diagnostic page. Require an explicit device selection. Report available services, permissions and connection state. Test cancellation and verify zero trainer-control writes. | PLT-01, DEV-01, TF-01 A |
| CC-03 | 02 | **Bench.** Record actual KICKR model, firmware, macOS and Chrome versions. Check browser-visible services and manual reconnect without riding. Record capability gaps. Cycling sensor coexistence is tracked in [#36](https://github.com/derekvmcintire/OtraVelo/issues/36). | DEV-01, DEV-07, TF-01 A |
| CC-04 | 01 | Add a manual clock and fake device adapter. Script power, disconnects and delayed/rejected acknowledgments. Replaying the same inputs gives identical events with no hardware or network access. | DEV-08, TF-01 B |
| CC-05 | 04 | Implement start, manual pause/resume and manual end. A ten-second workout followed by five seconds of free riding records 15 active seconds. Paused time is excluded. Zero cadence alone never pauses. | SES-01, SES-02, SES-03, SES-04, SES-05, PWR-09 |
| CC-06 | 05 | Capture a session in memory. Preserve selected power, optional channels, timestamps and planned targets separately. A simulated 200 W target with a 185 W reading records 185 W. Ending twice produces one result. | REC-01, REC-03, DEV-03 |

**Checkpoint:** Run CC-04 through CC-06 in one local test. No physical trainer is required.

## 2. Replay one imported ride

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-07 | 01 | Decode a synthetic FIT activity locally. Preserve bytes and distinguish power, GPS, elevation and timing capabilities. Reject a corrupt file cleanly. Compare records with an independent decoder. | IMP-01, IMP-02, IMP-03, IMP-05, TF-02 |
| CC-08 | 07 | Parse GPX tracks with and without elevation. Keep segment gaps explicit. A valid course without power offers free riding and disables replay. | IMP-01, IMP-04, IMP-05 |
| CC-09 | 07 | Generate timed replay blocks. Default to 30 seconds. Two 15-second blocks at 100 and 200 W average 150 W. Test stops, moving zeroes, gaps, irregular samples and a final partial block. Document timing choices. | PWR-01, PWR-02, PWR-03, PWR-04, TF-03 |
| CC-10 | 09 | Share preview and recorded metric calculations. An hour at 200 W with 250 W FTP gives AP and NP of 200 W, IF 0.80 and TSS 64. Test a variable trace, rescaling and missing FTP. | PWR-05, PWR-06, TF-03 |
| CC-11 | 06, 07 | Encode the recorded session as a virtual cycling FIT activity. Independently verify records, timer events, lap/session totals and missing readings. Use the new session timestamps. | REC-05, REC-06, TF-02 |
| CC-12 | 06, 09, 10, 11 | Connect the replay path in one automated test. Import a short FIT, preview scaled targets, change intensity mid-ride, finish freely and decode the export. Earlier observations and targets remain unchanged. | PWR-07, PWR-08, PWR-09, REC-05 |

**Checkpoint:** One automated import-to-export journey passes with synthetic telemetry. This demonstrates the data path before the full UI is built.

## 3. Prepare routes and workouts

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-13 | 08 | Add one original or licensed default course and distance-indexed route sections. Validate geometry and elevation, smooth grade and handle duplicate points. Recalculate closure for a cropped loop. | IMP-06, TER-03, TER-10, TF-04 |
| CC-14 | 13 | Calculate virtual speed from measured power, mass and bike presets. Check flat, climb, descent, coasting and finite values near rest against documented reference cases. | TER-04, SET-03, SET-04, TF-04 |
| CC-15 | 05, 11, 14 | Advance from the selected start. Loop closed sections and reverse open sections, flipping grade and retaining overshoot. Verify continuous exported coordinates, rising cumulative distance and an independent workout clock. | TER-02, TER-09, TER-10, TER-11, SES-01, REC-06 |
| CC-16 | 07 | Persist original files and versioned route/workout definitions locally. Reopen after reload. Validate rename, delete and failed writes without corrupting dependent records. | LIB-01, LIB-02, DAT-02, DAT-05, TF-05 |
| CC-17 | 16 | Save one rider and bike profile, all six bike types, FTP, weights, units and last-used preparation preferences. Changing FTP leaves past sessions intact. | SET-01, SET-02, SET-03, SET-04, SET-05, SET-06 · p13 |
| CC-18 | 13, 16 | Build the library shell, Routes tab and ride-type chooser. The default route works on first launch. Import, preview and select compatible ride types. Preserve context on return. | UI-01, LIB-01, IMP-04, IMP-06 · pp1, 4 |
| CC-19 | 12, 17, 18 | Add range handles and exact inputs to replay preparation. Selection, averaging and scale refresh the correct source window, trace and estimates. Save without overwriting the original. | LIB-02, LIB-03, PWR-05, PWR-06, PWR-10, TER-07 · p5 |
| CC-20 | 10, 17 | Build and save ordered intervals. Add, edit, copy, reorder and delete. At 250 W FTP, 88% resolves to 220 W. An FTP change affects percentage targets only. A single interval works. | WKB-01, WKB-02, WKB-03, WKB-05, WKB-06 · p8 |
| CC-21 | 19, 20 | Add Workouts and custom preparation. Custom plans accept the default or a saved course. Replays retain their source. Trimming a custom course leaves its interval durations intact. | WKB-04, LIB-04, LIB-05 · pp2, 6 |
| CC-22 | 15, 19 | Build separate free ride preparation. Show distance and gain without a workout. A 10% grade at 50% difficulty requests 5% feel while the simulation still uses 10%. | TER-06, TER-07, TER-08 · p7 |

## 4. Ride, record and recover

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-23 | 05 | Implement the single trainer coordinator against the fake adapter. Test ERG, terrain, manual and uncontrolled modes, rejected switches and stale acknowledgments. On workout completion release ERG, retain other modes and keep recording. | DEV-04, DEV-05, DEV-09, DEV-10, TER-05 |
| CC-24 | 18, 23 | Build Devices with simulated pairing and independent role selection. Test power-only start, unavailable modes, optional HR loss and reconnection. Never silently swap power sources. | DEV-01, DEV-02, DEV-06, DEV-07, DEV-08 · p12 |
| CC-25 | 21, 22, 24 | Connect both dashboards to one session. Verify time and distance cursors advance independently, terrain zoom works, targets remain visible outside ERG, and workout completion opens free riding. | UI-02, UI-03, UI-04, UI-05, UI-09, PWR-08, TER-01 · pp9–10 |
| CC-26 | 25 | Wire persistent controls and keyboard shortcuts. Show the active adjustment. Verify pause, intensity, difficulty, resistance, mode switching and manual end at 1280 × 720. Ignore shortcuts in inputs. | UI-06, UI-07, UI-08, SES-05 · pp9–10 |
| CC-27 | 06, 16 | Journal samples, checkpoints and events. Interrupt a short session, reopen and recover its durable portion. Test failed storage and repeated finalization. Record observed loss against the chosen checkpoint policy. | REC-01, REC-02, REC-03, DAT-05, TF-05 |
| CC-28 | 26, 27 | Connect History and Summary. Export completed and recovered rides. Verify actual metrics, no target after workout completion, visible save failure and successful retry without duplication. | REC-02, REC-03, REC-04, REC-05 · pp3, 11 |
| CC-29 | 17, 27 | Back up and restore one versioned file in a clean profile. Verify original bytes, saved definitions, history and settings. Reject corrupt data before modifying the existing library. | DAT-03, DAT-04 · p13 |
| CC-30 | 28, 29 | Test offline restart after setup. Use a clean profile for a second install. Complete an offline fake ride, reopen history and export. Document free installation and any permission requirements. | DAT-01, PLT-03, PLT-04 |

## 5. Verify real equipment separately

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-31 | 03, 24 | **Bench.** Connect supported read-only device roles to the browser adapter. Verify connection states, denied access and explicit reconnect. Defer any unavailable telemetry and identify the platform decision. | PLT-01, DEV-01, DEV-02, DEV-07 |
| CC-32 | 23, 31 | **Live.** Validate bounded command handling, mode transitions, release, pause, failure and reconnect against the actual trainer. Record confirmed versus unknown states. Leave unverified controls disabled. | DEV-04, DEV-05, DEV-08, DEV-09, DEV-10, TER-05, TF-01 C |
| CC-33 | 26, 32 | **Live.** Validate external ERG power matching, lag and sensor loss under load. Verify ERG release at completion, power-only riding and a separately initiated reliability check. Document unsupported configurations. | DEV-03, DEV-06, DEV-09, TF-01 C |
| CC-34 | 30, 33 | Review the supported configuration for release. Confirm an authorized sample opens in the intended downstream tool, reconcile remaining feasibility findings, and list tested versions and limitations. | REC-05, PLT-01, PLT-03, TF-02 |

## 6. Refine devices and the desktop UI

Use simulated devices for these tickets. [Desktop UI alignment #66](https://github.com/derekvmcintire/OtraVelo/issues/66) tracks the screen reviews. The page numbers below refer to the [desktop wireframes PDF](cycling-companion-desktop-wireframes-complete.pdf). Review the rendered page before implementing each screen. Capture the before and after layouts in Chrome at 1280 × 720 when available and record any agreed deviations in the issue. CC-36 and CC-39 cover pages 12 and 8 as part of their functional work. The equipment and release dependencies in section 5 still apply to that work.

**When browser checks are unavailable.** A missing browser, denied local server or unavailable screenshots do not block implementation, draft PRs or the next ticket. Reuse a confirmed environment limitation across the run. Run focused and affected integration tests, typecheck, lint and build. Link the mock page in the draft and list deferred checks with steps and expected results. Capture the base and branch at review time when possible. Leave unverified criteria unchecked. A reproduced product failure still needs a fix. Keep unrelated tickets moving.

**Scheduling.** Keep changes scoped to each screen, especially shared library and dashboard files. Review changes to CC-47 and CC-48 together for consistency. CC-37 requires CC-36 on main. Bench, Live and release verification remain separate.

**Checkpoint (2026-12-29).** CC-36 and CC-39–50 landed in PRs #89–#101. The maintainer reported successful post-merge simulated-device testing and accepted the batch. Exact browser captures and individual manual checks were not separately reported. CC-35 and CC-38 were already completed. CC-37 ([#69](https://github.com/derekvmcintire/OtraVelo/issues/69)) is the remaining section 6 ticket and is ready to implement with simulation. Section 5 and [#36](https://github.com/derekvmcintire/OtraVelo/issues/36) still require physical equipment verification. Check GitHub for current status.

| Ticket | After | Deliverable and acceptance check | References |
|---|---|---|---|
| CC-35 | 24, 28 | Keep simulated devices connected between rides and across navigation. Pair and assign devices, finish a ride, review it in History, then start a second free ride without pairing again. Cover in-app navigation and explicit disconnect. | DEV-01, DEV-02, DEV-07, [#67](https://github.com/derekvmcintire/OtraVelo/issues/67) |
| CC-36 | 35 | Make Devices available throughout the app in a persistent control and expandable panel. Preserve the current screen, edits and active ride when opening it. Verify preparation prompts and the layout at 1280 × 720. | DEV-01, DEV-02 · p12, [#68](https://github.com/derekvmcintire/OtraVelo/issues/68) |
| CC-37 | 35, 36 | Suggest unambiguous device roles, allow overrides, and restore assignments and permitted reconnections after reload. Cover missing devices and explicit disconnect without silently switching power sources. | DEV-02, DEV-07, [#69](https://github.com/derekvmcintire/OtraVelo/issues/69) |
| CC-38 | 15, 25 | Show the selected course and rider position during the ride alongside elevation. Verify selected start, trimmed sections, loops, reversals, missing GPS and offline rendering. CC-47 and CC-48 cover dashboard placement. | TER-01, TER-02, TER-09, TER-10, [#70](https://github.com/derekvmcintire/OtraVelo/issues/70) |
| CC-39 | 20, 21 | Make custom workouts easier to build and edit. Verify three intervals, live preview, inline validation, failed-save recovery and reopening with watts and percentage targets intact. | WKB-01, WKB-02, WKB-03, WKB-05 · p8, [#71](https://github.com/derekvmcintire/OtraVelo/issues/71) |
| CC-40 | 18 | Align the Routes library with the approved mock. Verify the route list, selected-route detail, and access to import and ride actions. | UI-01, LIB-01 · p1, [#72](https://github.com/derekvmcintire/OtraVelo/issues/72) |
| CC-41 | 21 | Align the Workouts library with the approved mock. Verify browsing saved workouts and reaching creation and preparation. | UI-01, LIB-02, LIB-04 · p2, [#73](https://github.com/derekvmcintire/OtraVelo/issues/73) |
| CC-42 | 28 | Align History with the approved mock. Verify ride rows, status, selection and access to completed and recoverable rides. | REC-02, REC-04 · p3, [#74](https://github.com/derekvmcintire/OtraVelo/issues/74) |
| CC-43 | 18 | Align the route preview and ride-type chooser with the approved mock. Verify the default course and compatible options for a course without power. | UI-01, IMP-04, IMP-06 · p4, [#75](https://github.com/derekvmcintire/OtraVelo/issues/75) |
| CC-44 | 19 | Align Replay Preparation with the approved mock. Verify range controls, exact inputs, target preview, estimates and saving. | LIB-02, LIB-03, PWR-05, PWR-06 · p5, [#76](https://github.com/derekvmcintire/OtraVelo/issues/76) |
| CC-45 | 21 | Align Custom Workout Preparation with the approved mock. Verify course selection, workout preview and start controls. | WKB-04, LIB-04 · p6, [#77](https://github.com/derekvmcintire/OtraVelo/issues/77) |
| CC-46 | 22 | Align Free Ride Preparation with the approved mock. Verify course selection, distance, gain and difficulty controls. | TER-06, TER-07, TER-08 · p7, [#78](https://github.com/derekvmcintire/OtraVelo/issues/78) |
| CC-47 | 25, 26, 38 | Give the live route the main left panel, with elevation and the workout timeline beneath it, metrics to the right, and shared ride controls across the bottom. Verify target and actual values, interval progress and workout completion. Coordinate the layout with CC-48. | UI-02, UI-03, UI-06, UI-07, UI-08 · p9, [#79](https://github.com/derekvmcintire/OtraVelo/issues/79) |
| CC-48 | 26, 38 | Give the live route the main left panel, with elevation beneath it, terrain metrics to the right, and shared ride controls across the bottom. Verify rider position, missing GPS and elevation zoom in this layout. Coordinate shared elements with CC-47. | UI-04, UI-05, UI-06, TER-01 · p10, [#80](https://github.com/derekvmcintire/OtraVelo/issues/80) |
| CC-49 | 28 | Align Ride Summary with the approved mock. Verify metrics, save state, retry and FIT export. | REC-03, REC-04, REC-05 · p11, [#81](https://github.com/derekvmcintire/OtraVelo/issues/81) |
| CC-50 | 17, 29 | Align Rider Settings with the approved mock. Verify profile, bike, units and accessible backup controls. | SET-01 through SET-06, DAT-03, DAT-04 · p13, [#82](https://github.com/derekvmcintire/OtraVelo/issues/82) |

**Scope limits.** LIB-05, PWR-10 and WKB-06 keep individual workout/route sharing, dedicated warm-up insertion and nested repeat editing out of the MVP. The sample data in the PDF is illustrative. Use independently checked fixtures for numerical assertions.

**Handoff.** Record the ticket ID, checks run and unresolved issues in the change summary. Keep detailed telemetry local. A blocked equipment test stays open while independent work proceeds.
