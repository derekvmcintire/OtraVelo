"""Verify the normal and paused-ending synthetic exports with fitdecode==0.11.0."""
from datetime import datetime, timedelta, timezone
from sys import argv

import fitdecode


def read_messages(path):
    with fitdecode.FitReader(path, check_crc=fitdecode.CrcCheck.RAISE) as reader:
        return [frame for frame in reader if isinstance(frame, fitdecode.FitDataMessage)]


def values(messages, name, *fields):
    return [tuple(message.get_value(field) for field in fields)
            for message in messages if message.name == name]


def verify(path, ends_paused):
    start = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)

    def at(seconds):
        return start + timedelta(seconds=seconds)

    messages = read_messages(path)
    records = [(at(1), 185, 85, 145)]
    events = [(start, "timer", "start"), (at(1), "timer", "stop_all")]
    order = ["file_id", "event", "record", "event"]
    elapsed, timer, end = 3, 1, at(3)
    if not ends_paused:
        records += [(at(3), None, None, None), (at(4), 0, 0, None)]
        events += [(at(3), "timer", "start"), (at(4), "timer", "stop_all")]
        order += ["event", "record", "record", "event"]
        elapsed, timer, end = 4.5, 2.5, at(4)

    assert [message.name for message in messages] == order + ["lap", "session", "activity"]
    assert values(messages, "file_id", "type", "time_created") == [("activity", start)]
    assert values(messages, "record", "timestamp", "power", "cadence", "heart_rate") == records
    assert values(messages, "event", "timestamp", "event", "event_type") == events
    for name in ("lap", "session"):
        assert values(messages, name, "start_time", "timestamp", "total_elapsed_time",
                      "total_timer_time", "sport", "sub_sport") == [
            (start, end, elapsed, timer, "cycling", "virtual_activity"),
        ]
    assert values(messages, "session", "first_lap_index", "num_laps") == [(0, 1)]
    assert values(messages, "activity", "timestamp", "num_sessions", "total_timer_time") == [
        (end, 1, timer),
    ]


if __name__ == "__main__":
    normal, paused = argv[1:]
    verify(normal, ends_paused=False)
    verify(paused, ends_paused=True)
    print("2 synthetic FIT exports verified with strict CRC checks")
