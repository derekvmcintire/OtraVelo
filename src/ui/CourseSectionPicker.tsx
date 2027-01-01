import { useState } from 'react';
import type { ReactElement } from 'react';
import { createRouteSection, routeSectionPoints, sectionElevationGain } from '../domain/route/route';
import type { Route, RouteSection } from '../domain/route/route';
import { elevationText, RouteCrop, distanceUnit, type Bounds } from './RouteCrop';
import { RouteTrace } from './RouteTrace';

function SectionBounds({ route, imperial, startLabel, onRide }: { route: Route; imperial: boolean; startLabel: string; onRide?: (section: RouteSection) => void }): ReactElement {
  const [bounds, setBounds] = useState<Bounds>([0, route.lengthM]);
  const unit = distanceUnit(imperial);
  const section = createRouteSection(route, ...bounds);
  const trace = section.ok ? [{ points: routeSectionPoints(section.value) }] : [route];

  const gainM = section.ok ? sectionElevationGain(section.value) : null;
  return <>
    <div className="course-trace"><RouteTrace segments={trace} /></div>
    <RouteCrop course={route} bounds={bounds} limit={route.lengthM} imperial={imperial} onChange={setBounds} />
    {section.ok ? <div className="course-stats"><span>Selected distance <strong>{(section.value.lengthM / unit.divisor).toFixed(1)} {unit.label}</strong></span>
      <span>Elevation gain <strong>{elevationText(gainM, imperial)}</strong></span></div>
      : <p role="alert">Select an end after the start within the course segment.</p>}
    {section.ok && onRide && <div className="ride-options"><button onClick={() => onRide(section.value)}>{startLabel}</button></div>}
  </>;
}

export function CourseSectionPicker({ segments, imperial = false, startLabel = 'Start custom workout', onRide }: {
  segments: readonly Route[]; imperial?: boolean; startLabel?: string; onRide?: (section: RouteSection) => void;
}): ReactElement {
  const [index, setIndex] = useState(0);
  if (!segments.length) return <p role="status">This course has no route geometry.</p>;
  return <>
    {segments.length > 1 && <div className="course-fields"><label>Course segment
      <select value={index} onChange={event => setIndex(Number(event.target.value))}>
        {segments.map((_, i) => <option key={i} value={i}>Segment {i + 1}</option>)}
      </select>
    </label></div>}
    <SectionBounds imperial={imperial} key={index} route={segments[index]} startLabel={startLabel} onRide={onRide} />
  </>;
}
