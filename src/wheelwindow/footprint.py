"""Explain the bytes in a wheel, optionally against a comparable previous build."""

from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path

from .budget import byte_count
from .footprint_archive import Member, Wheel, read_wheel
from .model import require
from .sources import json_text

SCHEMA = "wheelwindow.footprint/v1"
NATIVE = re.compile(r"\.(?:so(?:\.\d+)*|pyd|dll|dylib|lib|a|exe|wasm|node)$", re.IGNORECASE)


def _kind(key: str) -> str:
    if key.startswith("/.dist-info/"):
        return "metadata"
    if NATIVE.search(key):
        return "native"
    if key.lower().endswith((".py", ".pyi", ".pyc", ".pyw")):
        return "python"
    return "data"


def _duplicates(files: dict[str, Member]) -> list[dict]:
    matches = defaultdict(list)
    for member in files.values():
        if member.size:
            matches[member.sha256, member.size].append(member.path)
    groups = [
        {"sha256": digest, "size": size, "paths": sorted(paths)}
        for (digest, size), paths in matches.items()
        if len(paths) > 1
    ]
    return sorted(groups, key=lambda d: (-_extra_bytes(d), d["sha256"]))


def _extra_bytes(group: dict) -> int:
    return group["size"] * (len(group["paths"]) - 1)


def _rank(row: dict) -> tuple:
    delta = row["delta"] or 0
    size = row["size"] or row["base_size"] or 0
    return -abs(delta), -delta, -size


def _compare(candidate: Wheel, base: Wheel | None, summary: dict) -> tuple[list, list]:
    rows = []
    groups = {}
    old = base.files if base else {}
    for key in candidate.files.keys() | old.keys():
        after, before = candidate.files.get(key), old.get(key)
        change = "present"
        if base:
            if not before:
                change = "added"
            elif not after:
                change = "removed"
            else:
                change = "unchanged" if before.sha256 == after.sha256 else "changed"
            summary[change] += 1
        delta = (after.size if after else 0) - (before.size if before else 0)
        rows.append(
            {
                "path": (after or before).path,
                "kind": _kind(key),
                "change": change,
                "size": after.size if after else None,
                "packed": after.packed if after else None,
                "sha256": after.sha256 if after else None,
                "base_path": before.path if before else None,
                "base_size": before.size if before else None,
                "base_packed": before.packed if before else None,
                "base_sha256": before.sha256 if before else None,
                "delta": delta if base else None,
            }
        )
        group = key.lstrip("/").split("/", 1)[0] if "/" in key else "/"
        item = groups.setdefault(
            group,
            {
                "name": group,
                "size": None,
                "base_size": None,
                "files": 0,
                "base_files": 0 if base else None,
                "delta": 0 if base else None,
            },
        )
        if after:
            item["size"] = (item["size"] or 0) + after.size
            item["files"] += 1
        if before:
            item["base_size"] = (item["base_size"] or 0) + before.size
            item["base_files"] += 1
        if base:
            item["delta"] += delta
    rows.sort(key=lambda row: (row["change"] == "unchanged", _rank(row), row["path"]))
    return rows, sorted(groups.values(), key=lambda group: (_rank(group), group["name"]))


def analyze(
    candidate: Path,
    base: Path | None = None,
    *,
    limit: str | None = None,
    max_growth: str | None = None,
) -> dict:
    """Budgets use the exact archive bytes, while paths and groups explain unpacked bytes."""
    require(base is not None or max_growth is None, "--max-growth requires --base")
    cap = byte_count(limit) if limit is not None else None
    allowance = byte_count(max_growth, allow_zero=True) if max_growth is not None else None
    current = read_wheel(Path(candidate))
    previous = read_wheel(Path(base)) if base is not None else None
    growth = unpacked_growth = None
    if previous:
        require(previous.project == current.project, "Compare wheels for the same project")
        require(previous.tags == current.tags, "Compare wheels with identical compatibility tags")
        growth = current.info["size"] - previous.info["size"]
        unpacked_growth = current.info["unpacked"] - previous.info["unpacked"]
    failures = []
    if cap is not None and current.info["size"] > cap:
        failures.append("limit")
    if allowance is not None and growth > allowance:
        failures.append("max-growth")
    duplicates = _duplicates(current.files)
    summary = {
        "passed": not failures,
        "failures": failures,
        "limit": cap,
        "max_growth": allowance,
        "growth": growth,
        "unpacked_growth": unpacked_growth,
        "added": 0,
        "removed": 0,
        "changed": 0,
        "unchanged": 0,
        "duplicate_bytes": sum(map(_extra_bytes, duplicates)),
    }
    rows, groups = _compare(current, previous, summary)
    return {
        "schema": SCHEMA,
        "project": current.project,
        "candidate": current.info,
        "base": previous.info if previous else None,
        "summary": summary,
        "rows": rows,
        "groups": groups,
        "duplicates": duplicates,
    }


def format_footprint(report: dict, *, markdown: bool = False, all_files: bool = False) -> str:
    """Keep the default summary small. Full JSON retains every path and digest."""

    def code(path: str) -> str:
        if not markdown:
            return path
        safe = re.sub(r"[^\w./ +\-]", lambda m: f"&#{ord(m[0])};", path)
        return f"<code>{safe}</code>"

    def heading(label: str) -> str:
        return ("#### " if markdown else "") + label

    def measure(item: dict) -> str:
        size = item["size"] if item["size"] is not None else item["base_size"]
        suffix = "" if item["delta"] is None else f" ({item['delta']:+,} B)"
        return f"{size:,} B{suffix}"

    def file_line(row: dict) -> str:
        packed = row["packed"] if row["packed"] is not None else row["base_packed"]
        return (
            f"{row['change']} · {row['kind']} · {measure(row)} · "
            f"{packed:,} B packed · {code(row['path'])}"
        )

    def section(label: str, items: list, count: int, display) -> None:
        if not items:
            return
        lines.extend(["", heading(label), ""])
        shown = items if all_files else items[:count]
        lines.extend("- " + display(item) for item in shown)
        if len(shown) < len(items):
            lines.append(f"- {len(items) - len(shown)} more. Use --all or see the JSON report.")

    def duplicates(group: dict) -> str:
        paths = group["paths"]
        names = ", ".join(code(path) for path in (paths if all_files else paths[:3]))
        if not all_files and len(paths) > 3:
            names += f" and {len(paths) - 3} more"
        return f"{len(paths)} × {group['size']:,} B · {names}"

    s = report["summary"]
    current, base = report["candidate"], report["base"]
    verdict = "within budget" if s["passed"] else "over budget"
    if s["limit"] is None and s["max_growth"] is None:
        verdict = "no budget set"
    lines = [
        ("### WheelWindow · " if markdown else "")
        + f"{report['project']} {current['version']} · Wheel footprint · {verdict}",
        "",
        code(current["filename"]),
        "",
        f"{current['size']:,} B archive · {current['unpacked']:,} B unpacked · {current['files']:,} files",
    ]
    if base:
        lines.extend(
            [
                "",
                f"Against {code(base['filename'])} · {s['growth']:+,} B archive · "
                f"{s['unpacked_growth']:+,} B unpacked",
                "",
                " · ".join(
                    f"{s[key]} {key}" for key in ("added", "removed", "changed", "unchanged")
                ),
            ]
        )
    if s["growth"] and not (s["added"] or s["removed"] or s["changed"]):
        lines.extend(["", "Identical file contents. Check compression and ZIP metadata."])
    for key in ("limit", "max_growth"):
        if s[key] is not None:
            flag = key.replace("_", "-")
            status = "exceeded" if flag in s["failures"] else "passed"
            lines.extend(["", f"Archive --{flag} {s[key]:,} B · {status}"])
    section(
        "Top-level directories · unpacked",
        report["groups"],
        6,
        lambda item: f"{measure(item)} · {code(item['name'])}",
    )
    section(
        "Files · unpacked" if not base or all_files else "File changes · unpacked",
        [row for row in report["rows"] if all_files or row["change"] != "unchanged"],
        10,
        file_line,
    )
    section(
        f"Repeated content · {s['duplicate_bytes']:,} extra unpacked bytes",
        report["duplicates"],
        5,
        duplicates,
    )
    if report["duplicates"]:
        lines.extend(["", "Check whether each copy is needed before removing it."])
    return "\n".join(lines) + "\n"


def add_parser(commands, outputs) -> None:
    parser = commands.add_parser("footprint", help="Inspect a local wheel and track byte budgets")
    parser.add_argument("source", metavar="WHEEL", type=Path, help="Candidate .whl file")
    parser.add_argument(
        "--base", type=Path, metavar="WHEEL", help="Previous wheel with the same tags"
    )
    parser.add_argument("--limit", metavar="SIZE", help="Maximum archive size, e.g. 10MiB")
    parser.add_argument(
        "--max-growth", metavar="SIZE", help="Maximum archive growth over --base, e.g. 100KiB or 0"
    )
    parser.add_argument("--offline", action="store_true", help="Always offline for local wheels")
    outputs(parser)


def run(args, emit) -> int:
    report = analyze(args.source, args.base, limit=args.limit, max_growth=args.max_growth)
    if args.json:
        emit(args.json, json_text(report))
    if args.markdown:
        emit(args.markdown, format_footprint(report, markdown=True, all_files=args.all))
    if args.html:
        from .workbench import footprint_html

        emit(args.html, footprint_html(report))
    if "-" not in (args.json, args.markdown, args.html):
        emit("-", format_footprint(report, all_files=args.all))
    return 0 if report["summary"]["passed"] else 1
