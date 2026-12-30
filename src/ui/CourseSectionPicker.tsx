import { useState } from 'react';
import type { ReactElement } from 'react';
import { createRouteSection, routeSectionPoints, sectionElevationGain } from '../domain/route/route';
import type { Route, RouteSection } from '../domain/route/route';
import { RouteTrace } from './RouteTrace';

function SectionBounds({ route, startLabel, onRide }: { route: Route; startLabel: string; onRide?: (section: RouteSection) => void }): ReactElement {
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState(String(route.lengthM));
  const section = createRouteSection(route, start === '' ? NaN : Number(start), end === '' ? NaN : Number(end));
  const trace = section.ok ? [{ points: routeSectionPoints(section.value) }] : [route];

  const gainM = section.ok ? sectionElevationGain(section.value) : null;
  return <>
    <div className="course-trace"><RouteTrace segments={trace} /></div>
    <div className="course-fields">
      <label>Start distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>End distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={end} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    {section.ok ? <div className="course-stats"><span>Selected distance <strong>{(section.value.lengthM / 1000).toFixed(2)} km</strong></span>
      <span>Elevation gain <strong>{gainM === null ? 'Unavailable' : Math.round(gainM) + ' m'}</strong></span></div>
      : <p role="alert">Select an end after the start within the course segment.</p>}
    {section.ok && onRide && <div className="ride-options"><button onClick={() => onRide(section.value)}>{startLabel}</button></div>}
  </>;
}

export function CourseSectionPicker({ segments, startLabel = 'Start custom workout', onRide }: {
  segments: readonly Route[]; startLabel?: string; onRide?: (section: RouteSection) => void;
}): ReactElement {
  const [index, setIndex] = useState(0);
  if (!segments.length) return <p role="status">This course has no route geometry.</p>;
  return <>
    {segments.length > 1 && <div className="course-fields"><label>Course segment
      <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {segments.map((_, i) => <option key={i} value={i}>Segment {i + 1}</option>)}
      </select>
    </label></div>}
    <SectionBounds key={index} route={segments[index]} startLabel={startLabel} onRide={onRide} />
  </>;
}
