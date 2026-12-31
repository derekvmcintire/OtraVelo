import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { protectRideJournal } from '../../src/adapters/persistence/ride-journal-locks';
import { openIndexedLibrary } from '../../src/adapters/persistence/indexed-library';
import type { LibraryResult } from '../../src/application/ports/library';

function value<T>(row: LibraryResult<T>): T {
  if (!row.ok) throw new Error(row.error.code);
  return row.value;
}

const checkpoint = { startedAtMs: 0, startedAtUtcMs: 10000, endedAtMs: 1000, activeDurationMs: 1000,
  samples: [], timerEvents: [] };

// Model shared holders and one non-waiting exclusive request per lock name.
function tabLocks(): LockManager {
  const readers = new Map<string, number>();
  const writers = new Map<string, Promise<unknown>>();
  return {
    async request(name: string, options: LockOptions | LockGrantedCallback<unknown>, callback?: LockGrantedCallback<unknown>) {
      const run = typeof options === 'function' ? options : callback!;
      const mode = typeof options === 'function' ? 'exclusive' : options.mode ?? 'exclusive';
      if (typeof options !== 'function' && options.ifAvailable && (writers.has(name) || readers.get(name))) {
        return run(null);
      }
      if (writers.has(name)) await writers.get(name);
      const lock = { name, mode };
      if (mode === 'shared') {
        readers.set(name, (readers.get(name) ?? 0) + 1);
        try { return await run(lock); }
        finally { readers.set(name, readers.get(name)! - 1); }
      }
      const done = Promise.resolve().then(() => run(lock)).finally(() => writers.delete(name));
      writers.set(name, done);
      return done;
    },
  } as LockManager;
}

it('blocks restore before clearing stores until the recording successfully retries its final save', async () => {
  const locks = tabLocks();
  vi.stubGlobal('navigator', { locks });
  const name = crypto.randomUUID();
  const first = value(await openIndexedLibrary(name));
  const other = value(await openIndexedLibrary(name));
  const file = value(await other.backup.exportFile());
  const recording = protectRideJournal(first.journal, locks).forRecording('live');
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear');
  try {
    for (let i = 0; i < 3; i++) value(await recording.append('live', i, checkpoint, false));
    const contents = await file.text();
    let finishRead!: (contents: string) => void;
    const delayed = new Promise<string>(resolve => { finishRead = resolve; });
    const text = vi.spyOn(file, 'text').mockReturnValueOnce(delayed);
    const restoring = other.backup.restoreFile(file);
    value(await recording.append('live', 3, checkpoint, false));
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Quota'); });
    expect(await recording.append('live', 4, checkpoint, true)).toMatchObject({ error: { code: 'storage-failed' } });
    expect(await other.backup.restoreFile(new Blob([contents]))).toMatchObject({ error: { code: 'in-use' } });
    expect(clear).not.toHaveBeenCalled();
    expect(value(await recording.append('live', 4, checkpoint, true)).status).toBe('completed');
    finishRead(contents);
    expect(await restoring).toMatchObject({ error: { code: 'in-use' } });
    expect(text).not.toHaveBeenCalled();
    text.mockRestore();
    expect(clear).not.toHaveBeenCalled();
    value(await other.backup.restoreFile(file));
    expect(value(await first.journal.list())).toEqual([]);
  } finally {
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    first.close(); other.close();
  }
});

it('queues a new recording behind an ongoing restore', async () => {
  const locks = tabLocks();
  vi.stubGlobal('navigator', { locks });
  const name = crypto.randomUUID();
  const first = value(await openIndexedLibrary(name));
  const other = value(await openIndexedLibrary(name));
  const file = value(await other.backup.exportFile());
  const order: string[] = [];
  const append = first.journal.append;
  vi.spyOn(first.journal, 'append').mockImplementation((...args) => {
    order.push('append');
    return append(...args);
  });
  const clear = IDBObjectStore.prototype.clear;
  let saved: ReturnType<typeof first.journal.append> | undefined;
  vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementationOnce(function (this: IDBObjectStore) {
    this.transaction.addEventListener('complete', () => order.push('commit'));
    const recording = protectRideJournal(first.journal, locks).forRecording('new');
    saved = recording.append('new', 0, checkpoint, true);
    return clear.call(this);
  });
  try {
    value(await other.backup.restoreFile(file));
    expect(await saved).toMatchObject({ ok: true });
    expect(order).toEqual(['commit', 'append']);
    expect(value(await other.journal.list())).toHaveLength(1);
  } finally {
    vi.restoreAllMocks(); vi.unstubAllGlobals();
    first.close(); other.close();
  }
});
