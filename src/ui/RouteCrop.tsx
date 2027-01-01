import { useState, type ReactElement } from 'react';
import './route-crop.css';

export function distanceUnit(imperial: boolean): { divisor: number; label: string } {
  return imperial ? { divisor: 1_609.344, label: 'mi' } : { divisor: 1000, label: 'km' };
}

export type Bounds = [number, number];

export function RouteCrop({ bounds, limit, imperial, seconds = false, onChange }: {
  bounds: Bounds; limit: number; imperial: boolean; seconds?: boolean; onChange: (next: Bounds) => void;
}): ReactElement {
  const { divisor, label } = seconds ? { divisor: 1000, label: 's' } : distanceUnit(imperial);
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
    <div className="crop-slider">
      <div className="crop-track"><span style={{ left: bounds[0] / limit * 100 + '%', right: (1 - bounds[1] / limit) * 100 + '%' }} /></div>
      {labels.map((name, i) => <input key={name} type="range" min="0" max={limit} step="any"
        aria-label={name + ' (' + label + ')'} aria-valuetext={format(bounds[i]) + ' ' + label}
        style={{ clipPath: i === 0 ? 'inset(0 calc(100% - ' + split + ') 0 0)' : 'inset(0 0 0 ' + split + ')' }}
        value={bounds[i]} onChange={event => update(i, event.currentTarget.valueAsNumber >= limit * (1 - 1e-14) ? limit : event.currentTarget.valueAsNumber)} />)}
    </div>
  </div>;
}
