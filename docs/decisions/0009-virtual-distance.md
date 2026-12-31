# Record virtual distance independently of GPS

Dashboard ride samples store cumulativeDistanceM as a finite, nonnegative number of metres from the start of the ride. Indoor power replays can accumulate distance without a route. Coordinates remain optional.

This is an additive change to ride chunks in library database version 3 and backup version 1. No existing data is rewritten. Summary, period totals and FIT export use the sample distance, falling back to the route position’s cumulative distance on older samples. A recorded zero is known. If both fields are absent, the distance is unavailable and period totals are marked incomplete. Earlier GPS-free rides cannot be backfilled from the stored data.
