"""Reports only contain normalized facts. No URLs, markup or scripts from package metadata."""

from __future__ import annotations

import base64
import hashlib
import json
from importlib.resources import files

REASONS = {
    "ready": "wheel",
    "later": "uploaded later",
    "requires-python": "Requires-Python excludes target",
    "platform": "no platform tag for this ABI",
    "abi": "no matching interpreter/ABI",
    "yanked": "matching wheel yanked",
    "no-wheel": "no wheels",
}
CHECKS = {
    "timing": "Check upload timing",
    "yank": "Check current yank flags",
    "upload": "Compare upload with build",
    "python": "Check Requires-Python",
    "build": "Check build matrix and collection",
    "coverage": "Check support policy or compare --built",
    "unexpected": "Check unexpected files",
    "ok": "Covered",
}
FAILURES = {
    "empty-baseline": "No selected target had a wheel in the baseline. Choose explicit targets.",
    "no-coverage": "No selected target has an eligible wheel.",
    "required-targets": "One or more required targets lack a wheel.",
    "missing-sdist": "Source distribution required but absent.",
    "artifact-drift": "Published files differ from the build receipt.",
}


def description(report: dict) -> list[str]:
    summary = report["summary"]
    n = len(report["rows"])
    lines = [
        f"{summary['covered']}/{n} targets covered, {summary['lost']} lost, "
        f"{summary['gained']} gained, {summary['later']} later. Policy: {report['policy']}.",
        f"{summary['observed']}/{len(report['release']['files'])} files in view. "
        f"Source archives: {len(summary['sdists'])}.",
    ]
    if report.get("example"):
        lines.append("Offline example. The decision describes the fixture, not a live release.")
    if report["base"]:
        lines.append(f"Baseline: {report['base']['project']} {report['base']['version']}.")
    if report["built"]:
        lines.append(f"Build comparison: {len(report['differences'])} differing files.")
    if report["cutoff"]:
        lines.append(f"Upload cutoff: {report['cutoff']} (inclusive).")
    if report["include_yanked"]:
        lines.append("Structural comparison only. Includes files currently marked yanked.")
    if report["unrepresented"]:
        lines.append(f"{len(report['unrepresented'])} reference wheels have no selected target.")
    lines.extend(FAILURES[code] for code in summary["failures"])
    return lines


def title(report: dict) -> str:
    status = "PASS" if report["summary"]["passed"] else "FAIL"
    release = report["release"]
    return f"{status}  {release['project']} {release['version']}"


def _important(row: dict) -> bool:
    return (
        row["required"]
        and row["release"]["status"] != "ready"
        or row["change"] in ("lost", "gained")
        or row["inspect"] in ("unexpected", "upload")
    )


def _detail(row: dict) -> str:
    result = row["release"]
    reason = REASONS[result["status"]]
    if result["status"] == "later":
        return f"{reason} at {result['uploaded']}"
    if result["status"] == "requires-python":
        return f"{reason} ({result['requires_python']})"
    if result.get("higher_target"):
        return f"{reason}. The full set matches {result['higher_target']}"
    return reason


def console(report: dict, *, all_rows: bool = False) -> str:
    lines = [title(report), *description(report)]
    short = not all_rows and len(report["rows"]) > 12
    selected = [r for r in report["rows"] if not short or _important(r)]
    for row in selected:
        result = row["release"]
        lines.append(f"  {row['change']:7} {row['target']}  {_detail(row)}")
        if result["filename"]:
            label = "file" if result["status"] in ("later", "ready") else "rejected example"
            lines.append(f"          {label}: {result['filename']}")
        if row["inspect"] != "ok":
            lines.append(f"          {CHECKS[row['inspect']]}")
    if short and len(selected) < len(report["rows"]):
        lines.append("Use --all to show every target, including unchanged rows.")
    for item in report["differences"]:
        lines.append(f"  {', '.join(item['issues'])}: {item['filename']}")
    if report["release"]["origin"] == "pypi":
        lines.append(
            "Index timestamps and snapshot yank flags only. Deleted files and past yanks are unknown."
        )
    lines.append("Checks tags and Requires-Python only. Does not install or resolve dependencies.")
    return "\n".join(lines) + "\n"


def markdown(report: dict) -> str:
    lines = [f"### WheelWindow · {title(report)}", "", *("- " + d for d in description(report)), ""]
    lines += ["| Target | Change | Wheel | Next check |", "|---|---|---|---|"]
    ordered = sorted(report["rows"], key=lambda row: not _important(row))
    for row in ordered[:80]:
        info = REASONS[row["release"]["status"]]
        if alt := row["release"].get("higher_target"):
            info += f". Full set matches `{alt}`"
        lines.append(f"| `{row['target']}` | {row['change']} | {info} | {CHECKS[row['inspect']]} |")
    if len(ordered) > 80:
        lines += ["", "First 80 targets only. See the full report for all rows."]
    if report["differences"]:
        lines += ["", "#### Artifact differences", ""]
        for item in report["differences"][:40]:
            lines.append(f"- `{item['filename']}` ({', '.join(item['issues'])})")
        if len(report["differences"]) > 40:
            lines.append("- More differences in the full report.")
    lines += [
        "",
        "File metadata only. Current yank flags cannot reconstruct past yank state.",
        "No dependencies resolved or software installed.",
    ]
    return "\n".join(lines) + "\n"


def html(reports: list[dict], *, live_script: str = "") -> str:
    assets = files("wheelwindow").joinpath("assets")
    page = assets.joinpath("viewer.html").read_text(encoding="utf-8")
    style = assets.joinpath("viewer.css").read_text(encoding="utf-8")
    script = (
        assets.joinpath("viewer.js").read_text(encoding="utf-8").replace("/*LIVE*/", live_script)
    )
    digest = base64.b64encode(hashlib.sha256(script.encode("utf-8")).digest()).decode("ascii")
    network = "https://pypi.org" if live_script else "'none'"
    page = page.replace("__DIGEST__", digest).replace("__NETWORK__", network)
    data = json.dumps(reports, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    safe = data.replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")
    return page.replace("/*CSS*/", style).replace("/*JS*/", script).replace("/*REPORTS*/", safe)
