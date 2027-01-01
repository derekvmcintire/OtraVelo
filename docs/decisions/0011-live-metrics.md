# Live dashboard preferences

Store the ordered metric IDs under `otravelo.metrics.v1.free` and `otravelo.metrics.v1.workout` in browser-local storage. The layouts have different available readings. They contain no sensor samples and stay outside the activity library and its backups.

Accept at most ten distinct IDs available for that ride type. Fall back to the default layout for invalid data and retain edits in memory when browser storage is unavailable. The current or previous lap choice resets on a new ride.
