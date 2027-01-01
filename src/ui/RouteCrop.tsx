import type { Route } from '../domain/route/route';
import { useMemo, useState, type ReactElement } from 'react';
import './route-crop.css';

export function distanceUnit(imperial: boolean): { divisor: number; label: string } {
  return imperial ? { divisor: 1_609.344, label: 'mi' } : { divisor: 1000, label: 'km' };
}

export type Bounds = [number, number];

export function elevationText(valueM: number | null, imperial: boolean): string {
  if (valueM === null) return 'Unavailable';
  return imperial ? Math.round(valueM * 3.28084) + ' ft' : Math.round(valueM) + ' m';
}

type Course = Route | readonly Route[];

function elevationProfile(course: Course) {
  const segments = 'points' in course ? [course] : course;
  let lengthM = 0, lowM = Infinity, highM = -Infinity;
  for (const segment of segments) {
    lengthM += segment.lengthM;
    for (const { elevationM } of segment.points) {
      if (elevationM === null) continue;
      lowM = Math.min(lowM, elevationM);
      highM = Math.max(highM, elevationM);
    }
  }
  if (!lengthM || lowM === Infinity) return null;

  // Match replaySections' cumulative GPS distance without joining separate tracks.
  let offsetM = 0;
  const path = segments.map(segment => {
    const trace = segment.points.map(({ elevationM, distanceM }, i, points) => {
      if (elevationM === null) return '';
      const x = (offsetM + distanceM) / lengthM * 600;
      const y = highM === lowM ? 40 : 74 - (elevationM - lowM) / (highM - lowM) * 68;
      const isolated = points[i - 1]?.elevationM == null && points[i + 1]?.elevationM == null;
      return (points[i - 1]?.elevationM == null ? 'M' : 'L') + x + ' ' + y + (isolated ? 'h0' : '');
    }).join(' ');
    offsetM += segment.lengthM;
    return trace;
  }).join(' ');
  return { path, lowM, highM, lengthM };
}

export function CourseElevationProfile({ course, imperial, bounds, limit, seconds = false }: {
  course: Course; imperial: boolean; bounds?: Bounds; limit?: number; seconds?: boolean;
}): ReactElement | null {
  const profile = useMemo(() => elevationProfile(course), [course]);
  if (!profile) return null;
  const unit = distanceUnit(imperial);
  const selectionLimit = limit ?? profile.lengthM;
  return <div className="crop-elevation">
      <small>Elevation {elevationText(profile.lowM, imperial)} – {elevationText(profile.highM, imperial)}</small>
      <svg viewBox="0 0 600 80" preserveAspectRatio="none" role="img" aria-label="Course elevation over distance">
        {bounds && <rect x={bounds[0] / selectionLimit * 600} width={(bounds[1] - bounds[0]) / selectionLimit * 600}
          height="80" fill="var(--crop-color)" fillOpacity=".22" stroke="var(--crop-color)" />}
        <path d={profile.path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <small>0 {unit.label}<span>{((seconds ? profile.lengthM : selectionLimit) / unit.divisor).toFixed(2)} {unit.label}</span></small>
    </div>;
}

export function RouteCrop({ course, bounds, limit, imperial, seconds = false, onChange }: {
  course: Course; bounds: Bounds; limit: number; imperial: boolean; seconds?: boolean; onChange: (next: Bounds) => void;
}): ReactElement {
  const unit = distanceUnit(imperial);
  const { divisor, label } = seconds ? { divisor: 1000, label: 's' } : unit;
  const [draft, setDraft] = useState<{ index: number; text: string }>();
  const format = (value: number) => seconds ? String(value / divisor) : (value / divisor).toFixed(1);
  const labels = ['Start', 'Finish'];
  // Split the hit area between the handles even when they meet.
  const middle = (bounds[0] + bounds[1]) / (2 * limit);
  const split = 'calc(' + middle * 100 + '% + ' + (10 - middle * 20) + 'px)';
  function update(index: number, value: number): void {
    const [start, finish] = bounds;
    onChange(index === 0 ? [Math.max(0, Math.min(finish, value)), finish]
      : [start, Math.min(limit, Math.max(start, value))]);
  }
  return <div className="route-crop" role="group" aria-label="Crop Route">
    <h3>Crop Route</h3>
    {seconds && <p>Reliable distance data is unavailable. Select by elapsed time in seconds.</p>}
    <div className="crop-fields">{labels.map((name, i) =>
      <label key={name}>{name} ({label})
        <input type="number" min="0" step="any" value={draft?.index === i ? draft.text : format(bounds[i])}
          onBlur={() => setDraft(undefined)} onChange={event => {
            const { value, valueAsNumber } = event.currentTarget;
            setDraft({ index: i, text: value });
            if (Number.isFinite(valueAsNumber)) update(i, valueAsNumber * divisor);
          }} />
      </label>)}</div>
    <CourseElevationProfile course={course} imperial={imperial} bounds={bounds} limit={limit} seconds={seconds} />
    <div className="crop-slider">
      <div className="crop-track"><span style={{ left: bounds[0] / limit * 100 + '%', right: (1 - bounds[1] / limit) * 100 + '%' }} /></div>
      {labels.map((name, i) => <input key={name} type="range" min="0" max={limit} step="any"
        aria-label={name + ' (' + label + ')'} aria-valuetext={format(bounds[i]) + ' ' + label}
        style={{ clipPath: i === 0 ? 'inset(0 calc(100% - ' + split + ') 0 0)' : 'inset(0 0 0 ' + split + ')' }}
        value={bounds[i]} onChange={event => update(i, event.currentTarget.valueAsNumber >= limit * (1 - 1e-14) ? limit : event.currentTarget.valueAsNumber)} />)}
    </div>
  </div>;
}
