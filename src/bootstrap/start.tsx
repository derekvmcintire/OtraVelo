import { createRoot } from 'react-dom/client';
import { createBluetoothDiagnostic } from '../adapters/web-bluetooth-diagnostic';
import { App } from '../ui/App';

export function start(container: HTMLElement): void {
  createRoot(container).render(<App diagnostic={createBluetoothDiagnostic()} />);
}
