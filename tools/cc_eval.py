#!/usr/bin/env python3
"""Local Cycling Companion workflow metrics. Standard library only. See workflow-evals.md."""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import statistics
import sys
import time

DEFAULT = Path.home() / ".local" / "state" / "cc-evals" / "metrics.sqlite3"
OUTCOMES = ("first", "reworked", "abandoned", "blocked", "open")


def natural(raw):
    n = int(raw)
    if n < 0:
        raise argparse.ArgumentTypeError("use a nonnegative integer")
    return n


def capture():
    """Stream one fresh CLI invocation. Discard event payloads after inspection."""
    start = time.monotonic()
    counts = [0, 0, 0]
    keys = ("input_tokens", "cached_input_tokens", "output_tokens")
    complete = True
    started = ended = 0
    last = None
    try:
        for line in sys.stdin:
            if not line.strip():
                continue
            try:
                event = json.loads(line)
                if not isinstance(event, dict):
                    raise ValueError()
            except ValueError:
                complete = False
                continue
            kind = event.get("type")
            if kind == "turn.started":
                started += 1
            elif kind in ("turn.failed", "error"):
                complete = False
            elif kind == "turn.completed":
                ended += 1
                usage = event.get("usage")
                if not isinstance(usage, dict) or not all(
                    type(usage.get(k)) is int and usage[k] >= 0 for k in keys
                ) or usage["cached_input_tokens"] > usage["input_tokens"]:
                    complete = False
                else:
                    counts = [a + usage[k] for a, k in zip(counts, keys)]
            elif kind == "item.completed":
                item = event.get("item")
                if isinstance(item, dict) and item.get("type") == "agent_message":
                    last = item.get("text")
    except KeyboardInterrupt:
        complete = False
    if last:
        print(last)
    if not ended or started != ended or not complete:
        counts = [None] * 3
    return (time.monotonic() - start, *counts)


def med(seq):
    return f"{statistics.median(seq):,.1f}" if seq else "n/a"


def report(db, version):
    rows = db.execute("""
        SELECT t.version,t.ticket,t.outcome,t.minutes,t.defect,count(r.id) attempts,
               sum(r.seconds) elapsed,count(r.inp) covered,
               sum(r.inp) inp,sum(r.cached) cached,sum(r.out) output
        FROM tickets t LEFT JOIN runs r USING(version,ticket)
        WHERE ? IS NULL OR t.version=?
        GROUP BY t.version,t.ticket ORDER BY t.version,t.ticket
    """, (version, version)).fetchall()
    if not rows:
        print("No matching records.")
    for label in sorted({r["version"] for r in rows}):
        group = [r for r in rows if r["version"] == label]
        print(f"\n{label}     outcome     human-min   runs    run-min   input+output   defect")
        for r in group:
            known = r["covered"] == r["attempts"] > 0
            volume = f"{r['inp'] + r['output']:,}" if known else "n/a"
            elapsed = f"{r['elapsed']/60:.1f}" if r["attempts"] else "n/a"
            human = r["minutes"] if r["minutes"] is not None else "?"
            print(f"{r['ticket']:<11} {r['outcome']:<10} {human!s:>7} {r['attempts']:>7} "
                  f"{elapsed:>10} {volume:>14}   {'yes' if r['defect'] else '-'}")
        done = [r for r in group if r["outcome"] in ("first", "reworked", "abandoned")]
        accepted = [r for r in done if r["outcome"] != "abandoned"]
        first = sum(r["outcome"] == "first" for r in accepted)
        print(f"Accepted {len(accepted)}/{len(done)} decided | open or blocked {len(group)-len(done)}"
              f" | first pass {first}/{len(accepted)} accepted | known regressions {sum(r['defect'] for r in accepted)}")
        if not accepted:
            continue
        print(f"Median human minutes per accepted ticket {med([r['minutes'] for r in accepted])}"
              f" | total human minutes on decided work / accepted {sum(r['minutes'] for r in done)/len(accepted):.1f}")
        covered = [r for r in done if r["covered"] == r["attempts"] > 0]
        print(f"Usage recorded on {len(covered)}/{len(done)} decided tickets.")
        if len(covered) == len(done):
            a, b, c = (sum(r[k] for r in done) for k in ("inp", "cached", "output"))
            print(f"Input {a:,} (cached {b:,}) | output {c:,} | input+output on decided work / accepted {(a+c)/len(accepted):,.0f}")
        else:
            print("Aggregate token volume unavailable. Check missing or incomplete runs.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT)
    sub = parser.add_subparsers(dest="action", required=True)
    stream = sub.add_parser("capture", help="read live codex exec --json from stdin")
    mark = sub.add_parser("mark", help="record or replace the ticket's cumulative review result")
    for cmd in (stream, mark):
        cmd.add_argument("version", help="cohort, e.g. v1-small")
        cmd.add_argument("ticket", help="unique task ID within cohort")
    mark.add_argument("outcome", choices=OUTCOMES)
    mark.add_argument("minutes", type=natural, help="cumulative human minutes on this ticket")
    mark.add_argument("--defect", choices=("yes","no"), help="known post-acceptance regression")
    sub.add_parser("report").add_argument("version", nargs="?")
    args = parser.parse_args()
    os.umask(0o077)
    path = args.db.expanduser()
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as db:
        db.row_factory = sqlite3.Row
        db.executescript("""
        CREATE TABLE IF NOT EXISTS tickets(
          version TEXT, ticket TEXT, outcome TEXT DEFAULT 'open', minutes INTEGER,
          defect INTEGER DEFAULT 0, PRIMARY KEY(version,ticket));
        CREATE TABLE IF NOT EXISTS runs(
          id INTEGER PRIMARY KEY, version TEXT, ticket TEXT, seconds REAL,
          inp INTEGER, cached INTEGER, out INTEGER, recorded TEXT DEFAULT CURRENT_TIMESTAMP);
        """)
        if args.action == "report":
            report(db, args.version)
            return 0
        key = args.version, args.ticket
        if args.action == "capture":
            if sys.stdin.isatty():
                parser.error("pipe a single live JSONL invocation into capture")
            metrics = capture()
            db.execute("INSERT OR IGNORE INTO tickets(version,ticket) VALUES(?,?)", key)
            db.execute("INSERT INTO runs(version,ticket,seconds,inp,cached,out) VALUES(?,?,?,?,?,?)",
                       key + metrics)
            db.execute("UPDATE tickets SET outcome='open' WHERE version=? AND ticket=?", key)
            if metrics[1] is None:
                print("Incomplete stream. Recorded run with unknown usage.", file=sys.stderr)
                return 2
            print(f"Recorded {args.ticket} | input {metrics[1]} (cached {metrics[2]}) | output {metrics[3]}", file=sys.stderr)
        else:
            db.execute("INSERT OR IGNORE INTO tickets(version,ticket) VALUES(?,?)", key)
            db.execute("UPDATE tickets SET outcome=?,minutes=? WHERE version=? AND ticket=?",
                       (args.outcome, args.minutes) + key)
            if args.defect:
                db.execute("UPDATE tickets SET defect=? WHERE version=? AND ticket=?",
                           (int(args.defect == "yes"),) + key)
    return 0


if __name__ == "__main__":
    sys.exit(main())
