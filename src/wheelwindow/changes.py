"""Compare two observations of one public release, independent of target coverage."""

from __future__ import annotations

from collections import Counter

from packaging.version import Version

from .model import Release, require

FIELDS = ("sha256", "requires_python", "uploaded", "yanked")


def changes(before: Release, after: Release) -> dict:
    require(
        before.origin == after.origin == "pypi",
        "Use two PyPI inventories. For a build receipt use check --built.",
    )
    require(
        before.project == after.project and Version(before.version) == Version(after.version),
        "Compare the same project and version. Use history for different versions.",
    )
    old = {f.filename: f.as_dict() for f in before.files}
    new = {f.filename: f.as_dict() for f in after.files}
    rows = []
    counts = Counter()
    for name in sorted(old.keys() | new.keys()):
        a, b = old.get(name), new.get(name)
        if a is None:
            kind, fields = "added", []
        elif b is None:
            kind, fields = "removed", []
        else:
            fields = [key for key in FIELDS if a[key] != b[key]]
            if not fields:
                continue
            kind = "changed"
        counts[kind] += 1
        rows.append(
            {"filename": name, "kind": kind, "fields": fields, "before": a, "after": b}
        )
    return {
        "schema": "wheelwindow.changes/v1",
        "project": after.project,
        "version": after.version,
        "before_files": len(old),
        "after_files": len(new),
        "added": counts["added"],
        "removed": counts["removed"],
        "changed": counts["changed"],
        "rows": rows,
    }


def format_changes(result: dict, *, markdown: bool = False) -> str:
    title = f"{result['project']} {result['version']} · {result['before_files']} → {result['after_files']} files"
    lines = [
        ("### WheelWindow · " if markdown else "") + title,
        "",
        f"{result['added']} newly listed, {result['removed']} no longer listed, "
        f"{result['changed']} with changed metadata.",
        "",
    ]
    for row in result["rows"]:
        kind, name = row["kind"], row["filename"]
        display = f"`{name}`" if markdown else name
        if kind == "changed":
            detail = ", ".join(row["fields"])
            if "yanked" in row["fields"]:
                detail += " (now yanked)" if row["after"]["yanked"] else " (now unyanked)"
        else:
            file = row["after"] or row["before"]
            detail = file["uploaded"] + (" · yanked" if file["yanked"] else "")
        lines.append(f"- {kind} · {display} · {detail}")
    if result["rows"]:
        lines.append("")
    lines.append("Only the two supplied inventories were compared. Changes between them are unknown.")
    return "\n".join(lines) + "\n"
