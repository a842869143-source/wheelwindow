"""Compact target key, coverage matrix and practical next steps for a pinned stack."""

from __future__ import annotations

from collections import defaultdict


def _table(rows: list[list[str]], markdown: bool) -> list[str]:
    if markdown:
        lines = ["| " + " | ".join(row) + " |" for row in rows]
        lines.insert(1, "|" + "---|" * len(rows[0]))
        return lines
    widths = [max(map(len, column)) for column in zip(*rows, strict=True)]
    return [
        "  ".join(value.ljust(width) for value, width in zip(row, widths, strict=True)).rstrip()
        for row in rows
    ]


def _label(cell: dict, sdist: bool) -> str:
    return {
        "requires-python": "Python",
        "no-wheel": "sdist only" if sdist else "no wheel",
        "abi": "ABI",
    }.get(cell["status"], cell["status"])


def _hint(cell: dict, sdist: bool) -> str:
    status = cell["status"]
    if status == "platform":
        if alternate := cell.get("higher_target"):
            return f"Recheck the whole list on {alternate} if you can raise the platform floor."
        return "Check the OS, architecture and libc against the published wheel tags."
    if status == "abi":
        return "Check interpreter and ABI tags, including free-threaded builds."
    if status == "requires-python":
        # An arbitrary equality specifier can contain Markdown punctuation.
        spec = cell["requires_python"]
        if any(char in spec for char in "`|\\"):
            return "Review the full Requires-Python value in the JSON report."
        return f"Check this wheel's Requires-Python `{spec}` against the target interpreter."
    if status == "yanked":
        return "Review the yank reason on PyPI and choose a release with an active wheel."
    if sdist:
        return "Only source is listed. Choose a release with wheels or test a separate build."
    return "No wheels or active source archives are listed. Review the release on PyPI."


def format_stack(report: dict, *, markdown: bool = False) -> str:
    packages, columns, summary = report["packages"], report["targets"], report["summary"]
    total = len(packages)
    heading = "### WheelWindow · " if markdown else ""
    verdict = "PASS" if summary["passed"] else "FAIL"
    lines = [
        f"{heading}{verdict} · {summary['complete']}/{len(columns)} targets complete",
        "",
        f"Blocking pins: {summary['blocked']}/{total}. Missing wheel matches: {summary['missing']}.",
        "",
    ]
    key = [["ID", "Target", "Ready", "Wheel bytes", "Blocked by"]]
    for index, column in enumerate(columns, 1):
        size = column["size"]
        key.append(
            [
                f"T{index}",
                column["target"],
                f"{column['ready']}/{total}",
                f"{size:,}" if size is not None else "—",
                ", ".join(column["blocked"]) or "—",
            ]
        )
    lines += _table(key, markdown)

    identifiers = [row[0] for row in key[1:]]
    matrix = []
    notes = []
    for package in packages:
        pin = f"{package['project']}=={package['version']}"
        row = [pin]
        hints = defaultdict(list)
        for target, cell in zip(identifiers, package["cells"], strict=True):
            row.append(_label(cell, package["sdist"]))
            if cell["status"] != "ready":
                hints[_hint(cell, package["sdist"])].append(target)
        matrix.append(row)
        notes.extend(f"- {pin} ({', '.join(ids)}) · {hint}" for hint, ids in hints.items())
        if hints and package["sdist"] and any(cell["filename"] for cell in package["cells"]):
            notes.append(f"- {pin} · A source archive is listed. Test any source build separately.")

    # Keep wide matrices readable in both terminals and GitHub job summaries.
    for start in range(0, len(columns), 6):
        rows = [["Pin", *identifiers[start : start + 6]]]
        rows.extend([row[0], *row[start + 1 : start + 7]] for row in matrix)
        lines += ["", *_table(rows, markdown)]
    if notes:
        lines += ["", "#### Next steps" if markdown else "Next steps", "", *notes]
    lines += [
        "",
        "Bytes sum the first eligible wheel uploads only for complete targets with known sizes.",
        "Only listed pins were checked. No dependencies resolved, packages downloaded or builds tried.",
    ]
    return "\n".join(lines) + "\n"
