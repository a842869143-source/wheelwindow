"""Maintainer command. Fetch only selected public release metadata and inspect any diff."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from wheelwindow.sources import fetch_pypi, json_text

SAMPLES = (
    "rapidfuzz==3.14.3",
    "rapidfuzz==3.14.4",
    "rapidfuzz==3.14.5",
    "autobahn==25.12.2",
    "autobahn==26.6.1",
    "pyarrow==17.0.0",
    "pyarrow==18.0.0",
    "pandas==2.2.3",
    "cargo-xwin==0.22.0",
    "cargo-xwin==0.23.0",
    "cargo-xwin==0.23.1",
    "cargo-xwin==0.24.1",
    "cargo-xwin==0.24.2",
    "cargo-xwin==0.25.0",
)


def run(spec: str) -> tuple[str, str]:
    release = fetch_pypi(spec)
    return f"{release.project}-{release.version}.json", json_text(release.as_dict())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Replace the committed snapshots")
    options = parser.parse_args()
    root = Path(__file__).resolve().parents[1] / "src" / "wheelwindow" / "samples"
    with ThreadPoolExecutor(max_workers=3) as pool:
        releases = list(pool.map(run, SAMPLES))
    changed = False
    for filename, content in releases:
        path = root / filename
        different = not path.exists() or path.read_text("utf8") != content
        print(filename, "changed" if different else "same")
        if different:
            changed = True
            if options.write:
                root.mkdir(exist_ok=True)
                path.write_text(content, encoding="utf-8", newline="\n")
    if changed and not options.write:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
