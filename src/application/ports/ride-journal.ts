import type { DistanceSummary, RecordedActivity } from './recorded-activity';
import type { LibraryResult } from './library-result';

export type JournalStatus = 'recording' | 'completed' | 'recovered';
export interface RideCheckpoint {
  readonly sessionId: string;
  readonly revision: number;
  readonly status: JournalStatus;
  /** Absent on legacy rides, null until the first sample. */
  readonly distanceSummary?: DistanceSummary | null;
  readonly timing: Omit<RecordedActivity, 'samples' | 'timerEvents'>;
}

export interface RideJournal {
  list(): Promise<LibraryResult<readonly RideCheckpoint[]>>;
  /** Append only samples and timer events since the previous successful revision. */
  append(id: string, revision: number, delta: RecordedActivity, complete: boolean): Promise<LibraryResult<RideCheckpoint>>;
  recover(id: string, revision: number): Promise<LibraryResult<RideCheckpoint>>;
  read(id: string): Promise<LibraryResult<{ checkpoint: RideCheckpoint; activity: RecordedActivity }>>;
}
