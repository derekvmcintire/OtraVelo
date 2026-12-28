import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { BluetoothDiagnostic, BluetoothDiagnosticReport } from '../application/ports/bluetooth-diagnostic';

const accessLabels = {
  'not-requested': 'Awaiting device selection',
  requesting: 'Waiting for Chrome’s device chooser',
  'no-selection': 'No device selected',
  denied: 'Bluetooth access denied or blocked',
  granted: 'Granted for the selected device',
  unknown: 'Could not determine access',
};

const connectionLabels = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  connected: 'Connected',
};

const issueLabels = {
  'selection-failed': 'Chrome could not open or complete device selection. Check that Bluetooth is enabled.',
  'connection-failed': 'Could not connect to the selected device.',
  'discovery-failed': 'Could not read the available services.',
  'connection-lost': 'The device disconnected. Select a device to try again.',
};

export function App({ diagnostic }: { diagnostic: BluetoothDiagnostic }): ReactElement {
  const [report, setReport] = useState<BluetoothDiagnosticReport>({
    access: 'not-requested',
    connection: 'disconnected',
    deviceName: null,
    services: null,
    issue: null,
  });
  const inspection = useRef<AbortController | null>(null);

  useEffect(() => () => inspection.current?.abort(), []);

  function selectDevice(): void {
    inspection.current?.abort();
    const controller = new AbortController();
    inspection.current = controller;
    void diagnostic.inspect(controller.signal, setReport);
  }

  function disconnect(): void {
    inspection.current?.abort();
    setReport(previous => ({ ...previous, connection: 'disconnected' }));
  }

  return (
    <main>
      <h1>OtraVelo</h1>
      <nav><a href="?view=settings">Rider settings</a>{' · '}<a href="?view=builder">Interval builder</a></nav>
      <h2>Bluetooth diagnostics</h2>
      <p>Select a trainer or sensor in Chrome to inspect its available cycling services.</p>
      {!diagnostic.supported && <p>Web Bluetooth is unavailable here. Open this page in Chrome on localhost or HTTPS.</p>}
      <button
        type="button"
        onClick={selectDevice}
        disabled={!diagnostic.supported || report.access === 'requesting' || report.connection !== 'disconnected'}
      >
        Select Bluetooth device
      </button>{' '}
      <button type="button" onClick={disconnect} disabled={report.connection !== 'connected'}>
        Disconnect
      </button>
      <div role="status">
        <dl>
          <dt>Device</dt>
          <dd>{report.deviceName ?? 'None selected'}</dd>
          <dt>Device permission</dt>
          <dd>{accessLabels[report.access]}</dd>
          <dt>Connection</dt>
          <dd>{connectionLabels[report.connection]}</dd>
        </dl>
        {report.issue && <p>{issueLabels[report.issue]}</p>}
        <h3>Available services</h3>
        {report.services === null ? (
          <p>{report.connection === 'connected' && !report.issue ? 'Checking services…' : 'No service results yet.'}</p>
        ) : report.services.length === 0 ? (
          <p>No supported cycling services found.</p>
        ) : (
          <ul>
            {report.services.map(({ name, uuid }) => <li key={uuid}>{name} <code>{uuid}</code></li>)}
          </ul>
        )}
        {report.services !== null && report.connection === 'disconnected' && <p>Results from the last connection.</p>}
      </div>
      <a href="./">Back to route library</a>
    </main>
  );
}
