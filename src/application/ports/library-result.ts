type LibraryError = 'invalid-entry' | 'missing-entry' | 'version-conflict' | 'in-use' | 'storage-failed';

export type LibraryResult<T> = { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code: LibraryError } };
