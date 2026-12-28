export interface Clock {
  /** Monotonic elapsed time in milliseconds. */
  nowMs(): number;
}
