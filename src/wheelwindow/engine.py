"""Deterministic coverage, upload-time queries and artifact reconciliation."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta

import packaging
from packaging.utils import parse_wheel_filename
from packaging.version import Version

from . import __version__
from .model import File, Release, iso, require
from .targets import Target, higher_platforms

REPORT_SCHEMA = "wheelwindow.report/v1"


@dataclass(frozen=True)
class Options:
    policy: str = "require"
    after: float | None = None
    at: datetime | None = None
    include_yanked: bool = False
    require_sdist: bool = False

    def cutoff(self, release: Release) -> datetime | None:
        if self.after is None and self.at is None:
            return None
        require(release.start is not None, "Time filters require a PyPI release or PyPI snapshot")
        require(self.after is None or self.at is None, "Choose one time filter")
        if self.at is not None:
            require(self.at.tzinfo is not None, "Cutoff must include a time zone")
            return self.at
        require(
            self.after is not None and 0 <= self.after <= 3155760000,
            "Expected a finite, nonnegative offset of at most 100 years",
        )
        return release.start + timedelta(seconds=self.after)


def visible(item: File, cutoff: datetime | None) -> bool:
    return cutoff is None or (item.uploaded is not None and item.uploaded <= cutoff)


def _evidence(status: str, file: File | None = None, tag: str | None = None) -> dict:
    return {
        "status": status,
        "filename": file.filename if file else None,
        "tag": tag,
        "requires_python": file.requires_python if file else None,
        "uploaded": iso(file.uploaded) if file else None,
        "yanked": file.yanked if file else False,
    }


def _platform_evidence(release: Release, target: Target, include_yanked: bool) -> dict | None:
    if target.source == "host":
        return None
    py, platform = target.label.split("@")
    higher = higher_platforms(platform)
    if not higher:
        return None
    best = None
    for file in release.files:
        if file.yanked and not include_yanked:
            continue
        for tag in file.tags:
            if tag.platform not in higher or (tag.interpreter, tag.abi) not in target.abis:
                continue
            rank, level = higher[tag.platform]
            if (best is None or rank < best[0]) and file.specifier.contains(target.python):
                best = rank, file, level
    if best is None:
        return None
    return {**_evidence("platform", best[1]), "higher_target": f"{py}@{best[2]}"}


def match(
    release: Release,
    target: Target,
    include_yanked: bool,
    cutoff: datetime | None = None,
) -> dict:
    """Select the first eligible upload. A rejection shows one example from the full set."""
    blocked: dict[str, File] = {}
    for f in release.files:
        if not f.tags:
            continue
        if f.tags.isdisjoint(target.accepted):
            if any((tag.interpreter, tag.abi) in target.abis for tag in f.tags):
                blocked.setdefault("platform", f)
            else:
                blocked.setdefault("abi", f)
            continue
        if not f.specifier.contains(target.python, prereleases=True):
            blocked.setdefault("requires-python", f)
            continue
        if f.yanked and not include_yanked:
            blocked.setdefault("yanked", f)
            continue
        # Releases are ordered by upload time, with filenames as a stable tie-break.
        tag = next(str(tag) for tag in target.ordered if tag in f.tags)
        return _evidence("ready" if visible(f, cutoff) else "later", f, tag)
    for reason in ("yanked", "requires-python", "platform", "abi"):
        if reason in blocked:
            if reason == "platform":
                proof = _platform_evidence(release, target, include_yanked)
                if proof:
                    return proof
            return _evidence(reason, blocked[reason])
    return _evidence("no-wheel")


def reconcile(built: Release, actual: Release, cutoff: datetime | None) -> list[dict]:
    """Compare all distribution bytes by digest, independently of wheel coverage."""
    require(built.origin == "dist", "--built requires a dist directory or a build snapshot")
    require(
        built.project == actual.project and Version(built.version) == Version(actual.version),
        "--built must contain the same project and version as the release",
    )
    expected = {f.filename: f for f in built.files}
    published = {f.filename: f for f in actual.files if visible(f, cutoff)}
    differences = []
    for name in sorted(expected.keys() | published.keys()):
        before, after = expected.get(name), published.get(name)
        reasons = []
        if not before:
            reasons.append("unexpected")
        elif not after:
            reasons.append("missing")
        else:
            if before.sha256 != after.sha256:
                reasons.append("digest")
            if before.tags and before.specifier != after.specifier:
                reasons.append("requires-python")
        if after and after.yanked:
            reasons.append("yanked")
        if reasons:
            differences.append(
                {
                    "filename": name,
                    "issues": reasons,
                    "expected_sha256": before.sha256 if before else None,
                    "actual_sha256": after.sha256 if after else None,
                }
            )
    return differences


def equivalent_wheels(files: list[File], include_yanked: bool) -> list[dict]:
    """Advisory only. Reordering compressed tags can change a name but not its targets."""
    groups: dict[tuple, list[File]] = defaultdict(list)
    for file in files:
        if not file.tags or (file.yanked and not include_yanked):
            continue
        build = parse_wheel_filename(file.filename, validate_order=False)[2]
        groups[build, file.tags, file.specifier].append(file)
    return [
        {
            "filenames": [file.filename for file in group],
            "same_digest": len({file.sha256 for file in group}) == 1,
        }
        for group in groups.values()
        if len(group) > 1
    ]


def change(previous: dict | None, available: bool) -> str:
    if not previous:
        return "covered" if available else "missing"
    if previous["status"] == "ready":
        return "kept" if available else "lost"
    return "gained" if available else "gap"


def next_check(row: dict) -> str:
    result = row["release"]["status"]
    built = row["built"]
    if result == "later":
        return "timing"
    if result == "yanked":
        return "yank"
    if built is not None and built["status"] == "ready" and result != "ready":
        return "upload"
    if result == "requires-python":
        return "python"
    if result != "ready":
        return "build" if built is not None else "coverage"
    if built is not None and built["status"] != "ready":
        return "unexpected"
    return "ok"


def check(
    release: Release,
    targets: list[Target],
    *,
    base: Release | None = None,
    built: Release | None = None,
    options: Options = Options(),
) -> dict:
    """Evaluate a release without resolving dependencies or invoking an installer."""
    require(targets, "Choose at least one target")
    require(options.policy in ("require", "preserve", "any"), "Invalid policy")
    require(options.policy != "preserve" or base is not None, "Preserve needs a baseline")
    if base:
        require(release.project == base.project, "Baseline belongs to a different project")
    cutoff = options.cutoff(release)
    include = options.include_yanked
    differences = reconcile(built, release, cutoff) if built else []
    rows = []
    for target in targets:
        previous = match(base, target, include) if base else None
        staged = match(built, target, False) if built else None
        result = match(release, target, include, cutoff)
        required = options.policy == "require" or (
            options.policy == "preserve" and previous is not None and previous["status"] == "ready"
        )
        row = {
            "target": target.label,
            "python": str(target.python),
            "required": required,
            "source": target.source,
            "base": previous,
            "built": staged,
            "release": result,
            "change": change(previous, result["status"] == "ready"),
        }
        row["inspect"] = next_check(row)
        rows.append(row)

    observed = [f for f in release.files if visible(f, cutoff)]
    sdist = [f.filename for f in observed if not f.tags and (include or not f.yanked)]
    lost = sum(row["change"] == "lost" for row in rows)
    ready = sum(row["release"]["status"] == "ready" for row in rows)
    missing = [
        row["target"] for row in rows if row["required"] and row["release"]["status"] != "ready"
    ]
    failures = []
    if missing:
        failures.append("required-targets")
    if options.policy == "preserve" and not any(row["required"] for row in rows):
        failures.append("empty-baseline")
    if options.policy == "any" and not ready:
        failures.append("no-coverage")
    if options.require_sdist and not sdist:
        failures.append("missing-sdist")
    if differences:
        failures.append("artifact-drift")
    reference = base or release
    unrepresented = [
        f.filename
        for f in reference.files
        if f.tags
        and (include or not f.yanked)
        and not any(
            not f.tags.isdisjoint(t.accepted) and f.specifier.contains(t.python) for t in targets
        )
    ]
    return {
        "schema": REPORT_SCHEMA,
        "engine": {"wheelwindow": __version__, "packaging": packaging.__version__},
        "policy": options.policy,
        "include_yanked": include,
        "require_sdist": options.require_sdist,
        "unrepresented": unrepresented,
        "cutoff": iso(cutoff),
        "release": release.as_dict(),
        "base": base.as_dict() if base else None,
        "built": built.as_dict() if built else None,
        "summary": {
            "passed": not failures,
            "failures": failures,
            "missing_targets": missing,
            "observed": len(observed),
            "sdists": sdist,
            "covered": ready,
            "lost": lost,
            "gained": sum(row["change"] == "gained" for row in rows),
            "later": sum(row["release"]["status"] == "later" for row in rows),
        },
        "rows": rows,
        "differences": differences,
        "equivalent_tags": equivalent_wheels(observed, include),
    }
