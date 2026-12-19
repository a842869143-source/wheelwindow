"""Exercise the actual release wheel and three controlled handoff failures offline."""

from __future__ import annotations

import sys
from dataclasses import replace
from pathlib import Path

from wheelwindow.engine import Options, check
from wheelwindow.model import Release
from wheelwindow.sources import load
from wheelwindow.targets import target_lines, targets

ROOT = Path(__file__).resolve().parents[1]


def main(dist: str, receipt: str) -> None:
    build = load(receipt, offline=True)
    observed = load(dist, offline=True)
    if observed != build or len(build.files) != 2:
        raise SystemExit("Expected one wheel and one sdist identical to the action receipt")
    (wheel,) = (f for f in observed.files if f.tags)
    (source,) = (f for f in observed.files if not f.tags)
    systems = targets(target_lines(ROOT / "examples/targets.txt"), [])
    changed = replace(wheel, sha256="a" * 64)
    for label, files, reasons, ready in (
        ("complete", (wheel, source), [], len(systems)),
        ("omitted wheel", (source,), ["required-targets", "artifact-drift"], 0),
        ("omitted sdist", (wheel,), ["missing-sdist", "artifact-drift"], len(systems)),
        ("digest mismatch", (changed, source), ["artifact-drift"], len(systems)),
    ):
        candidate = Release(build.project, build.version, "dist", files)
        report = check(candidate, systems, built=build, options=Options(require_sdist=True))
        result = report["summary"]
        if result["failures"] != reasons or result["covered"] != ready:
            raise SystemExit(f"{label}: unexpected result {result}")
        print(label, result["covered"], result["failures"])


if __name__ == "__main__":
    main(*sys.argv[1:])
