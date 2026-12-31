import type { LibraryRepository, LibraryResult, SavedSettings } from '../application/ports/library';

type SettingsRead = LibraryResult<SavedSettings | null>;

export function createSettingsReader(load: LibraryRepository['loadSettings']): {
  refresh(): Promise<SettingsRead | undefined>;
  cancel(): void;
} {
  let generation = 0;
  return {
    async refresh() {
      const request = ++generation;
      const result = await load();
      return request === generation ? result : undefined;
    },
    cancel() { generation++; },
  };
}
