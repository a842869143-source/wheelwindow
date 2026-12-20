"""Produce a portable manifest for this project's GitHub release assets."""

from __future__ import annotations

import sys
from pathlib import Path

from wheelwindow import __version__
from wheelwindow.sources import file_hash, load


def main(dist: Path, demo: Path, receipt: Path, output: Path, study: Path | None = None) -> None:
    build = load(str(dist), offline=True)
    if build.project != "wheelwindow" or build.version != __version__:
        raise SystemExit("Use the wheelwindow version being released")
    if len(build.files) != 2 or sum(bool(f.tags) for f in build.files) != 1:
        raise SystemExit("Assemble one wheel and one source archive")
    if build != load(str(receipt), offline=True):
        raise SystemExit("Build snapshot does not match the distribution")
    if "connect-src 'none';" not in demo.read_text("utf-8"):
        raise SystemExit("Expected the offline HTML viewer")
    assets = [*(dist / f.filename for f in build.files), demo, receipt]
    if study:
        from study import DATA_HASH, read_archive

        if (
            study.name != "WheelWindow-study.zip"
            or read_archive(study)[1] != DATA_HASH.read_text().strip()
        ):
            raise SystemExit("Study archive does not match the reviewed data")
        assets.append(study)
    if len({p.name for p in [*assets, output]}) != len(assets) + 1:
        raise SystemExit("Asset names must be distinct")
    lines = [f"{file_hash(p)}  {p.name}\n" for p in sorted(assets, key=lambda p: p.name)]
    output.write_text("".join(lines), encoding="utf-8", newline="\n")
    print("".join(lines), end="")


if __name__ == "__main__":
    main(*(Path(value) for value in sys.argv[1:]))
