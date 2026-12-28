import { DOMParser, onErrorStopParsing } from '@xmldom/xmldom';
import type { Document, Element } from '@xmldom/xmldom';

interface GpxPoint {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly elevationM: number | null;
}

interface GpxTrack {
  readonly segments: readonly (readonly GpxPoint[])[];
}

interface GpxCourse {
  readonly source: Blob;
  readonly tracks: readonly GpxTrack[];
  readonly capabilities: {
    readonly validCourseGeometry: true;
    readonly validElevation: boolean;
    readonly validPower: false;
  };
}

type GpxDecodeResult =
  | { readonly ok: true; readonly value: GpxCourse }
  | { readonly ok: false; readonly error: { readonly code: 'file-read-failed' | 'invalid-gpx' | 'no-course-geometry' } };

const trackNamespaces = new Set([null, 'http://www.topografix.com/GPX/1/0', 'http://www.topografix.com/GPX/1/1']);

function children(element: Element, localName: string): Element[] {
  return Array.from(element.children).filter(child =>
    child.localName === localName && child.namespaceURI === element.namespaceURI);
}

function decimal(value: string | null): number | null {
  const text = value?.trim();
  if (!text || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export async function decodeGpxCourse(source: Blob): Promise<GpxDecodeResult> {
  let xml: string;
  try {
    xml = await source.text();
  } catch {
    return { ok: false, error: { code: 'file-read-failed' } };
  }

  let document: Document;
  try {
    document = new DOMParser({ onError: onErrorStopParsing }).parseFromString(xml, 'application/xml');
  } catch {
    return { ok: false, error: { code: 'invalid-gpx' } };
  }

  const root = document.documentElement;
  if (document.doctype || root?.localName !== 'gpx' || !trackNamespaces.has(root.namespaceURI)) {
    return { ok: false, error: { code: 'invalid-gpx' } };
  }

  const tracks: GpxTrack[] = [];
  let validCourseGeometry = false;
  let validElevation = false;
  for (const track of children(root, 'trk')) {
    const segments: GpxPoint[][] = [];
    for (const segment of children(track, 'trkseg')) {
      const points: GpxPoint[] = [];
      for (const point of children(segment, 'trkpt')) {
        const latitudeDeg = decimal(point.getAttribute('lat'));
        const longitudeDeg = decimal(point.getAttribute('lon'));
        if (latitudeDeg === null || longitudeDeg === null || Math.abs(latitudeDeg) > 90 || Math.abs(longitudeDeg) > 180) {
          return { ok: false, error: { code: 'invalid-gpx' } };
        }

        const elevation = children(point, 'ele')[0];
        const elevationM = elevation && !elevation.children.length ? decimal(elevation.textContent) : null;
        const first = points[0];
        if (first && (latitudeDeg !== first.latitudeDeg || longitudeDeg !== first.longitudeDeg)) {
          validCourseGeometry = true;
        }
        if (elevationM !== null) validElevation = true;
        points.push({ latitudeDeg, longitudeDeg, elevationM });
      }
      segments.push(points);
    }
    tracks.push({ segments });
  }

  if (!validCourseGeometry) return { ok: false, error: { code: 'no-course-geometry' } };

  return {
    ok: true,
    value: { source, tracks, capabilities: { validCourseGeometry, validElevation, validPower: false } },
  };
}
