import { useEffect, useMemo, useRef } from 'react';
import type { ReactElement } from 'react';
import type { Route, RoutePoint } from '../domain/route/route';

const width = 740;
const height = 255;

type Coordinates = Pick<RoutePoint, 'latitudeDeg' | 'longitudeDeg'>;

export function RouteTrace({ segments, rider, ridden }: {
  segments: readonly Pick<Route, 'points'>[]; rider?: Coordinates; ridden?: readonly Coordinates[];
}): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const trace = useMemo(() => {
    const origin = segments[0]?.points[0];
    if (!origin) return null;
    const lonScale = Math.cos(origin.latitudeDeg * Math.PI / 180);
    const offset = (point: Coordinates) => ({
      x: (((point.longitudeDeg - origin.longitudeDeg + 540) % 360) - 180) * lonScale,
      y: origin.latitudeDeg - point.latitudeDeg,
    });
    const paths = segments.map(route => route.points.map(offset));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const path of paths) for (const { x, y } of path) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const scale = Math.min((width - 60) / (maxX - minX || 1e-12), (height - 60) / (maxY - minY || 1e-12));
    const projectX = (x: number) => width / 2 + (x - (minX + maxX) / 2) * scale;
    const projectY = (y: number) => height / 2 + (y - (minY + maxY) / 2) * scale;
    return { paths, offset, projectX, projectY };
  }, [segments]);
  const tracking = rider !== undefined;

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !trace) return;
    const { paths, projectX, projectY, offset } = trace;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = ridden ? '#718391' : tracking ? '#68cba0' : '#116457'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const path of paths) {
      ctx.beginPath();
      path.forEach(({ x, y }, i) => {
        if (i === 0) ctx.moveTo(projectX(x), projectY(y));
        else ctx.lineTo(projectX(x), projectY(y));
      });
      ctx.stroke();
    }
    if (ridden && ridden.length > 1) {
      ctx.strokeStyle = '#68cba0';
      ctx.beginPath();
      ridden.map(offset).forEach(({ x, y }, i) => {
        if (i === 0) ctx.moveTo(projectX(x), projectY(y));
        else ctx.lineTo(projectX(x), projectY(y));
      });
      ctx.stroke();
    }
    if (!tracking) {
      ctx.beginPath(); ctx.arc(projectX(paths[0][0].x), projectY(paths[0][0].y), 6, 0, 2 * Math.PI);
      ctx.fillStyle = '#e4bf64'; ctx.fill(); ctx.stroke();
    }
  }, [trace, tracking, ridden]);
  if (!trace) return <p>No GPS track in this file.</p>;

  const position = rider && trace.offset(rider);
  return <div className="route-trace" role="img" aria-label={position ? (ridden ? 'Selected course with rider position, ridden first-pass prefix' : 'Selected course with rider position') : 'Course outline with start point'}>
    <div className="route-projection"><canvas ref={canvas} width={width} height={height} aria-hidden="true" />
    {position && <span className="route-trace-rider" style={{
      left: trace.projectX(position.x) / width * 100 + '%',
      top: trace.projectY(position.y) / height * 100 + '%',
    }} />}</div>
  </div>;
}
