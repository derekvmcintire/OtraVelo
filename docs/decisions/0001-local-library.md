# Local library storage

IndexedDB schema version 1 uses an items store for current display names, kinds and latest revision numbers. A versions store keyed by item ID and revision holds the original FIT or GPX Blob, route geometry, replay blocks with a pinned route revision, or ordered custom intervals. Source IDs refer to a single immutable original. Schema upgrades must preserve existing versions.

Each save checks the caller's expected revision, validates references and appends the revision in one read/write transaction. This keeps concurrent tabs from replacing each other's edits. A rename changes the display name for the item. Deleting an item removes its revisions together. Indexes on source and route IDs reject deletion while any saved revision uses the item. The caller can retry a failed transaction with the previous revision.
