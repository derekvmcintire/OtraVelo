import type { RideClock } from '../ports/clock';
import type { LibraryResult } from '../ports/library';
import type { RecordedActivity, RideSample } from '../ports/recorded-activity';
import type { RideCheckpoint, RideJournal } from '../ports/ride-journal';
import type { RideSession, RideSessionEvent } from '../../domain/session/ride-session';
import type { RideSessionController } from './ride-session';

const checkpointIntervalMs = 5_000;

export interface JournaledRide<Sample> {
  capture(phase: RideSession['phase'], split?: boolean): Promise<LibraryResult<RideCheckpoint | null>>;
  dispatch(event: RideSessionEvent): Promise<LibraryResult<RideCheckpoint | null>>;
  recordSample(sample: Sample): Promise<LibraryResult<RideCheckpoint | null>>;
}

/** Capture event time synchronously. Only storage operations wait for earlier writes. */
export function journalRide<Sample extends Omit<RideSample, 'plannedTargetW'>>(
  sessionId: string, clock: RideClock, ride: RideSessionController<Sample>, journal: RideJournal,
  readLaps?: () => RecordedActivity['lapBreakdown'],
): JournaledRide<Sample> {
  let phase: RideSession['phase'] = 'preparing';
  let durable: RideCheckpoint | null = null;
  let sampleCount = 0, eventCount = 0;
  let lastScheduledMs = -Infinity;
  let writes = Promise.resolve();
  let pending: Promise<LibraryResult<RideCheckpoint | null>> = Promise.resolve({ ok: true, value: null });

  function checkpoint(force: boolean): Promise<LibraryResult<RideCheckpoint | null>> {
    if (phase === 'preparing' || (!force && clock.nowMs() - lastScheduledMs < checkpointIntervalMs)) return pending;
    const baseSamples = sampleCount, baseEvents = eventCount;
    const slice = ride.getRecordingSince(baseSamples, baseEvents);
    if (!slice) return pending;
    const lapBreakdown = readLaps?.();
    const scheduledMs = clock.nowMs();
    const paused = phase === 'paused';
    // A paused snapshot stays fixed. Only a failed write should make it due again.
    lastScheduledMs = paused ? Infinity : scheduledMs;
    const complete = phase === 'finalizing';
    const attempt: typeof pending = writes.then(async () => {
      if (durable?.status === 'completed') return { ok: true, value: durable };
      const delta: RecordedActivity = { ...slice, ...(lapBreakdown && { lapBreakdown }), samples: slice.samples.slice(sampleCount - baseSamples),
        timerEvents: slice.timerEvents.slice(eventCount - baseEvents) };
      const result = await journal.append(sessionId, durable?.revision ?? 0, delta, complete);
      if (result.ok) {
        durable = result.value;
        sampleCount += delta.samples.length; eventCount += delta.timerEvents.length;
      } else if (pending === attempt) {
        lastScheduledMs = paused ? scheduledMs : -Infinity;
      }
      return result;
    });
    pending = attempt;
    writes = pending.then(() => undefined);
    return pending;
  }

  function capture(next: RideSession['phase'], split = false): Promise<LibraryResult<RideCheckpoint | null>> {
    const changed = next !== phase;
    phase = next;
    return checkpoint(split || changed || phase === 'finalizing');
  }

  return {
    capture,
    dispatch: event => capture(ride.dispatch(event).phase),
    recordSample(sample) {
      ride.recordSample(sample);
      return checkpoint(false);
    },
  };
}
