# Remembered simulated device setup

Store a version 1 device setup in browser-local preferences under `otravelo.device-setup.v1`. It contains selected role identities, intentionally cleared roles and explicitly disconnected device identities. It does not store live connections, readings, trainer targets or credentials. This is a small origin-local preference rather than library data: library backups do not transfer device identities or permissions.

On startup, retain saved role identities even when the device is absent or reconnection is not permitted. Only reconnect selected, available identities when the adapter permits it; never reconnect explicitly disconnected devices. Automatic suggestions only fill untouched, unassigned roles with exactly one connected candidate. Manual choices (including clearing a role) take precedence. No trainer commands are sent on restoration. Real Bluetooth permission and connectivity behavior remains equipment work under CC-31.

Invalid saved values are not used; unavailable storage does not prevent an in-memory pairing session.
