"""Optional, operator-specified byte budgets for a staged upload."""

from __future__ import annotations

import re

from .model import Release, require
from .sources import fetch_index

UNITS = {
    "": 1,
    "B": 1,
    "KiB": 1024,
    "MiB": 1024**2,
    "GiB": 1024**3,
    "KB": 1000,
    "MB": 1000**2,
    "GB": 1000**3,
}


def byte_count(text: str, *, allow_zero: bool = False) -> int:
    part = re.fullmatch(r"([0-9]{1,16})([A-Za-z]*)", text)
    require(part and part[2] in UNITS, "Use whole bytes or a size like 100MiB or 10GB")
    value = int(part[1]) * UNITS[part[2]]
    require((0 if allow_zero else 1) <= value <= 2**53 - 1, "Size outside the allowed range")
    return value


def _usage(release: Release) -> tuple[int, set[str], list[str]]:
    # Include yanked and legacy files. A retry can count byte-identical files once.
    built = {f.filename: f for f in release.files}
    seen = set()
    present = set()
    conflicts = []
    used = 0
    for row in fetch_index(release.project)["files"]:
        name, size = row["filename"], row["size"]
        require(isinstance(name, str) and name and name not in seen, "Invalid index filename")
        require(type(size) is int and 0 <= size <= 2**53 - 1, "Invalid index file size")
        used += size
        seen.add(name)
        if name in built:
            file = built[name]
            if file.sha256 == row["hashes"]["sha256"] and file.size == size:
                present.add(name)
            else:
                conflicts.append(name)
    return used, present, sorted(conflicts)


def assess(
    release: Release,
    *,
    file_limit: str | None,
    project_limit: str | None,
    project_used: str | None,
    offline: bool,
) -> dict:
    require(release.origin == "dist", "Size limits require a dist directory or build receipt")
    require(
        (project_used is None) == (project_limit is None),
        "Specify --project-limit and --project-used together",
    )
    require(
        all(f.size is not None for f in release.files),
        "Missing file sizes. Make a new receipt from the build directory",
    )
    per_file = byte_count(file_limit) if file_limit is not None else None
    total = byte_count(project_limit) if project_limit is not None else None
    used, present, conflicts = None, set(), []
    if project_used == "pypi":
        require(not offline, "Offline mode blocks --project-used pypi")
        used, present, conflicts = _usage(release)
    elif project_used is not None:
        used = byte_count(project_used, allow_zero=True)
    pending = [f for f in release.files if f.filename not in present]
    upload = sum(f.size for f in pending)
    oversized = [f.filename for f in pending if per_file is not None and f.size > per_file]
    return {
        "file_limit": per_file,
        "project_limit": total,
        "usage_source": ("pypi" if project_used == "pypi" else "manual") if total else None,
        "used": used,
        "pending": upload,
        "remaining": total - used - upload if total is not None else None,
        "largest_pending": max((f.size for f in pending), default=0),
        "oversized": oversized,
        "already_present": sorted(present),
        "conflicts": conflicts,
    }


def apply_budget(report: dict, budget: dict) -> None:
    report["budget"] = budget
    failures = report["summary"]["failures"]
    if budget["oversized"]:
        failures.append("file-limit")
    if budget["remaining"] is not None and budget["remaining"] < 0:
        failures.append("project-limit")
    if budget["conflicts"]:
        failures.append("filename-conflict")
    report["summary"]["passed"] = not failures
