"""Command line. Network access is opt-in via an exact pypi:project==version source."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import __version__, render
from .engine import Options, check
from .examples import CASES, demo
from .model import require, timestamp
from .sources import json_text, load, load_json
from .targets import discover, host, target_lines, targets

SOURCE = "dist directory, snapshot JSON or pypi:project==version"


def outputs(p: argparse.ArgumentParser) -> None:
    for key, label in (("json", "JSON"), ("markdown", "GitHub Markdown"), ("html", "offline HTML")):
        p.add_argument(f"--{key}", metavar="FILE", help=f"Write {label}. Use - for stdout")
    p.add_argument("--all", action="store_true", help="Print even unchanged targets")


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="wheelwindow", description="Audit Python wheel releases.")
    root.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = root.add_subparsers(dest="command", required=True)
    audit = commands.add_parser("check", help="Check a build or a published release")
    audit.add_argument("source", help=SOURCE)
    audit.add_argument("--base", help=f"Previous version: {SOURCE}")
    audit.add_argument("--built", help="Expected same-version dist directory or build snapshot")
    audit.add_argument("--offline", action="store_true", help="Reject pypi: sources")
    audit.add_argument(
        "--target",
        action="append",
        default=[],
        metavar="PY@PLATFORM",
        help="E.g. 3.13@win_amd64, 3.14t@manylinux_2_28_aarch64 or local. Repeatable",
    )
    audit.add_argument("--targets", metavar="FILE", type=Path, help="One target per line")
    audit.add_argument(
        "--host",
        action="append",
        default=[],
        type=Path,
        metavar="FILE",
        help="Use tags saved by wheelwindow host. Repeatable",
    )
    audit.add_argument(
        "--policy",
        choices=("any", "preserve", "require"),
        help="Default: require explicit targets, preserve with --base, else any",
    )
    audit.add_argument("--require-sdist", action="store_true", help="Require a source archive")
    audit.add_argument(
        "--include-yanked",
        action="store_true",
        help="Count yanked files for a structural comparison",
    )
    when = audit.add_mutually_exclusive_group()
    when.add_argument(
        "--after",
        type=float,
        metavar="SECONDS",
        help="Only count candidate uploads within SECONDS of its first file",
    )
    when.add_argument(
        "--at",
        metavar="TIMESTAMP",
        type=timestamp,
        help="Only count candidate uploads by an ISO timestamp with time zone",
    )
    outputs(audit)
    snapshot = commands.add_parser("snapshot", help="Save an exact, portable file inventory")
    snapshot.add_argument("source", help=SOURCE)
    snapshot.add_argument("--offline", action="store_true", help="Reject pypi: sources")
    snapshot.add_argument("-o", "--out", default="-", metavar="FILE")
    machine = commands.add_parser("host", help="Export Python version and installer tags only")
    machine.add_argument("-o", "--out", default="-", metavar="FILE")
    example = commands.add_parser("demo", help="Replay a known outcome offline")
    example.add_argument("case", choices=tuple(CASES), default="delay", nargs="?")
    outputs(example)
    return root


def evaluate(args: argparse.Namespace) -> dict:
    release = load(args.source, offline=args.offline)
    base = load(args.base, offline=args.offline) if args.base else None
    built = load(args.built, offline=args.offline) if args.built else None
    labels = list(args.target)
    if args.targets:
        labels.extend(target_lines(args.targets))
    explicit = bool(labels or args.host)
    selected = (
        targets(labels, [load_json(path) for path in args.host])
        if explicit
        else discover(base or release, args.include_yanked)
    )
    default = "require" if explicit else ("preserve" if base else "any")
    options = Options(
        policy=args.policy or default,
        after=args.after,
        at=args.at,
        include_yanked=args.include_yanked,
        require_sdist=args.require_sdist,
    )
    return check(release, selected, base=base, built=built, options=options)


def emit(path: str, value: str) -> None:
    if path == "-":
        sys.stdout.write(value)
    else:
        Path(path).write_text(value, encoding="utf-8", newline="\n")


def validate_paths(args: argparse.Namespace) -> None:
    inputs = [getattr(args, key, None) for key in ("source", "base", "built", "targets")]
    inputs.extend(getattr(args, "host", []))
    paths = {Path(x).resolve() for x in inputs if x and not str(x).startswith("pypi:")}
    seen = set()
    for key in ("out", "json", "markdown", "html"):
        path = getattr(args, key, None)
        if not path:
            continue
        output = "-" if path == "-" else Path(path).resolve()
        require(output not in seen, "Choose distinct report destinations")
        require(output not in paths, "An output would overwrite an input")
        if isinstance(output, Path):
            require(
                not output.name.lower().endswith((".whl", ".zip", ".tar.gz")),
                "Refusing to write a report over a distribution",
            )
        seen.add(output)


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        validate_paths(args)
        if args.command == "host":
            emit(args.out, json_text(host().host_dict()))
            return 0
        if args.command == "snapshot":
            emit(args.out, json_text(load(args.source, offline=args.offline).as_dict()))
            return 0
        report = demo(args.case) if args.command == "demo" else evaluate(args)
        if args.json:
            emit(args.json, json_text(report))
        if args.markdown:
            emit(args.markdown, render.markdown(report))
        if args.html:
            emit(args.html, render.html([report]))
        if "-" not in (args.json, args.markdown, args.html):
            emit("-", render.console(report, all_rows=args.all))
        return 0 if args.command == "demo" or report["summary"]["passed"] else 1
    except (OSError, ValueError, KeyError, TypeError, OverflowError, RecursionError) as exc:
        detail = " ".join(str(exc).splitlines())[:500]
        print(f"wheelwindow: {detail or type(exc).__name__}", file=sys.stderr)
        return 2
