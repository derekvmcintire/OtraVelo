import { useState } from 'react';
import type { ReactElement } from 'react';
import type { LibraryRepository } from '../application/ports/library';

export function LibraryBackup({ backup }: { backup: LibraryRepository['backup'] }): ReactElement {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function download(): Promise<void> {
    setBusy(true);
    const result = await backup.exportFile();
    if (result.ok) {
      const url = URL.createObjectURL(result.value);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'otravelo-library.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Backup downloaded.');
    } else setStatus('Could not read the library. Try again.');
    setBusy(false);
  }
  async function restore(): Promise<void> {
    if (!file) return;
    setBusy(true);
    const result = await backup.restoreFile(file);
    if (result.ok) { location.reload(); return; }
    setStatus(result.error.code === 'invalid-entry' ? 'This file is damaged or uses an unsupported backup format.'
      : result.error.code === 'in-use' ? 'Library in use. Finish saving any open ride or wait for another restore to finish, then try again.'
      : 'Restore failed. Your existing library is intact.');
    setBusy(false);
  }
  return <section aria-label="Library backup"><h2>Library backup</h2>
    <button disabled={busy} onClick={() => void download()}>Download backup</button>
    <p>Restoring replaces the routes, workouts, ride history and settings in this browser.</p>
    <label>Backup file <input type="file" accept=".json,application/json" disabled={busy}
      onChange={e => { setFile(e.target.files?.[0] ?? null); setStatus(''); }} /></label>{' '}
    <button disabled={busy || !file} onClick={() => void restore()}>Replace library from backup</button>
    <p role="status">{status}</p></section>;
}
