import { useState } from 'react';
import type { ReactElement } from 'react';
import { createRouteSection, routeSectionPoints } from '../domain/route/route';
import type { Route } from '../domain/route/route';
import { RouteTrace } from './RouteTrace';

function SectionBounds({ route }: { route: Route }): ReactElement {
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState(String(route.lengthM));
  const section = createRouteSection(route, start === '' ? NaN : Number(start), end === '' ? NaN : Number(end));
  const trace = section.ok ? [{ points: routeSectionPoints(section.value) }] : [route];

  return <>
    <div className="course-fields">
      <label>Start distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={start} onChange={event => setStart(event.target.value)} /></label>
      <label>End distance (m)<input type="number" min="0" max={route.lengthM} step="any"
        value={end} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    {section.ok ? <div className="course-stats"><span>Selected distance <strong>{(section.value.lengthM / 1000).toFixed(2)} km</strong></span></div>
      : <p role="alert">Select an end after the start within the course segment.</p>}
    <div className="course-trace"><RouteTrace segments={trace} /></div>
  </>;
}

export function CourseSectionPicker({ segments }: { segments: readonly Route[] }): ReactElement {
  const [index, setIndex] = useState(0);
  if (!segments.length) return <p role="status">This course has no route geometry.</p>;
  return <>
    {segments.length > 1 && <div className="course-fields"><label>Course segment
      <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {segments.map((_, i) => <option key={i} value={i}>Segment {i + 1}</option>)}
      </select>
    </label></div>}
    <SectionBounds key={index} route={segments[index]} />
  </>;
}
