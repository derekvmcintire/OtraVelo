export interface BluetoothDiagnosticReport {
  readonly access: 'not-requested' | 'requesting' | 'no-selection' | 'denied' | 'granted' | 'unknown';
  readonly connection: 'disconnected' | 'connecting' | 'connected';
  readonly deviceName: string | null;
  readonly services: readonly { name: string; uuid: string }[] | null;
  readonly issue: 'selection-failed' | 'connection-failed' | 'discovery-failed' | 'connection-lost' | null;
}

export interface BluetoothDiagnostic {
  readonly supported: boolean;
  inspect(signal: AbortSignal, report: (snapshot: BluetoothDiagnosticReport) => void): Promise<void>;
}
