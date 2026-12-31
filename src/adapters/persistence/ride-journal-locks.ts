import type { LibraryResult } from '../../application/ports/library';
import type { RideJournal } from '../../application/ports/ride-journal';

const libraryLock = 'otravelo:library';

export async function withRestoreLock(
  locks: LockManager | undefined, replace: () => Promise<LibraryResult<void>>,
): Promise<LibraryResult<void>> {
  if (!locks) return replace();
  try {
    return await locks.request(libraryLock, { ifAvailable: true }, lock =>
      lock ? replace() : { ok: false, error: { code: 'in-use' } } as const);
  } catch {
    return { ok: false, error: { code: 'storage-failed' } };
  }
}

function lockName(sessionId: string): string {
  return 'otravelo:ride:' + sessionId;
}

/** Keep a live ride writable from its owning tab until it has been saved or the tab closes. */
export function protectRideJournal(journal: RideJournal, locks: LockManager | undefined): {
  history: RideJournal;
  forRecording(sessionId: string): RideJournal;
} {
  return {
    history: locks ? {
      ...journal,
      async recover(id, revision) {
        try {
          return await locks.request(lockName(id), { ifAvailable: true }, async lock =>
            lock ? journal.recover(id, revision) : { ok: false, error: { code: 'in-use' } } as const);
        } catch {
          return { ok: false, error: { code: 'storage-failed' } };
        }
      },
    } : journal,
    forRecording(sessionId) {
      if (!locks) return journal;
      let release: () => void = () => undefined;
      const untilSaved = new Promise<void>(resolve => { release = resolve; });
      let ready!: (ok: boolean) => void;
      const acquired = new Promise<boolean>(resolve => { ready = resolve; });
      const released = locks.request(libraryLock, { mode: 'shared' }, () =>
        locks.request(lockName(sessionId), async () => {
          ready(true);
          await untilSaved;
        })).catch(() => ready(false));
      return {
        ...journal,
        async append(id, revision, delta, complete) {
          if (!await acquired) return { ok: false, error: { code: 'storage-failed' } };
          const result = await journal.append(id, revision, delta, complete);
          if (result.ok && complete) {
            release();
            await released;
          }
          return result;
        },
      };
    },
  };
}
