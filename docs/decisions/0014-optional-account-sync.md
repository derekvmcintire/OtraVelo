# Optional account sync and library recovery

When account sync is implemented, IndexedDB will remain the first destination for library edits and ride recording. The application will coordinate account sync through a storage adapter after the local save. Trainer commands, recording and ride finalization must complete while signed out, offline or waiting for the server. This extends the cross-browser transfer behavior in [ADR 0007](0007-offline-app-shell.md). A portable backup remains the guest recovery path.

Bind pending changes and cached private data to the owning account. First sign-in requires the rider to choose whether to merge the guest library. Sign-out suspends that account’s pending uploads. Only the owner can resume them. A second browser can fetch summaries first and larger files on demand. A ride is fully synced once its recording can be recovered.

Keep the local expected-revision checks from [ADR 0001](0001-local-library.md). Across devices, the last distinct edit accepted by the server determines the current value of a mutable item. This settles ordinary conflicts without requiring the rider to reconcile versions. Repeating an accepted operation must preserve later edits. Deletions must survive reconnection of a stale browser. Preserve immutable source bytes, recorded rides and each replay’s reference to its specific route revision.

A confirmed signed-in restore merges into the named account. Insert missing items, skip identical data, and retain the account’s version on a conflict. Preserve reference integrity when applying these rules to dependent items. A second restore of the same file must have the same result. Guest restore continues to replace the local library under the validation, transaction and recording safeguards in [ADR 0006](0006-library-backup.md). These safeguards also apply to the local stage of a signed-in merge.

The [MVP brief](../briefs/optional-accounts-and-library-sync.md) defines the recovery scenarios. Production hosting and identity-provider selection remain open in [CC-87](https://github.com/derekvmcintire/OtraVelo/issues/201).
