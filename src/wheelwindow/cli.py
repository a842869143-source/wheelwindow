"""Command line. Network access is opt-in through explicit PyPI inputs."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import __version__, budget, render
from .changes import changes, format_changes
from .engine import Options, check
from .examples import CASES, demo
from .history import format_history, history, read_history
from .model import require, timestamp
from .plan import plan
from .sources import json_text, load, load_json
from .targets import Target, discover, host, target_lines, targets

SOURCE = "dist directory, snapshot JSON or pypi:project==version"


def outputs(p: argparse.ArgumentParser) -> None:
    for key, label in (("json", "JSON"), ("markdown", "GitHub Markdown"), ("html", "offline HTML")):
        p.add_argument(f"--{key}", metavar="FILE", help=f"Write {label}. Use - for stdout")
    p.add_argument("--all", action="store_true", help="Print even unchanged targets")


def selection(audit: argparse.ArgumentParser) -> None:
    audit.add_argument("--require-sdist", action="store_true", help="Require a source archive")
    audit.add_argument("--offline", action="store_true", help="Reject network inputs")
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


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="wheelwindow", description="Audit Python wheel releases.")
    root.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = root.add_subparsers(dest="command", required=True)
    audit = commands.add_parser("check", help="Check a build or a published release")
    audit.add_argument("source", help=SOURCE + " or pypi:from-build with --built")
    audit.add_argument("--base", help=f"Previous version: {SOURCE}")
    audit.add_argument("--built", help="Expected same-version dist directory or build snapshot")
    selection(audit)
    audit.add_argument(
        "--policy",
        choices=("any", "preserve", "require"),
        help="Default: require explicit targets, preserve with --base, else any",
    )
    audit.add_argument("--file-limit", help="Maximum staged file size, e.g. 100MiB")
    audit.add_argument("--project-limit", help="Maximum projected total, e.g. 10GiB")
    audit.add_argument("--project-used", help="Bytes already in use, or pypi for a public estimate")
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
    draft = commands.add_parser("plan", help="Draft a targets file from a known-good release")
    draft.add_argument("source", help=SOURCE)
    draft.add_argument(
        "--python",
        action="append",
        default=[],
        help="Limit to a minor, e.g. 3.12 or 3.14t. Repeatable",
    )
    draft.add_argument("--offline", action="store_true", help="Reject network inputs")
    draft.add_argument("-o", "--out", default="-", metavar="FILE")
    past = commands.add_parser("history", help="Replay a fixed support list across releases")
    past.add_argument(
        "sources", nargs="+", help="pypi:project, or exact PyPI sources or saved public snapshots"
    )
    selection(past)
    choose = past.add_mutually_exclusive_group()
    choose.add_argument(
        "--last", type=int, help="Newest stable versions by PEP 440 (default 6, max 24)"
    )
    choose.add_argument(
        "--versions", nargs="+", help="Exact indexed versions in the order supplied"
    )
    past.add_argument(
        "--after", type=int, default=300, help="Seconds after first listed upload (default 300)"
    )
    past.add_argument("--json", metavar="FILE", help="Write history JSON. Use - for stdout")
    past.add_argument("--markdown", metavar="FILE", help="Write Markdown. Use - for stdout")
    past.add_argument("--html", metavar="FILE", help="Write offline comparison. Use - for stdout")
    diff = commands.add_parser("changes", help="Compare two file lists for the same PyPI version")
    diff.add_argument("base", metavar="BEFORE", help="Saved PyPI snapshot JSON")
    diff.add_argument("source", metavar="AFTER", help="Snapshot JSON or pypi:project==version")
    diff.add_argument("--offline", action="store_true", help="Reject network inputs")
    diff.add_argument("--json", metavar="FILE", help="Write file changes. Use - for stdout")
    diff.add_argument("--markdown", metavar="FILE", help="Write Markdown. Use - for stdout")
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


def selected_targets(args: argparse.Namespace, project: str) -> list[Target]:
    labels = list(args.target)
    if args.targets:
        labels.extend(target_lines(args.targets, project))
    return targets(labels, [load_json(path) for path in args.host])


def evaluate(args: argparse.Namespace) -> dict:
    built = load(args.built, offline=args.offline) if args.built else None
    if built:
        require(built.origin == "dist", "--built requires a build directory or receipt")
    source = args.source
    if source == "pypi:from-build":
        require(built, "pypi:from-build requires --built")
        source = f"pypi:{built.project}=={built.version}"
    release = load(source, offline=args.offline)
    base = load(args.base, offline=args.offline) if args.base else None
    explicit = bool(args.target or args.targets or args.host)
    selected = (
        selected_targets(args, release.project)
        if explicit
        else discover(base or release, args.include_yanked, candidate=release if base else None)
    )
    default = "require" if explicit else ("preserve" if base else "any")
    options = Options(
        policy=args.policy or default,
        after=args.after,
        at=args.at,
        include_yanked=args.include_yanked,
        require_sdist=args.require_sdist,
    )
    report = check(release, selected, base=base, built=built, options=options)
    if any(value is not None for value in (args.file_limit, args.project_limit, args.project_used)):
        budget.apply_budget(
            report,
            budget.assess(
                release,
                file_limit=args.file_limit,
                project_limit=args.project_limit,
                project_used=args.project_used,
                offline=args.offline,
            ),
        )
    return report


def emit(path: str, value: str) -> None:
    if path == "-":
        sys.stdout.write(value)
    else:
        Path(path).write_text(value, encoding="utf-8", newline="\n")


def validate_paths(args: argparse.Namespace) -> None:
    inputs = [getattr(args, key, None) for key in ("source", "base", "built", "targets")]
    inputs.extend(getattr(args, "host", []))
    inputs.extend(getattr(args, "sources", []))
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
        if args.command == "plan":
            emit(args.out, plan(load(args.source, offline=args.offline), args.python))
            return 0
        if args.command == "changes":
            require(not args.base.startswith("pypi:"), "Use a saved PyPI snapshot as BEFORE")
            before = load(args.base, offline=True)
            require(before.origin == "pypi", "Use a saved PyPI snapshot as BEFORE")
            result = changes(before, load(args.source, offline=args.offline))
            if args.json:
                emit(args.json, json_text(result))
            if args.markdown:
                emit(args.markdown, format_changes(result, markdown=True))
            if "-" not in (args.json, args.markdown):
                emit("-", format_changes(result))
            return 1 if result["rows"] else 0
        if args.command == "history":
            require(
                args.target or args.targets or args.host,
                "Choose --targets, --target or --host for history",
            )
            releases, skipped = read_history(
                args.sources, offline=args.offline, last=args.last, versions=args.versions
            )
            result = history(
                releases,
                selected_targets(args, releases[0].project),
                after=args.after,
                require_sdist=args.require_sdist,
                skipped=skipped,
            )
            if args.json:
                emit(args.json, json_text(result))
            if args.markdown:
                emit(args.markdown, format_history(result, markdown=True))
            if args.html:
                from .history_view import history_html

                emit(args.html, history_html(result))
            if "-" not in (args.json, args.markdown, args.html):
                emit("-", format_history(result))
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
