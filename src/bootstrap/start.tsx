import { createRoot } from 'react-dom/client';
import { openIndexedLibrary } from '../adapters/persistence/indexed-library';
import { createBluetoothDiagnostic } from '../adapters/web-bluetooth-diagnostic';
import { App } from '../ui/App';
import { RiderSettingsPage } from '../ui/RiderSettingsPage';

export function start(container: HTMLElement): void {
  const root = createRoot(container);
  if (new URLSearchParams(location.search).get('view') === 'settings') {
    void openIndexedLibrary().then(async library => {
      if (library.ok) {
        const saved = await library.value.loadSettings();
        if (saved.ok) {
          root.render(<RiderSettingsPage library={library.value} initial={saved.value} />);
          return;
        }
        library.value.close();
      }
      root.render(<p role="alert">Could not load rider settings. Reload to try again.</p>);
    });
    return;
  }
  root.render(<App diagnostic={createBluetoothDiagnostic()} />);
}
