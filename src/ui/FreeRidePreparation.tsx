import { useState } from 'react';
import type { ReactElement } from 'react';
import type { DashboardPlan } from '../application/ride/ride-dashboards';
import { prepareFreeRide } from '../application/ride/free-ride-preparation';
import { defaultPreferences } from '../domain/profile/rider-settings';
import { routeSectionPoints } from '../domain/route/route';
import type { Route } from '../domain/route/route';
import { RouteTrace } from './RouteTrace';
import './free-ride-preparation.css';

function gradeText(gradeRatio: number | null): string {
  return gradeRatio === null ? 'Unavailable' : (gradeRatio * 100).toFixed(1) + '%';
}

function FreeRideSection({ route, difficultyPct, onDifficultyChange, onRide }: {
  route: Route; difficultyPct: number; onDifficultyChange: (value: number) => void;
  onRide: (plan: Pick<DashboardPlan, 'section' | 'difficultyPct'>) => void;
}): ReactElement {
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState(String(route.lengthM));
  const prepared = prepareFreeRide(route, start === '' ? NaN : Number(start), end === '' ? NaN : Number(end), difficultyPct);

  return <div className="free-layout"><div>
    <h3>Selected course</h3>
    <div className="course-trace"><RouteTrace segments={prepared.ok
      ? [{ points: routeSectionPoints(prepared.value.section) }] : [route]} /></div>
    <div className="free-ride-fields">
      <label>Start distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>End distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={end} onChange={event => setEnd(event.target.value)} /></label>
    </div></div>
    <div><h3>Ride setup</h3><p>No workout target. Ride at your own pace.</p>
    <div className="free-ride-fields">
      <label>Terrain difficulty ({difficultyPct}%)<input type="range" min="0" max="100" step="any"
        value={difficultyPct} onChange={event => onDifficultyChange(event.target.valueAsNumber)} /></label>
    </div>
    {prepared.ok ? <div className="course-stats" aria-live="polite">
      <span>Selected distance<strong>{(prepared.value.section.lengthM / 1000).toFixed(2)} km</strong></span>
      <span>Elevation gain<strong>{prepared.value.elevationGainM === null ? 'Unavailable'
        : Math.round(prepared.value.elevationGainM) + ' m'}</strong></span>
      <span>Starting course grade<strong>{gradeText(prepared.value.simulationGradeRatio)}</strong></span>
      <span>Starting trainer grade in Terrain mode<strong>{gradeText(prepared.value.trainerTarget?.gradeRatio ?? null)}</strong></span>
    </div> : <p role="alert">Select an end after the start within the course segment.</p>}
    {prepared.ok && <div className="ride-options"><button onClick={() => onRide({ section: prepared.value.section, difficultyPct })}>Start free ride</button></div>}
    </div>
  </div>;
}

export function FreeRidePreparation({ segments, difficultyPct = defaultPreferences.free.difficultyPct, onRide }: {
  segments: readonly Route[]; difficultyPct?: number;
  onRide: (plan: Pick<DashboardPlan, 'section' | 'difficultyPct'>) => void;
}): ReactElement {
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [difficulty, setDifficulty] = useState(difficultyPct);
  const route = segments[segmentIndex];
  if (!route) return <p role="status">This course has no route geometry.</p>;
  return <div className="free-ride-preparation">

    {segments.length > 1 && <div className="free-ride-fields"><label>Course segment
      <select value={segmentIndex} onChange={event => setSegmentIndex(Number(event.target.value))}>
        {segments.map((_, index) => <option key={index} value={index}>Segment {index + 1}</option>)}
      </select>
    </label></div>}
    <FreeRideSection key={segmentIndex} route={route} difficultyPct={difficulty}
      onDifficultyChange={setDifficulty} onRide={onRide} />
  </div>;
}
