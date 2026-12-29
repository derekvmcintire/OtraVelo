# Preserve the selected FIT time window

Accepted for CC-19. New replay definitions store millisecond offsets from the first FIT record, averaging duration, power scale and the resulting scaled blocks. Window endpoints are inclusive at the start and exclusive at the end. Clip each observation before averaging, retaining its original freshness and timer state.

A replay prepared directly from an import pins version 1 of its FIT source as its route reference. This also supports timed power without GPS. Preparation from a saved route pins that route revision and its original source. Existing replay definitions with a pinned route and precomputed blocks remain readable.
