# OtraVelo

OtraVelo is a local-first cycling trainer companion targeting Chrome on macOS. The proposed MVP lets riders prepare courses and workouts, ride with a connected trainer, and record sessions locally.

## Project guide

- [Proposed architecture](docs/cycling-companion-architecture.md) and [proposed domain model](docs/cycling-companion-domain-model.md)
- [Engineering standards](docs/engineering-standards.md) and [contributor instructions](AGENTS.md)
- [Implementation backlog](docs/implementation-backlog.md) and [execution workflow](docs/execution-workflow.md)
- [Optional workflow evaluation](docs/workflow-evals.md) using the [local Python tracker](tools/cc_eval.py)

The backlog references four pending inputs: the MVP requirements, UX specification, technical feasibility plan, and 13-screen desktop wireframe PDF.

## Local development

Use Node 22.23.1 and its bundled npm. With nvm installed, run `nvm install` from the repository root to select the pinned version.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite in Chrome. The route library opens with Juniper Loop. Import a local FIT or GPX file to preview its course and choose a compatible ride type. Open Workouts to prepare a custom workout on Juniper Loop or a saved course, or to reopen a saved power replay. To start a simulated ride, open Devices from the library, pair a simulated power source, and assign it to Power source. Return to a prepared free ride, custom workout, or power replay and select Start. The Workout and Terrain views share the same ride. Use Distance zoom to inspect the terrain, and keep riding after the workout completes. Both dashboards share ride controls. Space pauses or resumes, and +/− changes the displayed adjustment by five percentage points. Workout intensity scales the prepared targets, terrain difficulty scales trainer grade feel, and manual resistance adjusts the simulated trainer. End the ride to open its summary, download a FIT file, or return to preparation.
History lists completed rides and unfinished checkpoints. Recover an unfinished ride after closing its original tab to open the saved portion as a summary and download a FIT file. If the final save fails, keep the summary open and select Retry save.

Open Bluetooth diagnostics from the library navigation. Select a device in Chrome to grant access and inspect the connection and supported services. The list covers six standard services: Fitness Machine, Cycling Power, Cycling Speed and Cadence, Heart Rate, Device Information, and Battery. Disconnect ends the connection and keeps the last service results visible.

## Verification

Run these commands from the repository root. Pull requests use the same checks after a clean install.

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

The build writes the static application to `dist/`. ESLint enforces source-layer boundaries, including the prohibition on domain modules importing UI code.
