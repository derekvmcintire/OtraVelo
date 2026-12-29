# Ride journal checkpoints

Library database version 3 adds a rides store keyed by session ID and a rideChunks store keyed by session ID and revision. Upgrading retains profiles and library definitions. A transaction appends new observations and timer events and advances the header with timing, profile snapshot and completion state. Reads enumerate chunks in revision order. A stale writer cannot append after recovery or finalization.

The application checkpoints start, pause, resume and end immediately. While recording, the first sample or tick at least five seconds after the previous scheduled checkpoint triggers another flush. A failed write reports a storage error and leaves the previous checkpoint readable. The next input retries the pending data. Loss depends on input cadence and successful commits. Recovery explicitly closes an interrupted activity at the durable time; it never resumes trainer control. On browsers with Web Locks, the recording tab holds a per-ride lock until the final save commits or the tab closes. Recovery reports when another tab still holds that lock.

In the deterministic one-sample-per-second interruption test, seven elapsed seconds and seven samples produced a durable five seconds and five samples. Two seconds and two samples were lost. Recovering twice produced the same partial activity. Normal finalization and retries use the same session key.
