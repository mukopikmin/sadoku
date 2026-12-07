#!/usr/bin/env python3
"""Track verified one-way syncs and reserve writes across agent runs."""

import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from uuid import uuid4


SCHEMA = """
CREATE TABLE IF NOT EXISTS mappings (
    source TEXT NOT NULL,
    service TEXT NOT NULL,
    target TEXT NOT NULL,
    destination_id TEXT,
    source_hash TEXT,
    destination_hash TEXT,
    generation INTEGER NOT NULL,
    pending_token TEXT UNIQUE,
    pending_source_hash TEXT,
    pending_destination_hash TEXT,
    PRIMARY KEY (source, service, target),
    UNIQUE (service, destination_id)
)
"""


def fingerprint(value):
    if re.fullmatch(r"[0-9a-f]{64}", value) is None:
        raise argparse.ArgumentTypeError("expected a lowercase SHA-256 digest")
    return value


def target_selector(value):
    kind, separator, identifier = value.partition(":")
    if kind not in ("id", "new") or not separator or not identifier.strip():
        raise argparse.ArgumentTypeError("expected id:<document-id> or new:<parent-key>")
    return value


def make_parser():
    default_directory = os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--state", type=Path,
        default=Path(default_directory) / "sadoku/document-sync.sqlite3",
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("digest").add_argument("file", type=Path)
    for name in ("lookup", "begin"):
        command = commands.add_parser(name)
        command.add_argument("source", type=Path)
        command.add_argument("service", choices=("google-docs", "notion"))
        command.add_argument("target", type=target_selector)
        if name == "begin":
            command.add_argument("--generation", type=int, required=True)
            command.add_argument("--source-hash", type=fingerprint, required=True)
            command.add_argument("--destination-hash", type=fingerprint)
    bind = commands.add_parser("bind")
    bind.add_argument("token")
    bind.add_argument("destination_id")
    bind.add_argument("--destination-hash", type=fingerprint)
    finish = commands.add_parser("finish")
    finish.add_argument("token")
    finish.add_argument("destination_hash", type=fingerprint)
    commands.add_parser("cancel").add_argument("token")
    return parser


def find_mapping(database, args):
    mapping = database.execute(
        "SELECT * FROM mappings WHERE source = ? AND service = ? AND target = ?",
        (args.source, args.service, args.target),
    ).fetchone()
    if mapping is None and args.target.startswith("id:"):
        mapping = database.execute(
            "SELECT * FROM mappings WHERE service = ? AND destination_id = ?",
            (args.service, args.target[3:]),
        ).fetchone()
        if mapping is not None and mapping["source"] != args.source:
            raise ValueError("destination is already mapped to another source")
    return mapping


def result(status, mapping=None):
    return {"status": status, "mapping": dict(mapping) if mapping is not None else None}


def begin(database, args, mapping):
    generation = mapping["generation"] if mapping is not None else 0
    if generation != args.generation:
        return result("stale", mapping)
    if mapping is not None and mapping["pending_token"]:
        return result("pending", mapping)

    destination_id = mapping["destination_id"] if mapping is not None else None
    if args.target.startswith("id:"):
        destination_id = args.target[3:]
    if destination_id is not None and args.destination_hash is None:
        return result("destination-unavailable", mapping)
    if destination_id is None and args.destination_hash is not None:
        raise ValueError("a destination fingerprint requires a known destination ID")
    if mapping is not None and mapping["destination_hash"] is not None:
        if mapping["destination_hash"] != args.destination_hash:
            return result("conflict", mapping)
        if mapping["source_hash"] == args.source_hash:
            return result("unchanged", mapping)

    token = uuid4().hex
    if mapping is None:
        database.execute(
            "INSERT INTO mappings (source, service, target, destination_id, generation)"
            " VALUES (?, ?, ?, ?, 0)",
            (args.source, args.service, args.target, destination_id),
        )
    target = mapping["target"] if mapping is not None else args.target
    database.execute(
        "UPDATE mappings SET generation = generation + 1, pending_token = ?,"
        " pending_source_hash = ?, pending_destination_hash = ?"
        " WHERE source = ? AND service = ? AND target = ?",
        (token, args.source_hash, args.destination_hash, args.source, args.service, target),
    )
    return result("ready", find_mapping(database, args))


def by_token(database, token):
    return database.execute(
        "SELECT * FROM mappings WHERE pending_token = ?", (token,),
    ).fetchone()


def update_reservation(database, args):
    mapping = by_token(database, args.token)
    if mapping is None:
        raise ValueError("unknown pending operation")

    if args.command == "bind":
        if not args.destination_id.strip():
            raise ValueError("destination ID is empty")
        if mapping["destination_id"] not in (None, args.destination_id):
            raise ValueError("pending operation already has a different destination")
        observed_hash = mapping["pending_destination_hash"]
        if args.destination_hash is not None and observed_hash not in (None, args.destination_hash):
            raise ValueError("pending operation already has a different pre-write fingerprint")
        database.execute(
            "UPDATE mappings SET destination_id = ?, pending_destination_hash = ?"
            " WHERE pending_token = ?",
            (args.destination_id, observed_hash or args.destination_hash, args.token),
        )
        return result("bound", by_token(database, args.token))

    if args.command == "cancel" and mapping["destination_hash"] is None:
        if mapping["destination_id"] is None or mapping["target"].startswith("id:"):
            database.execute("DELETE FROM mappings WHERE pending_token = ?", (args.token,))
            return result("cancelled")

    if args.command == "finish":
        if mapping["destination_id"] is None:
            raise ValueError("bind a destination before completing the operation")
        database.execute(
            "UPDATE mappings SET source_hash = pending_source_hash, destination_hash = ?"
            " WHERE pending_token = ?", (args.destination_hash, args.token),
        )

    database.execute(
        "UPDATE mappings SET pending_token = NULL, pending_source_hash = NULL,"
        " pending_destination_hash = NULL WHERE pending_token = ?", (args.token,),
    )
    return result("finished" if args.command == "finish" else "cancelled")


def run(database, args):
    if args.command in ("lookup", "begin"):
        args.source = str(args.source.resolve())
        mapping = find_mapping(database, args)
        if args.command == "lookup":
            return result("found" if mapping is not None else "unmapped", mapping)
        return begin(database, args, mapping)
    return update_reservation(database, args)


def main():
    parser = make_parser()
    args = parser.parse_args()
    try:
        if args.command == "digest":
            print(hashlib.sha256(args.file.read_bytes()).hexdigest())
            return 0

        args.state.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            fd = os.open(args.state, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError:
            pass
        else:
            os.close(fd)
        with closing(sqlite3.connect(args.state)) as database, database:
            database.row_factory = sqlite3.Row
            database.execute(SCHEMA)
            if args.command != "lookup":
                database.execute("BEGIN IMMEDIATE")
            output = run(database, args)
        print(json.dumps(output))
        return 0
    except (OSError, RuntimeError, ValueError, sqlite3.Error) as error:
        print(f"{parser.prog}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
