import type { LibraryRepository, LibraryResult, SavedSettings } from '../application/ports/library';

type SettingsRead = LibraryResult<SavedSettings | null>;

export function createSettingsReader(load: LibraryRepository['loadSettings']): {
  refresh(purpose?: 'preview' | 'launch'): Promise<SettingsRead | undefined>;
  cancelLaunch(): void;
  cancel(): void;
} {
  let generation = 0;
  let launchRequest = 0;
  return {
    async refresh(purpose = 'preview') {
      const request = ++generation;
      if (purpose === 'launch') launchRequest = request;
      const result = await load();
      return request === generation ? result : undefined;
    },
    cancelLaunch() {
      if (launchRequest === generation) generation++;
    },
    cancel() { generation++; },
  };
}
