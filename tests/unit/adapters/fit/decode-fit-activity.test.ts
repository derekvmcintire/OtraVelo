import { FitBaseType, FitEncoder } from 'fit-file-parser/encoder';
import { expect, it } from 'vitest';
import { decodeFitActivity } from '../../../../src/adapters/fit/decode-fit-activity';
import reference from '../../../fixtures/fit/synthetic-activity.expected.json';
import fixtureUrl from '../../../fixtures/fit/synthetic-activity.fit?url&inline';

function fixtureBytes(): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(fixtureUrl.split(',')[1]), character => character.charCodeAt(0));
}

it('preserves the source and matches fitdecode records and timer events', async () => {
  const original = fixtureBytes();
  const source = new Blob([original]);
  const result = await decodeFitActivity(source);

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.source).toBe(source);
  expect(new Uint8Array(await result.value.source.arrayBuffer())).toEqual(original);
  expect(result.value.records).toEqual(reference.records);
  expect(result.value.timerEvents).toEqual(reference.timerEvents);
  expect(result.value.capabilities).toEqual({
    validPower: true,
    validCourseGeometry: true,
    validElevation: true,
    validTiming: true,
  });
});

it('rejects a bad checksum or truncated payload without partial results', async () => {
  const corrupt = fixtureBytes();
  corrupt[corrupt.length - 1] ^= 1;
  for (const bytes of [corrupt, fixtureBytes().subarray(0, -3)]) {
    await expect(decodeFitActivity(new Blob([bytes]))).resolves.toEqual({
      ok: false, error: { code: 'invalid-fit' },
    });
  }
});

it('recognizes zero power independently of route, elevation and timing', async () => {
  const encoder = new FitEncoder();
  encoder.writeMessage(20, [
    { number: 7, baseType: FitBaseType.Uint16, size: 2, value: 0 },
  ]);
  const result = await decodeFitActivity(new Blob([Uint8Array.from(encoder.close())]));

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.records[0]).toMatchObject({
    powerW: 0, position: null, elevationM: null, timestampMs: null,
  });
  expect(result.value.capabilities).toEqual({
    validPower: true,
    validCourseGeometry: false,
    validElevation: false,
    validTiming: false,
  });
});

it.each([
  { timestamps: [1100000000, 1100000002], validTiming: true },
  { timestamps: [1100000002, 1100000000], validTiming: false },
  { timestamps: [1100000000, 1100000000], validTiming: false },
])('reports timing as $validTiming with elevation and no power or GPS', async ({ timestamps, validTiming }) => {
  const encoder = new FitEncoder();
  for (const timestamp of timestamps) {
    encoder.writeMessage(20, [
      { number: 253, baseType: FitBaseType.Uint32, size: 4, value: timestamp },
      { number: 78, baseType: FitBaseType.Uint32, size: 4, value: 2500 },
    ]);
  }
  const result = await decodeFitActivity(new Blob([Uint8Array.from(encoder.close())]));

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.records[0]?.elevationM).toBe(0);
  expect(result.value.capabilities).toEqual({
    validPower: false,
    validCourseGeometry: false,
    validElevation: true,
    validTiming,
  });
});

it('rejects a structurally valid FIT file without activity records', async () => {
  const encoder = new FitEncoder();
  encoder.writeMessage(0, [
    { number: 0, baseType: FitBaseType.Enum, size: 1, value: 4 },
  ]);
  await expect(decodeFitActivity(new Blob([Uint8Array.from(encoder.close())]))).resolves.toEqual({
    ok: false, error: { code: 'no-activity-records' },
  });
});
