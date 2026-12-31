"""Compare browser release history with the CLI, including fractional boundaries."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

from build_site import BROWSER_PYTHONS, ROOT, catalog
from build_trials import CASES, contract

from study import DATA_HASH, read_archive
from wheelwindow.engine import match
from wheelwindow.examples import sample
from wheelwindow.history import history
from wheelwindow.history_view import matrix
from wheelwindow.model import File, Release, require, timestamp
from wheelwindow.targets import BROWSER_PLATFORMS, targets

TIMES = (0, 300, 2702, 2703, 3600)


def verify_history(archive: Path | None = None) -> None:
    if archive:
        content, digest = read_archive(archive)
        require(digest == DATA_HASH.read_text().strip(), "Unexpected study archive")
    else:
        folder = ROOT / "src/wheelwindow/samples"
        content = {}
        for path in sorted(folder.glob("*.json")):
            r = sample(path.stem)
            content[r.project, r.version] = r
    cases, expected = {}, {}
    checks = 0

    def add(name, releases, labels, sdist):
        nonlocal checks
        cases[name] = {
            "releases": [r.as_dict() for r in releases],
            "targets": labels,
            "sdist": sdist,
        }
        machines = targets(labels, [])
        summaries = [history(releases, machines, after=t, require_sdist=sdist) for t in TIMES]
        view = matrix(summaries[0])
        expected[name] = {
            "cells": [r["cells"] for r in view["releases"].values()],
            "matches": [[match(r, t, False) for t in machines] for r in releases],
            "windows": [s["readiness"] for s in summaries],
            "choices": [s["version_choice"] for s in summaries],
        }
        checks += len(releases) * len(view["targets"])

    if archive:
        for name, case in CASES.items():
            add(name, [content[name, v] for v in case["versions"]], contract(name), case["sdist"])
    else:
        for name in sorted({key[0] for key in content}):
            labels = contract(name) if name in CASES else ["3.12@win_amd64", "3.14t@win_arm64"]
            add(name, [r for (project, _), r in content.items() if project == name], labels, True)
        # Exercise each optional history target, including higher-floor evidence
        # for platforms that cannot use the selected release.
        files = tuple(
            File(f"probe-1-py3-none-{os}.whl", "a" * 64, uploaded=timestamp("2026-01-01T00:00:00Z"))
            for os in (
                "manylinux_2_28_i686",
                "manylinux_2_35_aarch64",
                "manylinux_2_39_x86_64",
                "macosx_14_0_arm64",
                "macosx_15_0_x86_64",
            )
        )
        probe = Release("probe", "1", "pypi", files)
        for py in BROWSER_PYTHONS:
            add(f"probe-{py}", [probe], [f"{py}@{os}" for os in BROWSER_PLATFORMS], False)
        # Deliberately unsorted. A late return, partial withdrawal and missing
        # wheel can all appear in the same selection.
        start = timestamp("2026-01-01T00:00:00Z")
        later = timestamp("2026-01-01T00:05:00.000001Z")
        releases = []
        for v in ("1.10", "1.9", "1.11rc1", "1.11", "1!1.dev1", "1.11.post1"):
            platform = "win32" if v in {"1.10", "1.11rc1"} else "win_amd64"
            source = File(f"probe-{v}.tar.gz", "a" * 64, uploaded=start, yanked=v == "1.11.post1")
            wheel = File(
                f"probe-{v}-py3-none-{platform}.whl",
                "b" * 64,
                uploaded=later if v == "1.11" else start,
                yanked=v == "1!1.dev1",
            )
            releases.append(Release("probe", v, "pypi", (source, wheel)))
        add("order", releases, ["3.12@win_amd64", "3.12@win32"], True)
    run = subprocess.run(
        ["node", str(Path(__file__).with_suffix(".cjs"))],
        input=json.dumps({"catalog": catalog(), "cases": cases}),
        text=True,
        encoding="utf8",
        stdout=subprocess.PIPE,
        check=True,
    )
    got = json.loads(run.stdout)
    for name, fields in expected.items():
        for field, data in fields.items():
            require(got[name][field] == data, f"History differs for {name}: {field}")
    print(
        f"Browser and CLI agree on {checks} history cells and {len(cases) * len(TIMES)} windows and version choices."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path)
    verify_history(parser.parse_args().archive)
