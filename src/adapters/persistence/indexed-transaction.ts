import type { LibraryResult } from '../../application/ports/library';

export function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

export async function transact<T>(db: IDBDatabase, names: string[], mode: IDBTransactionMode,
  action: (tx: IDBTransaction) => Promise<LibraryResult<T>>,
): Promise<LibraryResult<T>> {
  try {
    const tx = db.transaction(names, mode);
    const committed = new Promise<boolean>(resolve => {
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
    });
    try {
      const result = await action(tx);
      if (await committed) return result;
    } catch {
      tx.abort();
    }
  } catch { /* A closed database or failed transaction is retryable by the caller. */ }
  return { ok: false, error: { code: 'storage-failed' } };
}
