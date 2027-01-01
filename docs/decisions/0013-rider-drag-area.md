# Optional rider drag area

Use one default profile for settings and rides (75 kg rider, 9 kg road bike, metric, FTP unset).
A positive finite `dragAreaM2` overrides the selected preset across bike changes. Clearing it removes
the property. Height is omitted because it cannot capture position or equipment (see the
[physics review](../virtual-speed-review.md)).

This additive optional field requires no store or backup version change. Existing profiles
use their preset. Snapshots keep the resolved drag area in their existing required field,
so later edits do not change recorded rides. Rolling resistance still follows bike type.
