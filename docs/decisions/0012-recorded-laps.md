# Recorded lap breakdown

Dashboard recordings include an optional version 1 `lapBreakdown` in the checkpoint timing header. It holds ordered lap numbers, positive active durations in milliseconds and mean measured watts, with null for no coverage. The live lap accumulator supplies all completed splits plus any nonempty partial effort. Splitting requests a checkpoint immediately. Each write replaces the list so recovery and finalization use the same durable cut as the samples.

The existing stores and version 1 backup envelope already carry the header. Validate the nested version, sequence, measurements and total active duration on write, read and restore. Older rides without this field have no lap table. Whole-ride metrics and FIT export continue to use the original timeline.
