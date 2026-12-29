"""Differential test for the browser subset. No browser or network needed."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from build_site import BROWSER_PYTHONS, ROOT, catalog
from check_history import verify_history

from wheelwindow.engine import check
from wheelwindow.examples import sample
from wheelwindow.model import File, Release, timestamp
from wheelwindow.targets import PLATFORMS, targets


def main() -> None:
    base = ROOT / "src/wheelwindow/samples"
    samples = {f.stem: sample(f.stem) for f in sorted(base.glob("*.json"))}
    tags = (
        "py2.py3-none-any",
        "cp312-abi3-win_amd64",
        "cp315-abi3.abi3t-win_arm64",
        "cp314-cp314t-manylinux2014_aarch64",
        "cp311-abi3-macosx_10_9_universal2",
        "cp313-cp313t-musllinux_1_1_x86_64",
        "cp314-abi3t-win_amd64",
        "cp312-none-any",
    )
    for index, tag in enumerate(tags):
        name = f"probe{index}"
        f = File(
            f"{name}-1.0-{tag}.whl",
            "a" * 64,
            ">=3.10,!=3.13.1",
            timestamp("2026-01-01T00:00:00.000004Z"),
        )
        samples[name] = Release(name, "1.0", "pypi", (f,))
    input_data = {
        "catalog": catalog(),
        "releases": {k: r.as_dict() for k, r in samples.items()},
    }
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("check_preview.cjs"))],
        input=json.dumps(input_data),
        text=True,
        encoding="utf8",
        stdout=subprocess.PIPE,
        check=True,
    )
    outcomes = json.loads(result.stdout)
    count = 0
    for name, candidate in samples.items():
        baseline = samples["rapidfuzz-3.14.3"] if name.startswith("rapidfuzz") else None
        for py in BROWSER_PYTHONS:
            machines = targets([f"{py}@{os}" for os in PLATFORMS], [])
            expected = check(candidate, machines, base=baseline)
            got = outcomes[name][py]
            for field in ("summary", "rows", "unrepresented"):
                if got[field] != expected[field]:
                    raise ValueError(f"Preview differs: {name} {py} {field}")
            count += len(machines)
    print(f"Browser and CLI agree on {count} target checks ({len(samples)} inventories).")
    verify_history()


if __name__ == "__main__":
    main()
