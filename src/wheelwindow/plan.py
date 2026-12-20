"""Generate a reviewable target list from one known-good release."""

from __future__ import annotations

from .engine import match
from .model import Release, require
from .targets import PLATFORMS, PYTHONS, Target, discover, parse_target, platforms


def _order(target: Target) -> tuple:
    py, platform = target.label.split("@")
    return target.python, py.endswith("t"), len(platforms(platform)), platform


def plan(reference: Release, pythons: list[str]) -> str:
    """Keep the lowest working floor per interpreter and comparable platform family."""
    require(len(set(pythons)) == len(pythons), "Duplicate --python version")
    for py in pythons:
        require(py in ("3.9", *PYTHONS), "Choose a modeled minor like 3.12 or 3.14t")
    pool = {t.label: t for t in discover(reference)}
    if "3.9" in pythons:
        for platform in PLATFORMS:
            label = "3.9@" + platform
            pool.setdefault(label, parse_target(label))

    chosen: list[Target] = []
    represented = set()
    for target in sorted(pool.values(), key=_order):
        py, platform = target.label.split("@")
        if pythons and py not in pythons:
            continue
        if match(reference, target, False)["status"] != "ready":
            continue
        # Same interpreter and a strict subset of acceptable platform tags means
        # the more demanding floor already protects this environment.
        accepted = set(platforms(platform))
        if any(
            other.label.startswith(py + "@")
            and accepted.issuperset(platforms(other.label.split("@")[1]))
            for other in chosen
        ):
            continue
        chosen.append(target)
        represented.add(py)
    require(chosen, "No matching wheels. Choose a known-good reference and check --python")
    missing = sorted(set(pythons) - represented)
    require(not missing, f"No matching wheels for Python {', '.join(missing)}")
    lines = [
        f"# wheelwindow-project: {reference.project}",
        f"# Reference {reference.project} {reference.version}. Review before enforcing.",
        "# Keep this file under version control. Add intentional new targets by hand.",
        "# A matching wheel does not prove installability. Check source archives separately.",
    ]
    for target in sorted(chosen, key=lambda t: (*_order(t)[:2], t.label)):
        lines.append(target.label)
    unseen = sum(
        1
        for file in reference.files
        if file.tags
        and not file.yanked
        and not any(
            not file.tags.isdisjoint(t.accepted) and file.specifier.contains(t.python)
            for t in chosen
        )
    )
    lines.append(f"# {len(chosen)} targets. {unseen} eligible wheel files outside this selection.")
    return "\n".join(lines) + "\n"
