import { useId } from 'react';
import type { ReactElement } from 'react';
import type { ReplayBlock } from '../domain/workout/replay-blocks';
import './desktop-theme.css';
import './workout-power-profile.css';

export function WorkoutPowerProfile({ blocks, showScale = true }: { blocks: readonly ReplayBlock[]; showScale?: boolean }): ReactElement {
  const patternId = useId();
  const durationMs = blocks.reduce((sum, block) => sum + block.durationMs, 0);
  const peakW = blocks.reduce((peak, block) => Math.max(peak, block.targetW ?? 0), 1);
  let elapsedMs = 0;
  const intervals = blocks.map(block => {
    const start = elapsedMs;
    elapsedMs += block.durationMs;
    return { ...block, start, end: elapsedMs };
  });
  if (!Number.isFinite(durationMs) || durationMs <= 0) return <p>No valid intervals to preview.</p>;
  const durationMin = durationMs / 60_000;
  return <figure className="workout-power-profile">
    {showScale && <figcaption>Planned power · {Math.round(peakW)} W scale</figcaption>}
    <svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="Planned power by duration">
      <defs><pattern id={patternId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" x2="0" y1="0" y2="8" stroke="var(--ov-muted)" strokeWidth="3" />
      </pattern></defs>
      {intervals.map(({ start, end, targetW, durationMs }, i) => {
        const x = 600 * start / elapsedMs;
        const width = 600 * (end - start) / elapsedMs;
        const height = targetW === null ? 100 : Math.max(0, 98 * targetW / peakW);
        const title = durationMs / 1000 + ' s · ' + (targetW === null ? 'Power unavailable' : Math.round(targetW) + ' W');
        return <g key={i}><title>{title}</title>{targetW === 0
          ? <line x1={x} x2={x + width} y1="98" y2="98" stroke="var(--ov-chart-low)" strokeWidth="2" />
          : <rect x={x} y={100 - height} width={width} height={height}
            fill={targetW === null ? 'url(#' + patternId + ')' : targetW >= peakW * .8 ? 'var(--ov-chart-high)' : 'var(--ov-chart-low)'} />}
        </g>;
      })}
    </svg>
    <div className="power-profile-axis"><span>0 min</span><span>{Number(durationMin.toFixed(2))} min</span></div>
    {blocks.some(block => block.targetW === null) && <small>Hatched intervals have unavailable power.</small>}
  </figure>;
}
