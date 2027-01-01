import type { RideCheckpoint } from '../application/ports/ride-journal';

export function historyOrder(rows: readonly RideCheckpoint[], oldest: boolean): readonly RideCheckpoint[] {
  if (!oldest || rows.length < 2) return rows;
  // Walk timestamp groups backwards, keeping the service order within each tie.
  const ordered: RideCheckpoint[] = [];
  let end = rows.length;
  while (end > 0) {
    let start = end - 1;
    const time = rows[start].timing.startedAtUtcMs;
    while (start > 0 && rows[start - 1].timing.startedAtUtcMs === time) start--;
    for (let i = start; i < end; i++) ordered.push(rows[i]);
    end = start;
  }
  return ordered;
}

export function rideDuration(durationMs: number): string {
  const seconds = Math.floor(durationMs / 1_000);
  const minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, '0');
  return minutes < 60 ? minutes + ':' + tail
    : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + tail;
}

export function rideSummaryLink(sessionId: string): string {
  return '#history/' + encodeURIComponent(sessionId);
}

const localDate = new Intl.DateTimeFormat('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
const localTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });

export function rideStart(startedAtUtcMs: number): string {
  return localDate.format(startedAtUtcMs) + ' ' + localTime.format(startedAtUtcMs).replace(/\s/g, ' ');
}
