import type { ReactElement } from 'react';

export function CourseDistanceField({ label, maxM, value, onChange }: {
  label: string; maxM: number; value: string; onChange: (value: string) => void;
}): ReactElement {
  return <div>
    <label>{label} distance (m)<input type="number" min="0" max={maxM} step="any"
      value={value} onChange={event => onChange(event.target.value)} /></label>
    <input type="range" aria-label={label + ' distance slider (m)'} min="0" max={maxM} step="any"
      value={value || 0} onChange={event => onChange(event.target.value)} />
  </div>;
}
