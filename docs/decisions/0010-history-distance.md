# Save distance with ride checkpoints

History needs period totals without loading recordings. Each new ride header in database version 3 and backup version 1 includes an optional `distanceSummary`. The journal updates it in the transaction that appends the chunk and advances timing. Recovery keeps the durable summary. Restore verifies it against the chunks before replacing the library.

A null summary means no samples yet and makes totals incomplete. Otherwise `distanceM` is the largest known cumulative distance from ADR 0009, starting at zero. A missing distance on any sample sets `incomplete` for the rest of the ride. A known zero alone is complete.

An absent field identifies a legacy recording. History reads only those recordings for totals and applies the same calculation. Appending to a legacy ride leaves the field absent because a new chunk cannot describe earlier samples. This additive format requires no rewrite.
