# Rider settings and ride snapshots

Version 2 of the local library adds a settings store with a single rider key. Its versioned value holds FTP (optional), masses in kilograms, bike type, display units and separate last-used replay, custom and free ride preferences. The upgrade retains existing sources and definitions. Saves compare the loaded revision in one transaction so a stale settings tab cannot overwrite another edit.

When a profile is supplied to a session, the recorder copies the profile, physics coefficients and preset version for the ride. Recorded metrics use that FTP, including an explicitly unset FTP. Older recordings can still use their caller-supplied FTP.
