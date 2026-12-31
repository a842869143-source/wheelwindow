"""Replay the published cross-project study across WheelWindow releases."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
from itertools import pairwise
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import packaging
from packaging.version import Version

from wheelwindow import __version__
from wheelwindow.engine import Options, check
from wheelwindow.model import Release
from wheelwindow.sources import MAX_JSON, decode, json_text, load
from wheelwindow.targets import discover

ROOT = Path(__file__).resolve().parents[1]
STUDY = ROOT / "study"
SELECTION = json.loads((STUDY / "selection.json").read_text("utf8"))
DATA_HASH = STUDY / "inventories.sha256"
COLUMNS = (
    "project",
    "base",
    "release",
    "base_files",
    "files",
    "base_yanked",
    "yanked",
    "probes",
    "unrepresented",
    "required",
    "lost",
    "gained",
    "lost_including_yanked",
    "later_previous_matches",
    "passes_preserve",
    "sdist_disappeared",
)


def versions(project: str) -> list[str]:
    return sorted({v for seq in SELECTION[project]["windows"] for v in seq}, key=Version)


def pack(output: Path, folder: Path | None = None) -> None:
    """Build a public-data-only archive. Allowlist the normalized snapshot fields."""
    with ZipFile(output, "x") as archive:
        for name in SELECTION:
            chosen = versions(name)
            if folder is None:
                from wheelwindow.history import read_history

                releases, _ = read_history(
                    [f"pypi:{name}"], offline=False, last=None, versions=chosen
                )
            else:
                releases = [load(str(folder / name / f"{v}.json"), offline=True) for v in chosen]
            for version, release in zip(chosen, releases, strict=True):
                validate(release, name, version)
                info = ZipInfo(f"{name}/{version}.json", (2026, 12, 19, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, json_text(release.as_dict()).encode(), ZIP_DEFLATED)


def validate(r: Release, name: str, version: str) -> None:
    if (r.project, r.version, r.origin) != (name, version, "pypi"):
        raise ValueError(f"Unexpected inventory for {name} {version}")


def read_archive(path: Path) -> tuple[dict[tuple[str, str], Release], str]:
    content = {}
    digest = hashlib.sha256()
    with ZipFile(path) as archive:
        for project in SELECTION:
            for version in versions(project):
                name = f"{project}/{version}.json"
                with archive.open(name) as entry:
                    data = entry.read(MAX_JSON + 1)
                release = Release.from_dict(decode(data))
                validate(release, project, version)
                if data != json_text(release.as_dict()).encode():
                    raise ValueError(f"Unexpected fields or format in {name}")
                digest.update(data)
                content[project, version] = release
        if len(archive.infolist()) != len(content):
            raise ValueError("Unexpected or duplicate archive members")
    return content, digest.hexdigest()


def compare(a: Release, b: Release) -> dict:
    def inspect(yanked: bool) -> dict:
        # 0.1.0 derived probes only from the baseline. Run the same policy each CLI uses.
        kwargs = {} if __version__ == "0.1.0" else {"candidate": b}
        machines = discover(a, yanked, **kwargs)
        return check(b, machines, base=a, options=Options(policy="preserve", include_yanked=yanked))

    final = inspect(False)
    structured = inspect(True) if any(f.yanked for f in (*a.files, *b.files)) else final
    from wheelwindow.model import timestamp

    # With current yank flags fixed, the first eligible file is the same at any cutoff.
    late = sum(
        row["change"] == "kept"
        and (timestamp(row["release"]["uploaded"]) - b.start).total_seconds() > 300
        for row in final["rows"]
    )
    return dict(
        zip(
            COLUMNS,
            (
                b.project,
                a.version,
                b.version,
                len(a.files),
                len(b.files),
                sum(f.yanked for f in a.files),
                sum(f.yanked for f in b.files),
                len(final["rows"]),
                len(final["unrepresented"]),
                sum(row["required"] for row in final["rows"]),
                final["summary"]["lost"],
                final["summary"]["gained"],
                structured["summary"]["lost"],
                late,
                int(final["summary"]["passed"]),
                int(
                    any(not f.tags and not f.yanked for f in a.files)
                    and not final["summary"]["sdists"]
                ),
            ),
            strict=True,
        )
    )


def rows_for(content: dict) -> list[dict]:
    rows = []
    for project, selection in SELECTION.items():
        pairs = {pair for seq in selection["windows"] for pair in pairwise(seq)}
        for a, b in sorted(pairs, key=lambda p: (Version(p[1]), Version(p[0]))):
            rows.append(compare(content[project, a], content[project, b]))
    return rows


def crosscheck(content: dict) -> None:
    """Optional comparison against the version-specific JSON endpoint."""
    checks = json.loads((STUDY / "crosscheck.json").read_text("utf8"))
    releases = files = 0
    for project, selected in checks.items():
        for version in selected:
            live = load(f"pypi:{project}=={version}")
            if live != content[project, version]:
                raise SystemExit(f"Live JSON has changed for {project} {version}")
            releases += 1
            files += len(live.files)
    print(f"Release JSON matched {releases} inventories, {files} files")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="WheelWindow-study.zip")
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument(
        "--pack", type=Path, help="Pack normalized local PROJECT/VERSION.json snapshots first"
    )
    inputs.add_argument(
        "--live", action="store_true", help="Build a new archive from 40 public PyPI index queries"
    )
    parser.add_argument(
        "--write", action="store_true", help="Record CSV and inventory digest in study/"
    )
    parser.add_argument(
        "--crosscheck", action="store_true", help="Also compare selected PyPI JSON API releases"
    )
    args = parser.parse_args()
    if packaging.__version__ != "26.4" or __version__ not in (
        "0.1.0",
        "0.2.0",
        "0.3.0",
        "0.4.0",
        "0.5.0",
        "0.6.0",
    ):
        raise SystemExit("Use packaging 26.4 with a supported WheelWindow version (0.1.0 to 0.6.0)")
    if args.live or args.pack:
        pack(args.archive, args.pack)
    content, digest = read_archive(args.archive)
    if args.write:
        if DATA_HASH.exists() and digest != DATA_HASH.read_text().strip():
            raise SystemExit("The old and new engines must use identical input data")
        DATA_HASH.write_text(digest + "\n", encoding="ascii", newline="\n")
    elif digest != DATA_HASH.read_text().strip():
        raise SystemExit(
            "Inventory digest changed. Inspect the snapshots before comparing results."
        )
    if args.crosscheck:
        crosscheck(content)
    rows = rows_for(content)
    output = io.StringIO()
    writer = csv.DictWriter(output, COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    # Versions 0.3 through 0.6 preserve the 0.2 matching rules.
    # An explicit --write always targets its own version, never the previous baseline.
    baseline = (
        "0.2.0"
        if __version__ in ("0.3.0", "0.4.0", "0.5.0", "0.6.0") and not args.write
        else __version__
    )
    destination = STUDY / f"results-{baseline}.csv"
    if args.write:
        destination.write_text(output.getvalue(), encoding="utf8", newline="\n")
    elif destination.read_text("utf8") != output.getvalue():
        raise SystemExit(f"Results differ from {destination.name}")
    print(
        f"WheelWindow {__version__}: {len(SELECTION)} projects, {len(content)} releases, "
        f"{sum(len(r.files) for r in content.values())} files, {len(rows)} pairs, "
        f"{sum(row['probes'] for row in rows)} target comparisons"
    )
    print("Pairs with losses:", sum(bool(row["lost"]) for row in rows))
    total = sum(
        sum(bool(f.tags) and not f.yanked for f in content[r["project"], r["base"]].files)
        for r in rows
    )
    print(
        "Baseline wheels outside selection:", sum(row["unrepresented"] for row in rows), "of", total
    )
    print("Empty baselines:", sum(not row["required"] for row in rows))
    print(
        "Same file count, no yanks, loss:",
        sum(
            r["files"] == r["base_files"]
            and not r["base_yanked"]
            and not r["yanked"]
            and r["lost"] > 0
            for r in rows
        ),
    )
    print(
        "Final pass with delayed targets:",
        sum(row["passes_preserve"] and row["later_previous_matches"] > 0 for row in rows),
    )


if __name__ == "__main__":
    main()
