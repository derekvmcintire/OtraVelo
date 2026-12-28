export const maxPowerHoldMs = 5_000;

export interface PowerSpan {
  readonly durationMs: number;
  readonly powerW: number | null;
}
