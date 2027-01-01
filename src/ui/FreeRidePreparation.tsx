import { useGradeSetup } from './RideSetup';
import { useState } from 'react';
import type { ReactElement } from 'react';
import type { DashboardPlan } from '../application/ride/ride-dashboards';
import { prepareFreeRide } from '../application/ride/free-ride-preparation';
import { defaultPreferences } from '../domain/profile/rider-settings';
import { routeSectionPoints } from '../domain/route/route';
import type { Route } from '../domain/route/route';
import { elevationText, RouteCrop, distanceUnit, type Bounds } from './RouteCrop';
import { RouteTrace } from './RouteTrace';
import './free-ride-preparation.css';

function FreeRideSection({ route, imperial, difficultyPct, terrainPct, gradeControls, onRide }: {
  route: Route; imperial: boolean; difficultyPct: number; terrainPct: number; gradeControls: ReactElement;
  onRide: (plan: Pick<DashboardPlan, 'section' | 'difficultyPct' | 'terrainPct'>) => void;
}): ReactElement {
  const [bounds, setBounds] = useState<Bounds>([0, route.lengthM]);
  const unit = distanceUnit(imperial);
  const prepared = prepareFreeRide(route, ...bounds, difficultyPct, terrainPct);

  return <div className="free-layout"><div>
    <h3>Selected course</h3>
    <div className="course-trace"><RouteTrace segments={prepared.ok
      ? [{ points: routeSectionPoints(prepared.value.section) }] : [route]} /></div>
    <RouteCrop course={route} bounds={bounds} limit={route.lengthM} imperial={imperial} onChange={setBounds} /></div>
    <div><h3>Free ride</h3><p>Ride at your own pace. Without a compatible trainer or course grade, you ride uncontrolled.</p>
    <div className="free-ride-fields">
      {gradeControls}
    </div>
    {prepared.ok ? <div className="course-stats" aria-live="polite">
      <span>Selected distance<strong>{(prepared.value.section.lengthM / unit.divisor).toFixed(1)} {unit.label}</strong></span>
      <span>Elevation gain<strong>{elevationText(prepared.value.elevationGainM, imperial)}</strong></span>
    </div> : <p role="alert">Select an end after the start within the course segment.</p>}
    {prepared.ok && <div className="ride-options"><button onClick={() => onRide({ section: prepared.value.section, difficultyPct, terrainPct })}>Start Ride</button></div>}
    </div>
  </div>;
}

export function FreeRidePreparation({ segments, imperial = false, difficultyPct = defaultPreferences.free.difficultyPct, onRide }: {
  segments: readonly Route[]; imperial?: boolean; difficultyPct?: number;
  onRide: (plan: Pick<DashboardPlan, 'section' | 'difficultyPct' | 'terrainPct'>) => void;
}): ReactElement {
  const [segmentIndex, setSegmentIndex] = useState(0);
  const gradeSetup = useGradeSetup(difficultyPct);
  const route = segments[segmentIndex];
  if (!route) return <p role="status">This course has no route geometry.</p>;
  return <div className="free-ride-preparation">

    {segments.length > 1 && <div className="free-ride-fields"><label>Course segment
      <select value={segmentIndex} onChange={event => setSegmentIndex(Number(event.target.value))}>
        {segments.map((_, index) => <option key={index} value={index}>Segment {index + 1}</option>)}
      </select>
    </label></div>}
    <FreeRideSection imperial={imperial} key={segmentIndex} route={route} {...gradeSetup} onRide={onRide} />
  </div>;
}
