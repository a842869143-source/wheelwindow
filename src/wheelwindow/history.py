"""Compare public snapshots against the same targets across multiple releases."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import timedelta

import packaging
from packaging.utils import canonicalize_name
from packaging.version import Version

from . import __version__
from .engine import Options, check, equivalent_wheels
from .model import File, Release, identity, iso, require, timestamp
from .sources import fetch_index, load
from .targets import Target

MAX_HISTORY = 24

# An old source archive can contain another dash *inside* the version. A
# rightmost split then makes part of the version look like the project name.
_LEGACY_SOURCE = re.compile(
    r"(?P<name>[a-z0-9_.-]+)-(?P<raw>"
    r"(?P<base>\d+(?:\.\d+)+)(?:\.post|(?P<dev>-dev))?-\d+|\d{4}-\d\d-\d\d"
    r")\.(?:tar\.gz|zip)",
    re.ASCII | re.IGNORECASE,
)


def _ambiguous_version(filename: str, project: str, listed: set[str]) -> Version | None:
    """Identify a version to withhold, never a file to accept."""
    old = _LEGACY_SOURCE.fullmatch(filename)
    error = "Unexpected package in index"
    require(old and canonicalize_name(old["name"], validate=True) == project, error)
    if old["raw"] in listed:
        # A dashed date isn't a PEP 440 version and cannot be selected.
        return Version(old["raw"]) if old["base"] else None
    # Some publishers used a numeric rebuild suffix on the base release.
    # Require that exact base in the same listing. Never guess a dev release.
    require(old["base"] in listed and not old["dev"], error)
    return Version(old["base"])


def _from_index(
    project: str, last: int | None, versions: list[str] | None
) -> tuple[list[Release], int]:
    name = canonicalize_name(project, validate=True)
    selected = [Version(v) for v in versions] if versions else None
    require(not (last is not None and selected), "Choose --last or --versions")
    count = 6 if last is None else last
    require(1 <= count <= MAX_HISTORY, f"Choose between 1 and {MAX_HISTORY} releases")
    if selected:
        require(
            len(selected) <= MAX_HISTORY and len(selected) == len(set(selected)),
            f"Choose up to {MAX_HISTORY} distinct versions",
        )
    groups: dict[Version, list[dict]] = defaultdict(list)
    index = fetch_index(name)
    versions_list = index.get("versions", [])
    require(
        isinstance(versions_list, list) and all(isinstance(v, str) for v in versions_list),
        "Invalid index version list",
    )
    listed = set(versions_list)
    ambiguous: set[Version] = set()
    skipped = 0
    for row in index["files"]:
        try:
            package, version, _ = identity(row["filename"])
        except ValueError:
            # Older projects may include eggs, installers or pre-standard names.
            skipped += 1
            continue
        if package != name:
            old = _ambiguous_version(row["filename"], name, listed)
            if old is not None:
                ambiguous.add(old)
            skipped += 1
            continue
        if selected is not None:
            if version not in selected:
                continue
        elif version.is_prerelease or version.local:
            continue
        groups[version].append(row)
    if not selected:
        selected = sorted(groups.keys() | {v for v in ambiguous if not v.is_prerelease})[-count:]
    require(selected, "No indexed stable versions with recognized files")
    result = []
    for v in selected:
        require(
            v not in ambiguous,
            f"{name}=={v} has an ambiguous source filename. Inspect its file list on PyPI.",
        )
        require(v in groups, f"No recognized files for {name}=={v}")
        files = []
        for row in groups[v]:
            yanked = row["yanked"]
            require(isinstance(yanked, (bool, str)), "Invalid yank flag in index")
            files.append(
                File(
                    row["filename"],
                    row["hashes"]["sha256"],
                    row["requires-python"],
                    timestamp(row["upload-time"]),
                    yanked is not False,
                )
            )
        result.append(Release(name, str(v), "pypi", tuple(files)))
    return result, skipped


def read_history(
    sources: list[str], *, offline: bool, last: int | None, versions: list[str] | None
) -> tuple[list[Release], int]:
    require(1 <= len(sources) <= MAX_HISTORY, f"Use at most {MAX_HISTORY} inputs")
    first = sources[0]
    if first.startswith("pypi:") and "==" not in first:
        require(not offline, "Offline mode blocks PyPI. Pass snapshot paths instead")
        require(len(sources) == 1, "Use one pypi:project with --last or --versions")
        return _from_index(first[5:], last, versions)
    require(last is None and not versions, "Use --last or --versions with pypi:project")
    if offline:
        require(not any(s.startswith("pypi:") for s in sources), "Offline mode blocks PyPI")
    return [load(s, offline=offline) for s in sources], 0


def readiness(rows: list[dict]) -> dict:
    """Group observed completion times at the earliest usable integer cutoff."""
    counts = Counter(row["state"] for row in rows)
    by_second = defaultdict(list)
    gaps = defaultdict(list)
    second = timedelta(seconds=1)
    for row in rows:
        if row["complete_at"] is not None:
            elapsed = timestamp(row["complete_at"]) - timestamp(row["first_upload"])
            whole, remainder = divmod(elapsed, second)
            by_second[whole + bool(remainder)].append(row["version"])
        elif row["state"] != "yanked":
            for target, reason in row["missing"].items():
                if reason != "yanked":
                    gaps[target].append(row["version"])
    milestones = []
    complete = 0
    for after, versions in sorted(by_second.items()):
        complete += len(versions)
        milestones.append({"after": after, "versions": versions, "complete": complete})
    return {
        **{state: counts[state] for state in ("ready", "late", "gap", "yanked")},
        "milestones": milestones,
        "recurring_gaps": {key: vs for key, vs in gaps.items() if len(vs) >= 2},
    }


def history(
    releases: list[Release],
    machines: list[Target],
    *,
    after: int,
    require_sdist: bool = False,
    skipped: int = 0,
) -> dict:
    require(releases and machines, "Supply public inventories and explicit targets")
    require(
        all(r.origin == "pypi" and r.project == releases[0].project for r in releases),
        "Use only public snapshots of the same project",
    )
    require(len({Version(r.version) for r in releases}) == len(releases), "Duplicate version")
    require(0 <= after <= 3155760000, "Use 0 to 3155760000 seconds")
    rows = []
    for release in releases:
        # match() reports the first eligible upload, even if it comes after the cutoff.
        report = check(release, machines, options=Options(after=after, require_sdist=require_sdist))
        matches = report["rows"]
        summary = report["summary"]
        late = {}
        missing = {}
        first_matches = {}
        matched_times = []
        for row in matches:
            evidence = row["release"]
            if evidence["status"] in ("ready", "later"):
                uploaded = timestamp(evidence["uploaded"])
                matched_times.append(uploaded)
                first_matches[row["target"]] = [evidence["filename"], evidence["uploaded"]]
                if evidence["status"] == "later":
                    late[row["target"]] = evidence["filename"]
            else:
                missing[row["target"]] = evidence["status"]
        if require_sdist:
            source = next((f for f in release.files if not f.tags and not f.yanked), None)
            if source is None:
                missing["sdist"] = "missing-sdist"
            else:
                matched_times.append(source.uploaded)
                first_matches["sdist"] = [source.filename, iso(source.uploaded)]
                if not summary["sdists"]:
                    late["sdist"] = source.filename
        complete = max(matched_times) if not missing else None
        if all(f.yanked for f in release.files):
            state = "yanked"
        elif missing:
            state = "gap"
        else:
            state = "late" if late else "ready"
        rows.append(
            {
                "version": release.version,
                "state": state,
                "first_upload": iso(release.start),
                "cutoff": report["cutoff"],
                "files_at_cutoff": summary["observed"],
                "files": len(release.files),
                "yanked": sum(f.yanked for f in release.files),
                "equivalent_groups": len(equivalent_wheels(list(release.files), False)),
                "ready_at_cutoff": len(machines) + int(require_sdist) - len(late) - len(missing),
                "complete_at": iso(complete),
                "complete_seconds": (complete - release.start).total_seconds()
                if complete
                else None,
                "later": late,
                "missing": missing,
                "first_matches": first_matches,
            }
        )
    return {
        "schema": "wheelwindow.history/v1",
        "engine": {"wheelwindow": __version__, "packaging": packaging.__version__},
        "project": releases[0].project,
        "after": after,
        "targets": [m.label for m in machines],
        "require_sdist": require_sdist,
        "requirements": len(machines) + int(require_sdist),
        "skipped_index_filenames": skipped,
        "readiness": readiness(rows),
        "rows": rows,
    }


def _elapsed(value: float | None) -> str:
    if value is None:
        return "—"
    hours, seconds = divmod(int(value), 3600)
    return f"{hours:02}:{seconds // 60:02}:{seconds % 60:02}"


def format_history(result: dict, *, markdown: bool = False) -> str:
    total = result["requirements"]
    title = f"{result['project']} / {total} requirements / +{result['after']}s"
    window = result["readiness"]
    count = len(result["rows"])
    lines = [
        ("### WheelWindow · " if markdown else "") + title,
        "",
        f"{window['ready']}/{count} releases complete at +{result['after']}s. "
        f"{window['late']} complete later, {window['gap']} incomplete, "
        f"{window['yanked']} fully yanked.",
    ]
    next_step = next((m for m in window["milestones"] if m["after"] > result["after"]), None)
    if next_step:
        added = ", ".join(next_step["versions"])
        lines.append(
            f"Next whole-second cutoff: `--after {next_step['after']}` "
            f"covers {next_step['complete']}/{count} releases (adds {added})."
        )
    lines.append("")
    columns = ("Version", "State", "Ready", "Complete", "After cutoff", "Still missing")

    def line(values: tuple) -> str:
        if markdown:
            return "| " + " | ".join(values) + " |"
        return f"{values[0]:<13} {values[1]:<7} {values[2]:>7} {values[3]:>11} {values[4]:>12} {values[5]:>14}"

    lines.append(line(columns))
    if markdown:
        lines.append("|---|---|---:|---:|---:|---:|")
    notes = []
    for row in result["rows"]:
        lines.append(
            line(
                (
                    row["version"],
                    row["state"],
                    f"{row['ready_at_cutoff']}/{total}",
                    _elapsed(row["complete_seconds"]),
                    str(len(row["later"])),
                    str(len(row["missing"])),
                )
            )
        )
        if row["equivalent_groups"]:
            notes.append(
                f"- {row['version']} · {row['equivalent_groups']} groups with equivalent wheel tags in the full snapshot. Inspect with `check`."
            )
        if row["state"] == "yanked":
            notes.append(f"- {row['version']} · All files currently yanked.")
            continue
        for key in ("missing", "later"):
            labels = list(row[key])
            if labels:
                preview = ", ".join(labels[:8])
                more = f" (+{len(labels) - 8} more)" if len(labels) > 8 else ""
                notes.append(f"- {row['version']} · {key} · {preview}{more}")
    if notes:
        lines += ["", *notes]
    gaps = window["recurring_gaps"]
    if gaps:
        lines += ["", "Recurring gaps across full snapshots (excluding yanked matches)", ""]
        lines.extend(f"- {key} · {', '.join(vs)}" for key, vs in gaps.items())
    if result["skipped_index_filenames"]:
        lines += [
            "",
            f"Skipped filenames across the index: {result['skipped_index_filenames']}.",
        ]
    lines += [
        "",
        "Complete is elapsed HH:MM:SS until all requirements matched, rounded down.",
        "Times use the earliest listed file per release and current yank flags.",
        "An absent match can reflect a support change. No installations were attempted.",
    ]
    return "\n".join(lines) + "\n"
