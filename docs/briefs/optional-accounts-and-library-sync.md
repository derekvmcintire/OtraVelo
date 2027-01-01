# Optional accounts and full-library sync brief

## User and outcome

An OtraVelo rider can use the app offline as a guest or sign in to carry their library across devices. A guest understands where their data lives and how to back it up. A signed-in rider can move to a clean browser, recover a completed ride with its full recording, and ride a previously saved workout.

Full-library recovery on a second device is the MVP release criterion. Syncing one workout between two browsers is the first implementation milestone.

## Scope

- **Offline riding.** After initial setup, riders can start a locally available workout, control the trainer, record and finish a ride, reopen local history, and export a backup while signed out or disconnected.
- **Accounts.** Support email/password with password recovery and Google sign-in. On first sign-in, identify the destination account and let the rider choose whether to merge their existing guest library. Keep each account’s records and pending uploads isolated on shared browsers.
- **Full-library sync.** Include rider profiles, portable preferences, workout and route revisions, replays and their pinned route versions, original imported files, activity summaries, and full recordings. A second device can show library entries and summaries first, then fetch larger files when opened or selected for offline use.
- **Backup and restore.** Keep FIT and GPX import and the portable library backup. Guests can replace their local library from a validated backup. Signed-in riders can explicitly merge a backup into their account.
- **Follow-up work.** Cycling-platform connections, automatic imports, and Google Drive backups are separate projects. The MVP keeps active recording, trainer commands, and Bluetooth permissions on the riding device.

## Constraints and prerequisites

- Start at **$0 recurring service cost**, with a paid upgrade path if usage warrants it. The expected early audience is fewer than 100 riders. Launch without a fixed ride-count cap. Measure representative recording sizes, total stored bytes, and transfer usage before choosing a warning threshold.
- Keep IndexedDB as the first destination for local saves. A network failure, expired login, service pause, or quota limit can delay sync. The rider must still be able to finish and keep a ride, and see which items are waiting to upload.
- The proposed backend is **Supabase Free**, with Postgres for library records and revisions and private object storage for recordings and source files. Its published free allowance includes 500 MB of database space and 1 GB of file storage, and a project can pause after a week of low activity. Recheck allowances before rollout. [Supabase pricing](https://supabase.com/pricing)
- CC-87 covers the architecture decision and calls for no provisioning or data upload during that review. Implementation follows the decision. Project conventions are in the [engineering standards](https://github.com/derekvmcintire/OtraVelo/blob/main/docs/engineering-standards.md).

## Acceptance examples

| Situation and action | Expected result |
|---|---|
| A guest saves their first workout or ride. | The app offers **Export backup** and explains, “Your library is saved in this browser. Clearing browser data or losing this device can erase it. Export a backup file to keep a copy.” |
| After initial setup, a guest disconnects, completes a simulated ride, closes the app, and reopens it offline. | The completed ride appears once in history with its recording. The rider can export a library backup. |
| A rider signs in with an existing guest library on browser A, confirms the merge, then signs in on clean browser B. | B shows their profile, preferences, library, and history. The rider can retrieve an original file, open a full ride recording, and download a workout and its dependencies for offline use. |
| Two browsers edit the same workout offline and reconnect in sequence. | Both converge on the last edit accepted by the server. Retrying an acknowledged edit creates no duplicate and does not overwrite a later change. A stale browser cannot silently recreate a deleted item. |
| Connectivity drops midway through uploading a finished ride. | The complete recording remains available locally. The app shows the upload as pending and retries when service returns. The ride appears as synced only after the full recording is retrievable. |
| Rider A signs out with an upload pending and rider B signs in on the same browser. | B cannot see A’s private library or receive A’s upload. A’s pending data can resume syncing when A signs back in. |
| A signed-in rider selects an older backup. | Before writing, the app names the destination account, explains the merge, and offers cancellation or sign-out for a guest-only restore. On confirmation, it adds missing items, skips identical items, and preserves current account versions on conflicts. Restoring the file twice produces the same library. |
| A rider selects a corrupt backup or tries to restore during an active recording. | Validation or the recording lock stops the restore before it changes the library. The active ride can finish normally. |

## Decisions and planning readiness

- **Ready for planning — riding, sync, and recovery.** Build in order: guest backup messaging and account isolation, one workout synced end to end, full-library transfer, then signed-in backup merge. Use server acceptance order for competing edits to mutable items. Preserve recorded ride contents and historical references.
- **Ready for planning — acceptance testing.** Automate the two-browser sync, retry, restore, and account-switching cases. Before release, manually exercise real sign-in and recovery emails, a simulated offline ride, and an interrupted upload of a representative long recording.
- **Blocked for planning — production sign-in setup.** Email/password and Google are settled. The recommended implementation is Supabase Auth with a transactional email sender for verification and recovery. Confirm a usable sending domain and a $0 email service. Firebase Auth with Supabase storage is the alternative if Firebase-managed emails are preferable. It adds identity and permission mapping between providers. Choose the provider before planning production auth configuration. [Supabase email setup](https://supabase.com/docs/guides/auth/auth-smtp) · [Firebase Auth with Supabase](https://supabase.com/docs/guides/auth/third-party/firebase-auth)
- **Blocked for planning — production backend deployment.** Record the CC-87 architecture decision after comparing the proposed Supabase setup with Firebase and the current local backup workflow. Confirm the free-tier pause is acceptable and estimate capacity using measured ride sizes. Provider-independent library and sync behavior is ready to plan.

## Sources

- [CC-87 account and storage review](https://github.com/derekvmcintire/OtraVelo/issues/201)
- [CC-29 portable backup and restore](https://github.com/derekvmcintire/OtraVelo/issues/29) · [ADR 0006 — Portable library backup](https://github.com/derekvmcintire/OtraVelo/blob/main/docs/decisions/0006-library-backup.md)
- [CC-30 offline restart and ride](https://github.com/derekvmcintire/OtraVelo/issues/30) · [ADR 0007 — Offline app shell](https://github.com/derekvmcintire/OtraVelo/blob/main/docs/decisions/0007-offline-app-shell.md)
