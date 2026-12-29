import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import type { Route } from '../domain/route/route';

export function RouteTrace({ segments }: { segments: readonly Pick<Route, 'points'>[] }): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const width = 740, height = 255;
    ctx.clearRect(0, 0, width, height);
    if (!segments.length) return;
    const origin = segments[0].points[0];
    const lonScale = Math.cos(origin.latitudeDeg * Math.PI / 180);
    const paths = segments.map(route => route.points.map(point => ({
      x: (((point.longitudeDeg - origin.longitudeDeg + 540) % 360) - 180) * lonScale,
      y: origin.latitudeDeg - point.latitudeDeg,
    })));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const path of paths) for (const { x, y } of path) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const scale = Math.min((width - 60) / (maxX - minX || 1e-12), (height - 60) / (maxY - minY || 1e-12));
    const projectX = (x: number) => width / 2 + (x - (minX + maxX) / 2) * scale;
    const projectY = (y: number) => height / 2 + (y - (minY + maxY) / 2) * scale;
    ctx.strokeStyle = '#116457'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const path of paths) {
      ctx.beginPath();
      path.forEach(({ x, y }, i) => {
        if (i === 0) ctx.moveTo(projectX(x), projectY(y));
        else ctx.lineTo(projectX(x), projectY(y));
      });
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(projectX(paths[0][0].x), projectY(paths[0][0].y), 6, 0, 2 * Math.PI);
    ctx.fillStyle = '#e4bf64'; ctx.fill(); ctx.stroke();
  }, [segments]);
  return segments.length ? <canvas ref={canvas} width={740} height={255} aria-label="Course outline with start point" role="img" />
    : <p>No GPS track in this file.</p>;
}
