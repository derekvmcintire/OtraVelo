import { createRoot } from 'react-dom/client';
import { decodeCourse } from '../adapters/decode-course';
import { openIndexedLibrary } from '../adapters/persistence/indexed-library';
import { sampleSimulatedDevices, simulatedDevices } from '../adapters/simulated-pairing';
import { createPairingSession } from '../application/devices/pairing-session';
import { createRouteLibrary } from '../application/library/route-library';
import { createRideDashboards } from '../application/ride/ride-dashboards';
import type { DashboardPlan, RideDashboards } from '../application/ride/ride-dashboards';
import { createTrainerCoordinator } from '../application/ride/trainer-coordinator';
import { RouteLibraryPage } from '../ui/RouteLibraryPage';

export async function startLibrary(container: HTMLElement): Promise<void> {
  const root = createRoot(container);
  const db = await openIndexedLibrary();
  const clock = { nowMs: () => performance.now(), nowUtcMs: () => Date.now() };
  const devices = createPairingSession(simulatedDevices, clock, sampleSimulatedDevices);

  function launchRide(plan: DashboardPlan): RideDashboards | null {
    const { ready, limits, selected } = devices.snapshot();
    if (!ready) return null;
    const trainer = selected.trainer && createTrainerCoordinator({
      sendCommand(commandId) {
        if (trainer) trainer.handle({ type: 'command-reply', commandId, atMs: clock.nowMs(), outcome: 'acknowledged' });
      },
    }, clock, limits, 1_000, crypto.randomUUID());
    return createRideDashboards(plan, clock, () => devices.snapshot().readings, trainer || undefined);
  }

  root.render(db.ok ? <RouteLibraryPage library={createRouteLibrary(db.value, decodeCourse)} devices={devices} launchRide={launchRide} />
    : <main><h1>Route library</h1><p role="alert">Local storage is unavailable. Enable site storage and reload.</p></main>);
}
