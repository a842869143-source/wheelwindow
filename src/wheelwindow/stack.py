"""Check every explicit public pin on the same targets without resolving dependencies."""

from __future__ import annotations

import argparse
import re
from collections.abc import Callable, Iterable
from pathlib import Path

from packaging.utils import canonicalize_name
from packaging.version import Version

from . import sources
from .engine import match
from .model import MAX_FILES, Release, require
from .stack_text import format_stack
from .targets import Target, target_lines, targets

BUNDLE_SCHEMA = "wheelwindow.stack-bundle/v1"
REPORT_SCHEMA = "wheelwindow.stack/v1"
MAX_PACKAGES = 24
MAX_TARGETS = 48
MAX_PINS_BYTES = 64 * 1024
DEFAULT_TARGETS = (
    "3.13@manylinux_2_28_x86_64",
    "3.13@macosx_12_0_arm64",
    "3.13@win_amd64",
)

# Only this small ASCII grammar can authorize a request. Never interpret lines
# as URLs, filesystem references, environment variables or installer switches.
_PIN = re.compile(r"([a-zA-Z0-9_.-]{1,100})[ \t]*==[ \t]*([a-zA-Z0-9_.!-]{1,100})")


def parse_pins(text: str) -> list[str]:
    """Validate the entire list before the first request. Keep raw lines out of errors."""
    require(len(text.encode("utf-8")) <= MAX_PINS_BYTES, "Pins file exceeds 64 KiB")
    pins: dict[str, Version] = {}
    text = text.removeprefix("\ufeff").replace("\r\n", "\n")
    for number, raw in enumerate(text.split("\n"), 1):
        require("\r" not in raw, f"Line {number}: use LF or CRLF line endings")
        line = raw.strip(" \t")
        require(not line.endswith("\\"), f"Line {number}: line continuations are unsupported")
        if not line or line.startswith("#"):
            continue
        error = f"Line {number}: expected one public project==version, with no options or markers"
        value, comment, _ = line.partition("#")
        require(not comment or value.endswith((" ", "\t")), error)
        pin = _PIN.fullmatch(value.rstrip(" \t"))
        require(pin, error)
        try:
            project = canonicalize_name(pin[1], validate=True)
            version = Version(pin[2])
        except ValueError:
            raise ValueError(error) from None
        previous = pins.setdefault(project, version)
        require(previous == version, f"Line {number}: conflicting versions for the same project")
        require(len(pins) <= MAX_PACKAGES, f"Use at most {MAX_PACKAGES} distinct projects")
    require(pins, "No exact project==version pins found")
    return [f"{name}=={version}" for name, version in pins.items()]


def _validated(items: Iterable[Release]) -> list[Release]:
    releases: dict[str, Release] = {}
    count = 0
    for release in items:
        require(release.origin == "pypi", "Use public PyPI snapshots for stack")
        require(release.project not in releases, "Use one snapshot per project")
        releases[release.project] = release
        require(len(releases) <= MAX_PACKAGES, f"Use at most {MAX_PACKAGES} distinct projects")
        count += len(release.files)
        require(count <= MAX_FILES, f"Use at most {MAX_FILES} files across all releases")
    require(releases, "The stack is empty")
    return list(releases.values())


def _unpack(bundle: dict) -> list[Release]:
    require(
        isinstance(bundle, dict) and bundle.get("schema") == BUNDLE_SCHEMA,
        "Expected a v1 stack bundle",
    )
    rows = bundle.get("releases")
    require(
        isinstance(rows, list) and 1 <= len(rows) <= MAX_PACKAGES,
        f"Expected 1 to {MAX_PACKAGES} snapshots in the bundle",
    )
    return _validated(Release.from_dict(row) for row in rows)


def _read_local(paths: list[Path]) -> list[Release]:
    remaining = sources.MAX_JSON
    rows = []
    for path in paths:
        with path.open("rb") as stream:
            data = stream.read(remaining + 1)
        remaining -= len(data)
        require(remaining >= 0, "Combined snapshot input exceeds 24 MiB")
        require(
            data.removeprefix(b"\xef\xbb\xbf").lstrip().startswith(b"{"),
            "Expected snapshot JSON or a saved bundle. "
            "Review public pins before sending their names and versions with --pypi",
        )
        obj = sources.decode(data)
        if obj.get("schema") == BUNDLE_SCHEMA:
            require(len(paths) == 1, "Use a single bundle or separate PyPI snapshots")
            return _unpack(obj)
        rows.append(obj)
    return _validated(Release.from_dict(row) for row in rows)


def _package(release: Release, systems: list[Target]) -> dict:
    files = {file.filename: file for file in release.files}
    cells = []
    for target in systems:
        evidence = match(release, target, include_yanked=False)
        file = files.get(evidence["filename"])
        cells.append(
            {
                **evidence,
                "size": file.size if file else None,
                "sha256": file.sha256 if file else None,
            }
        )
    return {
        "project": release.project,
        "version": release.version,
        "sdist": any(not f.tags and not f.yanked for f in release.files),
        "cells": cells,
    }


def _column(target: Target, index: int, packages: list[dict]) -> dict:
    blocked = [p["project"] for p in packages if p["cells"][index]["status"] != "ready"]
    sizes = [p["cells"][index]["size"] for p in packages]
    # A partial sum could easily be mistaken for a complete wheelhouse.
    size = sum(sizes) if not blocked and None not in sizes else None
    return {
        "target": target.label,
        "ready": len(packages) - len(blocked),
        "blocked": blocked,
        "size": size if size is not None and size < 2**53 else None,
    }


def _report(releases: list[Release], systems: list[Target]) -> dict:
    require(1 <= len(systems) <= MAX_TARGETS, f"Use 1 to {MAX_TARGETS} targets")
    require(len({t.label for t in systems}) == len(systems), "Duplicate target")
    packages = [_package(release, systems) for release in releases]
    columns = [_column(target, i, packages) for i, target in enumerate(systems)]
    missing = sum(len(column["blocked"]) for column in columns)
    return {
        "schema": REPORT_SCHEMA,
        "targets": columns,
        "packages": packages,
        "summary": {
            "passed": missing == 0,
            "complete": sum(not column["blocked"] for column in columns),
            "blocked": len({name for column in columns for name in column["blocked"]}),
            "missing": missing,
        },
    }


def evaluate(bundle: dict, systems: list[Target]) -> dict:
    """Recompute a matrix from a portable, self-contained set of PyPI snapshots."""
    return _report(_unpack(bundle), systems)


def add_parser(commands) -> None:
    parser = commands.add_parser(
        "stack",
        help="Check a list of pinned projects across the same environments",
        description="Check wheel coverage for explicit pins. No installs or dependency resolution.",
        allow_abbrev=False,
    )
    parser.add_argument(
        "sources",
        nargs="+",
        type=Path,
        metavar="SOURCE",
        help="Saved bundle, PyPI snapshot files or one public pins file with --pypi",
    )
    parser.add_argument(
        "--pypi", action="store_true", help="Send exact public names and versions to pypi.org"
    )
    parser.add_argument("--offline", action="store_true", help="Reject network inputs")
    parser.add_argument(
        "--target",
        action="append",
        default=[],
        metavar="PY@PLATFORM",
        help="Repeatable. Defaults to CPython 3.13 on Linux x64, macOS arm64 and Windows x64",
    )
    parser.add_argument("--targets", metavar="FILE", type=Path, help="One target per line")
    parser.add_argument(
        "--host", action="append", type=Path, default=[], metavar="FILE", help="Saved host tags"
    )
    for flag, label in (
        ("save-bundle", "the replayable PyPI snapshots"),
        ("json", "the coverage report as JSON"),
        ("markdown", "GitHub Markdown"),
        ("html", "offline HTML"),
    ):
        parser.add_argument(f"--{flag}", metavar="FILE", help=f"Write {label}. Use - for stdout")


def _systems(args: argparse.Namespace, projects: list[str]) -> list[Target]:
    labels = list(args.target)
    if args.targets:
        # A plan tied to one release must not silently define another project's contract.
        scope = projects[0] if len(projects) == 1 else "a multi-project stack"
        labels.extend(target_lines(args.targets, scope))
    if not labels and not args.host:
        labels.extend(DEFAULT_TARGETS)
    require(len(labels) + len(args.host) <= MAX_TARGETS, f"Use at most {MAX_TARGETS} targets")
    return targets(labels, [sources.load_json(path) for path in args.host])


def inspect_stack(args: argparse.Namespace) -> tuple[dict, dict]:
    """Capture once so the CLI and GitHub Action can both save the exact inputs checked."""
    require(1 <= len(args.sources) <= MAX_PACKAGES, f"Use at most {MAX_PACKAGES} inputs")
    if args.pypi:
        require(not args.offline, "Offline mode blocks --pypi. Use a saved bundle instead")
        require(len(args.sources) == 1, "Pass one public pins file with --pypi")
        with args.sources[0].open("rb") as stream:
            data = stream.read(MAX_PINS_BYTES + 1)
        require(len(data) <= MAX_PINS_BYTES, "Pins file exceeds 64 KiB")
        pins = parse_pins(data.decode("utf-8"))
        systems = _systems(args, [pin.partition("==")[0] for pin in pins])
        releases = _validated(sources.fetch_pypi(pin) for pin in pins)
    else:
        releases = _read_local(args.sources)
        systems = _systems(args, [release.project for release in releases])

    bundle = {"schema": BUNDLE_SCHEMA, "releases": [r.as_dict() for r in releases]}
    return _report(releases, systems), bundle


def run(args: argparse.Namespace, emit: Callable[[str, str], None]) -> int:
    report, bundle = inspect_stack(args)
    if args.save_bundle:
        emit(args.save_bundle, sources.json_text(bundle))
    if args.json:
        emit(args.json, sources.json_text(report))
    if args.markdown:
        emit(args.markdown, format_stack(report, markdown=True))
    if args.html:
        from .workbench import stack_html

        emit(args.html, stack_html(report))
    if "-" not in (args.save_bundle, args.json, args.markdown, args.html):
        emit("-", format_stack(report))
    return 0 if report["summary"]["passed"] else 1
