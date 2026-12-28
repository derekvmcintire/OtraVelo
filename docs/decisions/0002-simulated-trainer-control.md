# Simulated trainer control

The ride controller reports lifecycle changes, including ticks caused by recording a sample, to one application trainer coordinator. A simulated mode command carries its target and a session-scoped command ID. The coordinator accepts one outstanding command at a time. Callers supply the simulated adapter's supported ranges and reply timeout.

A rejection retains the last acknowledged mode. Disconnect, submission failure and missing confirmation leave the acknowledged mode unknown. Reconnection requires a fresh explicit request. At workout completion the coordinator releases confirmed ERG, reconciles any pending switch and keeps recording. Pause and end request release of controlled modes. Release becomes confirmed only on the matching acknowledgment. A failed release stays visible and can be retried explicitly.

These semantics apply to the scripted adapter. The later live-equipment ticket owns protocol acquisition, hardware limits, telemetry freshness and validated hardware release behavior.
