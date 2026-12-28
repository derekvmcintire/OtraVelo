import { expect, it } from 'vitest';
import { getImportedRideOptions } from '../../../../src/domain/activity/imported-ride-options';

it('offers timed power replay for an imported activity without geometry', () => {
  expect(getImportedRideOptions({
    validCourseGeometry: false, validPower: true, validTiming: true,
  })).toEqual({ freeRide: false, replay: true });
});

it('requires timing for power replay independently of course availability', () => {
  expect(getImportedRideOptions({
    validCourseGeometry: true, validPower: true, validTiming: false,
  })).toEqual({ freeRide: true, replay: false });
});
