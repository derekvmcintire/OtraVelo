# Portable library backup

Backup version 1 stores one JSON file containing an OtraVelo format identifier, a version, a serialized payload and its SHA-256 checksum over UTF-8 bytes. Source blobs use base64 and retain their media type. Definitions retain IDs and all revisions, including pinned route versions. Ride headers and chunks preserve completed, recovered and interrupted sessions. Settings retain their revision.

Export reads every store in one IndexedDB snapshot. Restore verifies the envelope, checksum, row shapes, version sequences and references before opening a write transaction. Selecting a file and choosing **Replace library from backup** replaces all five stores atomically. A failed write rolls back. An unsupported version requires an explicit migration before import.

On browsers with Web Locks, recordings hold a shared library lock through successful final save or tab closure. Restore requests exclusive access before reading the file, without waiting, and holds it through validation and transaction completion. If the library is busy, the rider must retry explicitly so a pending restore cannot silently erase a newly saved ride. A recording started during restore waits for the transaction to finish before writing.
