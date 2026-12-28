export interface Clock {
  /** Monotonic elapsed time in milliseconds. */
  nowMs(): number;
}

export interface RideClock extends Clock {
  /** Current UTC time in milliseconds since the Unix epoch. */
  nowUtcMs(): number;
}
