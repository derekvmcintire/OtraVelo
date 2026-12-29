import type { RiderSettings } from '../../domain/profile/rider-settings';
import type { RoutePoint } from '../../domain/route/route';
import type { WorkoutInterval } from '../../domain/workout/custom-intervals';
import type { ReplayBlock, ReplaySelection } from '../../domain/workout/replay-blocks';
import type { LibraryResult } from './library-result';
import type { RideJournal } from './ride-journal';

export type { LibraryResult } from './library-result';

export interface LibraryItem {
  readonly id: string;
  readonly name: string;
  readonly kind: 'source' | 'route' | 'workout';
  readonly version: number;
}

export type LibraryContent =
  | { readonly kind: 'source'; readonly format: 'fit' | 'gpx'; readonly bytes: Blob }
  | { readonly kind: 'route'; readonly sourceId: string; readonly points: readonly RoutePoint[] }
  | { readonly kind: 'workout'; readonly type: 'custom'; readonly intervals: readonly WorkoutInterval[] }
  | { readonly kind: 'workout'; readonly type: 'replay'; readonly sourceId: string; readonly routeId: string;
      readonly routeVersion: number; readonly selection?: ReplaySelection; readonly blocks: readonly ReplayBlock[] }
  | { readonly kind: 'workout'; readonly type: 'replay'; readonly sourceId: string;
      readonly selection: ReplaySelection; readonly blocks: readonly ReplayBlock[] };

export interface SavedSettings {
  readonly revision: number;
  readonly settings: RiderSettings;
}

export interface LibraryRepository {
  readonly backup: {
    exportFile(): Promise<LibraryResult<Blob>>;
    restoreFile(file: Blob): Promise<LibraryResult<void>>;
  };
  readonly journal: RideJournal;
  loadSettings(): Promise<LibraryResult<SavedSettings | null>>;
  saveSettings(settings: RiderSettings, expectedRevision: number): Promise<LibraryResult<SavedSettings>>;
  list(): Promise<LibraryResult<readonly LibraryItem[]>>;
  read(id: string, version?: number): Promise<LibraryResult<LibraryContent>>;
  /** Use zero for a new item. Later saves append a revision to a definition. */
  save(id: string, name: string, expectedVersion: number, content: LibraryContent): Promise<LibraryResult<LibraryItem>>;
  rename(id: string, name: string): Promise<LibraryResult<void>>;
  remove(id: string): Promise<LibraryResult<void>>;
  close(): void;
}
