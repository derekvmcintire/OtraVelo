# OtraVelo

OtraVelo is a local-first cycling trainer companion targeting Chrome on macOS. The proposed MVP lets riders prepare courses and workouts, ride with a connected trainer, and record sessions locally.

## Project guide

- [Proposed architecture](docs/cycling-companion-architecture.md) and [proposed domain model](docs/cycling-companion-domain-model.md)
- [Engineering standards](docs/engineering-standards.md) and [contributor instructions](AGENTS.md)
- [Implementation backlog](docs/implementation-backlog.md)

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

## Install and use offline

OtraVelo installs locally in Chrome on macOS without a paid service or an OtraVelo account. Use the pinned Node version above. Run `npm ci` while connected if dependencies are not already installed, then build and start the local preview.

```sh
npm run build
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

1. Open [the local preview](http://127.0.0.1:4173/) in a regular Chrome profile. Wait for **Available offline** in the library header.
2. In Chrome, select **More** → **Cast, save, and share** → **Install page as app**. The install option may also appear in the address bar. [Chrome web app installation guide](https://support.google.com/chrome/answer/9658361)
3. Close the app and reopen OtraVelo from Chrome’s apps list or macOS. With offline setup complete, the app can reopen after the preview server stops. Pair a simulated power source in Devices, finish a ride, then open its summary in History and download a FIT file.

Use the same Chrome profile and local URL so the app can find its cache and IndexedDB library. A separate Chrome profile needs its own setup and starts with an empty library. Allow site data for the local address. Clearing it removes the offline copy and local ride data, so export FIT files or a library backup before clearing it. If Chrome cannot keep the offline cache, keep the local preview running to open the app without internet access. Simulated rides require no Bluetooth permission. Chrome asks for device access if you choose a real device in Bluetooth diagnostics.

For updates, rebuild and start the preview at the same URL. Open OtraVelo while the server is running, then close its windows and tabs so Chrome can activate the new offline build.

## Verification

Run these commands from the repository root. Pull requests use the same checks after a clean install.

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

The build writes the static application to `dist/`. ESLint enforces source-layer boundaries, including the prohibition on domain modules importing UI code.

To verify the installed app in Chrome, build first and run `node tools/check-offline.mjs`. It uses two temporary profiles and a local preview server. Set `OTRAVELO_CHROME_PATH` if Chrome is installed outside its standard macOS path.

## Crop Route

Drag Start and Finish or enter distances in your preferred units. Free rides and custom workouts use the selected course section. Power replay maps distance to elapsed time between FIT records and updates the power estimates. If the distance counter resets, lacks endpoints or shows no travel, select elapsed seconds instead. The preview scales the selection to the GPS track length. Cropping leaves the imported file unchanged.
The elevation profile shows the full course with the selection highlighted. Gaps indicate missing elevation. Gain is unavailable if the selection includes missing elevation.

## Workout limits

A workout or selected replay window can span up to 24 hours. Each interval or averaging period can last up to 12 hours. The builder supports 500 editable intervals, including fractional minutes. Replays support 10,000 blocks, counting a final partial block. The estimate uses the whole selected window before removing pauses. Increase the averaging time or shorten the window to reduce the count.

These limits bound chart size and per-second power calculations. They also apply to saved definitions and backup restores. An unsupported backup leaves the current library intact.

## Ride setup preferences

Power Replay and Custom Workout have separate power scales. Terrain difficulty is shared across preparation screens. Changes, including zero, stay in memory while you navigate Routes, Workouts and History and start additional rides. Reloading the library, opening a new tab or leaving the library page starts a fresh session. The initial values come from existing rider preferences, or 100% when unset.

A saved replay starts at its recorded scale unless you have chosen a replay scale this session. Changing that scale uses the original FIT window. For older replays without a window, the stored blocks are the 100% baseline. Setup changes leave the saved definitions and source files untouched.
