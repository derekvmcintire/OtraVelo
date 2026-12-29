import type { Route } from '../../domain/route/route';

import type { ReplaySource } from '../../domain/workout/replay-blocks';

export interface CoursePreview {
  readonly replaySource?: ReplaySource;
  readonly segments: readonly Route[];
  readonly options: { readonly freeRide: boolean; readonly replay: boolean };
}

export type DecodeCourse = (source: Blob, format: 'fit' | 'gpx') => Promise<
  { readonly ok: true; readonly value: CoursePreview }
  | { readonly ok: false; readonly error: { readonly code: 'unusable-course' } }
>;
