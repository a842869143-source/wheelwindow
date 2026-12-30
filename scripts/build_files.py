"""Build the file comparison from compact pairs of public release snapshots."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from build_site import catalog

from wheelwindow.channels import fetch_github, reconcile
from wheelwindow.channels_view import explorer
from wheelwindow.examples import FILE_CASES
from wheelwindow.model import Release, require
from wheelwindow.sources import fetch_pypi, load_json

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "scripts" / "web"
LOCATIONS = {
    "files": ("explosion/spaCy", "release-v3.8.14"),
    "digest": ("lxml/lxml", "lxml-6.2.1"),
    "synced": ("explosion/spaCy", "release-v3.8.16"),
}


def examples(refresh: bool = False) -> dict:
    results, pending = {}, {}
    for case, (key, github_files, pypi_files, matched, mismatch) in FILE_CASES.items():
        name, version = key.rsplit("-", 1)
        repo, tag = LOCATIONS[case]
        path = ROOT / "src" / "wheelwindow" / "samples" / "channels" / f"{key}.json"
        if refresh:
            data = {
                "pypi": fetch_pypi(f"{name}=={version}").as_dict(),
                "github": fetch_github(repo, tag),
                "checked": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
            pending[path] = data
        else:
            data = load_json(path)
        result = reconcile(Release.from_dict(data["pypi"]), data["github"])
        require(
            (result["project"], result["version"], result["repository"], result["tag"])
            == (name, version, repo, tag)
            and (result["github_files"], result["pypi_files"], result["summary"]["matched"])
            == (github_files, pypi_files, matched)
            and result["summary"]["mismatch"] == mismatch
            and result["summary"]["yanked"] == 0,
            f"Recheck public findings for {name} {version} before updating the examples",
        )
        results[key] = {"checked": data["checked"], "result": result}
    for path, data in pending.items():
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")
    return results


def build() -> str:
    parts = ["preview.js", "metadata.js", "history_index.js", "files_index.js", "files_query.js"]
    script = "\n".join((ROOT / "scripts" / name).read_text("utf8") for name in parts)
    targets = catalog()
    keys = {k: list(targets[k]) for k in ("pythons", "platforms")}
    script = script.replace("/*TARGET_KEYS*/", json.dumps(keys, separators=(",", ":")))
    return explorer(
        examples(),
        script=script,
        form=(WEB / "files_query.html").read_text("utf8"),
        style=(WEB / "dialog.css").read_text("utf8") + (WEB / "files_query.css").read_text("utf8"),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Reject stale output")
    mode.add_argument("--refresh", action="store_true", help="Recapture public metadata first")
    args = parser.parse_args()
    if args.refresh:
        examples(refresh=True)
    path = ROOT / "docs" / "files.html"
    content = build()
    if args.check:
        require(path.read_text("utf8") == content, "Stale files.html. Run scripts/build_files.py")
    else:
        path.write_text(content, encoding="utf8", newline="\n")
    print(
        f"Verified {len(FILE_CASES)} release pairs and {sum(c[1] for c in FILE_CASES.values())} GitHub assets"
    )


if __name__ == "__main__":
    main()
