"""Build the GitHub Pages viewer and the offline exhibit from the same reports."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import packaging

import wheelwindow
from wheelwindow.examples import CASES, demo
from wheelwindow.render import html
from wheelwindow.targets import (
    BROWSER_PLATFORMS,
    PLATFORMS,
    PYTHONS,
    higher_platforms,
    parse_target,
    platforms,
    target_lines,
)

ROOT = Path(__file__).resolve().parents[1]
BROWSER_PYTHONS = ("3.9", *PYTHONS)


def catalog() -> dict:
    # Support every public example's target, including when opening a selected
    # history cell in Upload replay. Keep the default replay grid compact.
    examples = json.loads((ROOT / "study/projects.json").read_text("utf8"))
    extra = {
        target.split("@")[1]
        for name in examples
        for target in target_lines(ROOT / "examples/targets" / f"{name}.txt", name)
    }
    systems = (*BROWSER_PLATFORMS, *sorted(extra.difference(BROWSER_PLATFORMS)))
    models = {}
    for py in BROWSER_PYTHONS:
        sample = parse_target(py + "@win_amd64")
        models[py] = {
            key: [f"{t.interpreter}-{t.abi}" for t in sample.ordered if t.platform == platform]
            for key, platform in (("specific", "win_amd64"), ("universal", "any"))
        }
        for os in systems:
            actual = [str(t) for t in parse_target(f"{py}@{os}").ordered]
            compact = [f"{pair}-{p}" for pair in models[py]["specific"] for p in platforms(os)]
            compact.extend(f"{pair}-any" for pair in models[py]["universal"])
            if compact != actual:
                raise ValueError(f"Cannot compact tags for {py}@{os}")
    return {
        "engine": {"wheelwindow": wheelwindow.__version__, "packaging": packaging.__version__},
        "pythons": models,
        "defaults": list(PLATFORMS),
        "platforms": {os: platforms(os) for os in systems},
        "higher": {os: higher_platforms(os) for os in systems},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", type=Path, help="Also save the self-contained offline exhibit")
    parser.add_argument("--check", action="store_true", help="Check for a stale site")
    args = parser.parse_args()
    data = json.dumps(catalog(), separators=(",", ":"))
    core = "\n".join(
        (ROOT / "scripts" / file).read_text("utf8") for file in ("preview.js", "metadata.js")
    )
    ui = (ROOT / "scripts/web_query.js").read_text("utf8").replace("/*CATALOG*/", data)
    reports = [demo(case) for case in CASES]
    # Serve type and social art only on Pages. Exported reports are self-contained.
    live = (
        '<link rel="icon" href="images/mark.svg">\n'
        '<meta property="og:image" content="https://a842869143-source.github.io/'
        'wheelwindow/images/social.png">\n'
        '<meta name="twitter:card" content="summary_large_image">\n'
        "<style>@font-face{font-family:Space;font-weight:300 700;font-display:swap;"
        "src:url(type/space-grotesk-latin.woff2) format('woff2')}"
        + (ROOT / "scripts/web/dialog.css").read_text("utf8")
        + "</style>"
    )
    page = (
        html(reports, live_script=core + "\n" + ui)
        .replace("img-src data:", "font-src 'self'; img-src 'self' data:")
        .replace("<!-- live-assets -->", live)
    )
    path = ROOT / "docs/index.html"
    if args.check:
        if path.read_text("utf8") != page:
            raise SystemExit("Stale website. Run python scripts/build_site.py with packaging 26.4.")
    else:
        path.parent.mkdir(exist_ok=True)
        path.write_text(page, encoding="utf8", newline="\n")
    if args.offline:
        args.offline.write_text(html(reports), encoding="utf8", newline="\n")
    print(
        f"{len(reports)} replays, {len(BROWSER_PYTHONS) * len(PLATFORMS)} default preview targets"
    )


if __name__ == "__main__":
    main()
