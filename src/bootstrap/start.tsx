import { simulatedDevices, sampleSimulatedDevices } from '../adapters/simulated-pairing';
import { createPairingSession } from '../application/devices/pairing-session';
import { DevicesPage } from '../ui/DevicesPage';
import { createRoot } from 'react-dom/client';
import { openIndexedLibrary } from '../adapters/persistence/indexed-library';
import { createBluetoothDiagnostic } from '../adapters/web-bluetooth-diagnostic';
import { IntervalBuilder } from '../ui/IntervalBuilder';
import { App } from '../ui/App';
import { RiderSettingsPage } from '../ui/RiderSettingsPage';

export function start(container: HTMLElement): void {
  const root = createRoot(container);
  const view = new URLSearchParams(location.search).get('view');
  if (view === 'pairing') {
    const clock = { nowMs: () => performance.now(), nowUtcMs: () => Date.now() };
    root.render(<DevicesPage session={createPairingSession(simulatedDevices, clock, sampleSimulatedDevices)} />);
    return;
  }
  if (view === 'settings' || view === 'builder') {
    void openIndexedLibrary().then(async library => {
      if (library.ok) {
        const saved = await library.value.loadSettings();
        if (saved.ok && view === 'builder') {
          const listed = await library.value.list();
          if (listed.ok) {
            const workouts = await Promise.all(listed.value.filter(row => row.kind === 'workout').map(async item => {
              const result = await library.value.read(item.id, item.version);
              return result.ok && result.value.kind === 'workout' && result.value.type === 'custom' ? [item] : [];
            }));
            root.render(<IntervalBuilder library={library.value} initialFtpW={saved.value?.settings.profile.ftpW ?? null}
              saved={workouts.flat()} />);
            return;
          }
        } else if (saved.ok) {
          root.render(<RiderSettingsPage library={library.value} initial={saved.value} />);
          return;
        }
        library.value.close();
      }
      root.render(<p role="alert">Could not open the local library. Reload to try again.</p>);
    });
    return;
  }
  root.render(<App diagnostic={createBluetoothDiagnostic()} />);
}
