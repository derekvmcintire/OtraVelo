# Offline app shell

The production Vite build emits a service worker with the complete app shell, including the entry document, lazy chunks, styles, manifest, and icons. Chrome installs the app from a stable loopback URL. Serving the same cached build for the root and its query-string views lets the library, workout tools, and Bluetooth diagnostic surface reopen after the local preview server stops.

Installation completes only after the full shell is cached. The browser activates updates after the previous version is no longer controlling any open windows. Activation removes older caches for this scope. Development builds skip worker registration.

Cache Storage contains build assets. Ride data, imported files, and settings stay in IndexedDB within the same browser profile and origin. No data moves between profiles unless the rider exports and restores a backup.
