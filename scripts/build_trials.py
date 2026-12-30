"""Build the history explorer with frozen examples and opt-in PyPI metadata."""

from __future__ import annotations

import argparse
import json
from fnmatch import fnmatchcase
from pathlib import Path

from build_site import catalog

from study import DATA_HASH, ROOT, STUDY, read_archive
from wheelwindow.engine import equivalent_wheels
from wheelwindow.history import history
from wheelwindow.history_view import encoded, matrix, page
from wheelwindow.model import require
from wheelwindow.targets import target_lines, targets

CASES = json.loads((STUDY / "projects.json").read_text("utf8"))
DATA = STUDY / "matches.json"


def contract(project: str) -> list[str]:
    return target_lines(ROOT / "examples" / "targets" / f"{project}.txt", project)


def check_findings(content: dict) -> None:
    """Reproduce the file-level observations in the pilot guide."""
    # Apply the reviewed platform patterns to an older public inventory.
    # This is a counterfactual, not a run of the upstream workflow.
    names = [f.filename for f in content["numkong", "7.8.5"].files]
    patterns = ["manylinux*_x86_64", "manylinux*_aarch64", "macosx_*", "win_amd64"]
    counts = [sum(fnmatchcase(n, f"*{p}.whl") for n in names) for p in patterns]
    require(counts == [3, 6, 8, 4], "NumKong filename pattern counts changed")

    pairs = equivalent_wheels(list(content["grimp", "3.18"].files), False)
    require(len(pairs) == 42, "Grimp advisory count changed")
    for group in pairs:
        first, second = group["filenames"]
        prefix, platforms = first.rsplit("-", 1)
        reverse = ".".join(reversed(platforms.removesuffix(".whl").split(".")))
        require(
            not group["same_digest"] and second == f"{prefix}-{reverse}.whl",
            "Expected distinct archives with reversed platform order",
        )
    print("NumKong 7.8.5 glob matches", counts, "· Grimp 3.18 reversed tag pairs", len(pairs))


def measure(path: Path) -> dict:
    content, digest = read_archive(path)
    require(digest == DATA_HASH.read_text().strip(), "Unexpected study archive")
    check_findings(content)
    results = {}
    for name, case in CASES.items():
        releases = [content[name, v] for v in case["versions"]]
        machines = targets(contract(name), [])
        sdist = case["sdist"]
        summary = history(releases, machines, after=300, require_sdist=sdist)
        results[name] = matrix(summary)
    return results


def build(results: dict) -> str:
    projects = {}
    for key, values in results.items():
        case = CASES[key]
        expected = contract(key) + (["sdist"] if case["sdist"] else [])
        require(
            values["targets"] == expected and case["versions"] == list(values["releases"]),
            f"Refresh {key} matches",
        )
        require(case["focus"] in case["versions"], "Missing example version")
        require(
            all(len(row["cells"]) == len(expected) for row in values["releases"].values()),
            "Wrong number of cells",
        )
        projects[key] = {**case, **values}
    require(list(projects) == list(CASES), "Inconsistent project list")
    scripts = ROOT / "scripts"
    live = "\n".join(
        (scripts / path).read_text("utf8")
        for path in ("preview.js", "metadata.js", "history_index.js", "history_query.js")
    )
    live = live.replace("/*CATALOG*/", encoded(catalog()))
    form = (scripts / "web/history_query.html").read_text("utf8")
    css = (scripts / "web/history_query.css").read_text("utf8")
    css += "\n" + (scripts / "web/dialog.css").read_text("utf8")
    return page(projects, local=False, live_script=live, live_form=form, live_css=css)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--archive", type=Path, help="Recompute all cases from WheelWindow-study.zip"
    )
    parser.add_argument("--check", action="store_true", help="Check for stale generated files")
    parser.add_argument("--data-only", action="store_true", help="Refresh only the data file")
    args = parser.parse_args()
    if args.archive:
        results = measure(args.archive)
        raw = (
            "{\n"
            + ",\n".join(f'  "{name}": {encoded(values)}' for name, values in results.items())
            + "\n}\n"
        )
        if args.check:
            require(DATA.read_text("utf8") == raw, "Stale matches")
        else:
            DATA.write_text(raw, encoding="utf8", newline="\n")
    else:
        results = json.loads(DATA.read_text("utf8"))
    if not args.data_only:
        page = build(results)
        path = ROOT / "docs" / "trials.html"
        if args.check:
            require(path.read_text("utf8") == page, "Stale trials page")
        else:
            path.write_text(page, encoding="utf8", newline="\n")
    print(
        f"{len(results)} projects, {sum(len(v['releases']) for v in results.values())} releases, "
        f"{sum(len(v['targets']) * len(v['releases']) for v in results.values())} checks"
    )


if __name__ == "__main__":
    main()
