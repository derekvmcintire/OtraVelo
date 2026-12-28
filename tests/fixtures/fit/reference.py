"""Print the fixture's expected normalized output with fitdecode==0.11.0."""
import json
from pathlib import Path

import fitdecode

records = []
timer_events = []
fixture = Path(__file__).with_name("synthetic-activity.fit")
with fitdecode.FitReader(fixture, check_crc=fitdecode.CrcCheck.RAISE) as reader:
    for frame in reader:
        if not isinstance(frame, fitdecode.FitDataMessage):
            continue
        if frame.name == "record":
            latitude = frame.get_value("position_lat")
            longitude = frame.get_value("position_long")
            records.append({
                "timestampMs": int(frame.get_value("timestamp").timestamp() * 1000),
                "position": None if latitude is None or longitude is None else {
                    "latitudeDeg": latitude * 180 / 2**31,
                    "longitudeDeg": longitude * 180 / 2**31,
                },
                "elevationM": frame.get_value("altitude"),
                "distanceM": frame.get_value("distance"),
                "powerW": frame.get_value("power"),
                "speedMps": frame.get_value("speed"),
                "cadenceRpm": frame.get_value("cadence"),
                "heartRateBpm": frame.get_value("heart_rate"),
            })
        elif frame.name == "event" and frame.get_value("event") == "timer":
            timer_events.append({
                "timestampMs": int(frame.get_value("timestamp").timestamp() * 1000),
                "type": frame.get_value("event_type"),
            })

print(json.dumps({"records": records, "timerEvents": timer_events}, indent=2))
