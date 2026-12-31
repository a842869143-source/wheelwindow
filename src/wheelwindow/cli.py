"""Command line. Network access requires explicit PyPI or GitHub inputs."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import __version__, budget, footprint, render, stack
from .changes import changes, format_changes
from .channels import fetch_github, format_reconciliation, reconcile
from .engine import Options, check
from .examples import CASES, FILE_CASES, demo, file_demo, footprint_demo, stack_demo
from .history import format_history, history, read_history
from .model import Release, require, timestamp
from .plan import plan
from .sources import json_text, load, load_json
from .targets import Target, discover, host, target_lines, targets

SOURCE = "dist directory, snapshot JSON or pypi:project==version"


def outputs(p: argparse.ArgumentParser) -> None:
    for key, label in (("json", "JSON"), ("markdown", "GitHub Markdown"), ("html", "offline HTML")):
        p.add_argument(f"--{key}", metavar="FILE", help=f"Write {label}. Use - for stdout")
    p.add_argument(
        "--all", action="store_true", help="Print even unchanged targets or matching files"
    )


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
    root = argparse.ArgumentParser(
        prog="wheelwindow",
        description="Check Python wheel coverage, contents, size and release timing.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Try offline\n"
            "  wheelwindow demo stack --html stack.html\n"
            "  wheelwindow demo footprint --html size.html\n"
            "  wheelwindow demo files --html files.html\n"
            "  wheelwindow demo delay --html replay.html\n"
            "  wheelwindow check dist/ --target 3.13@win_amd64 --offline\n\n"
            "Public metadata\n"
            "  wheelwindow stack requirements.txt --pypi --target 3.12@win_amd64\n"
            "  wheelwindow reconcile pypi:spacy==3.8.14 --github explosion/spaCy --tag release-v3.8.14\n"
            "  wheelwindow history pypi:pandas --last 3 --target 3.12@win_amd64\n"
        ),
    )
    root.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = root.add_subparsers(dest="command", required=True)
    stack.add_parser(commands)
    footprint.add_parser(commands, outputs)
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
    pair = commands.add_parser(
        "reconcile", help="Compare public GitHub Release assets with PyPI filenames and SHA-256"
    )
    pair.add_argument("source", help="pypi:project==version or a saved PyPI snapshot")
    github = pair.add_mutually_exclusive_group(required=True)
    github.add_argument("--github", metavar="OWNER/REPO", help="Public repository, requires --tag")
    github.add_argument("--github-snapshot", type=Path, metavar="FILE", help="Saved GitHub JSON")
    pair.add_argument("--tag", help="Exact GitHub release tag, e.g. v1.2.3")
    pair.add_argument(
        "--allow-github-only",
        action="append",
        default=[],
        metavar="FILENAME",
        help="Allow one exact distribution listed only on GitHub. Repeatable",
    )
    pair.add_argument("--offline", action="store_true", help="Require two saved snapshots")
    pair.add_argument(
        "--save-github", metavar="FILE", help="Save GitHub inventory. Use - for stdout"
    )
    pair.add_argument("--save-pypi", metavar="FILE", help="Save PyPI snapshot. Use - for stdout")
    outputs(pair)
    snapshot = commands.add_parser("snapshot", help="Save an exact, portable file inventory")
    snapshot.add_argument("source", help=SOURCE)
    snapshot.add_argument("--offline", action="store_true", help="Reject pypi: sources")
    snapshot.add_argument("-o", "--out", default="-", metavar="FILE")
    machine = commands.add_parser("host", help="Export Python version and installer tags only")
    machine.add_argument("-o", "--out", default="-", metavar="FILE")
    example = commands.add_parser("demo", help="Replay a known outcome offline")
    example.add_argument(
        "case",
        choices=("stack", "footprint", *CASES, *FILE_CASES),
        default="delay",
        nargs="?",
        help="Try pinned packages (stack), wheel size (footprint), file checks (files, digest, synced) or an upload replay.",
    )
    outputs(example)
    return root


def selected_targets(args: argparse.Namespace, project: str) -> list[Target]:
    labels = list(args.target)
    if args.targets:
        labels.extend(target_lines(args.targets, project))
    return targets(labels, [load_json(path) for path in args.host])


def prepare_check(args: argparse.Namespace) -> tuple[str, Release | None, Release | None]:
    """Resolve the candidate and load the comparison inputs once, even for CI polling."""
    built = load(args.built, offline=args.offline) if args.built else None
    if built:
        require(built.origin == "dist", "--built requires a build directory or receipt")
    source = args.source
    if source == "pypi:from-build":
        require(built, "pypi:from-build requires --built")
        source = f"pypi:{built.project}=={built.version}"
    base = load(args.base, offline=args.offline) if args.base else None
    return source, base, built


def evaluate(args: argparse.Namespace) -> dict:
    source, base, built = prepare_check(args)
    return evaluate_release(args, load(source, offline=args.offline), base, built)


def evaluate_release(
    args: argparse.Namespace, release: Release, base: Release | None, built: Release | None
) -> dict:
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
    inputs.append(getattr(args, "github_snapshot", None))
    inputs.extend(getattr(args, "host", []))
    inputs.extend(getattr(args, "sources", []))
    paths = {
        Path(x).resolve()
        for x in inputs
        if x and not (isinstance(x, str) and x.startswith("pypi:"))
    }
    seen = set()
    for key in ("out", "json", "markdown", "html", "save_github", "save_pypi", "save_bundle"):
        path = getattr(args, key, None)
        if not path:
            continue
        output = "-" if path == "-" else Path(path).resolve()
        require(output not in seen, "Choose distinct report destinations")
        require(output not in paths, "An output would overwrite an input")
        if isinstance(output, Path):
            # resolve() follows symlinks, but hard links can alias another file.
            require(
                not output.exists() or output.stat().st_nlink <= 1,
                "Refusing to overwrite a hard-linked report destination",
            )
            require(
                not output.name.lower().endswith((".whl", ".zip", ".tar.gz")),
                "Refusing to write a report over a distribution",
            )
        seen.add(output)


def compare_channels(args: argparse.Namespace) -> int:
    if args.github_snapshot is None:
        require(not args.offline, "Offline mode needs --github-snapshot instead of --github")
        require(args.tag, "Use --tag with --github")
    else:
        require(args.tag is None, "A GitHub snapshot already specifies a tag")
        require(not args.save_github, "Use --save-github with --github")
    release = (
        load(args.source, offline=args.offline)
        if args.source.startswith("pypi:")
        else Release.from_dict(load_json(Path(args.source)))
    )
    require(release.origin == "pypi", "Use a PyPI snapshot or an exact pypi:project==version")
    github = (
        load_json(args.github_snapshot)
        if args.github_snapshot is not None
        else fetch_github(args.github, args.tag)
    )
    result = reconcile(release, github, allow_github_only=args.allow_github_only)
    if args.save_github:
        emit(args.save_github, json_text(github))
    if args.save_pypi:
        emit(args.save_pypi, json_text(release.as_dict()))
    write_comparison(args, result)
    return 0 if result["summary"]["passed"] else 1


def write_comparison(args: argparse.Namespace, result: dict) -> None:
    if args.json:
        emit(args.json, json_text(result))
    if args.markdown:
        emit(args.markdown, format_reconciliation(result, markdown=True, all_files=args.all))
    if args.html:
        from .channels_view import html

        emit(args.html, html(result))
    destinations = ("save_github", "save_pypi", "json", "markdown", "html")
    if all(getattr(args, key, None) != "-" for key in destinations):
        emit("-", format_reconciliation(result, all_files=args.all))


def write_workbench_demo(args: argparse.Namespace) -> None:
    if args.case == "stack":
        from .stack_text import format_stack as describe
        from .workbench import stack_html as html

        result = stack_demo()
    else:
        from functools import partial

        from .workbench import footprint_html as html

        describe = partial(footprint.format_footprint, all_files=args.all)
        result = footprint_demo()
    if args.json:
        emit(args.json, json_text(result))
    if args.markdown:
        emit(args.markdown, describe(result, markdown=True))
    if args.html:
        emit(args.html, html(result))
    if "-" not in (args.json, args.markdown, args.html):
        emit("-", describe(result))


def main(argv: list[str] | None = None) -> int:
    # Windows pipes and files can inherit a legacy locale. Keep redirected
    # Markdown, JSON and self-contained HTML in the same encoding as --out.
    if not sys.stdout.isatty() and hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    args = parser().parse_args(argv)
    try:
        validate_paths(args)
        if args.command == "stack":
            return stack.run(args, emit)
        if args.command == "footprint":
            return footprint.run(args, emit)
        if args.command == "host":
            emit(args.out, json_text(host().host_dict()))
            return 0
        if args.command == "snapshot":
            emit(args.out, json_text(load(args.source, offline=args.offline).as_dict()))
            return 0
        if args.command == "plan":
            emit(args.out, plan(load(args.source, offline=args.offline), args.python))
            return 0
        if args.command == "reconcile":
            return compare_channels(args)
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
        if args.command == "demo" and args.case in FILE_CASES:
            write_comparison(args, file_demo(args.case))
            return 0
        if args.command == "demo" and args.case in ("stack", "footprint"):
            write_workbench_demo(args)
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
