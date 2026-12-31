"""Build or check the pinned stack and local wheel inspection pages."""

from __future__ import annotations

import argparse
from pathlib import Path

from build_site import catalog

from wheelwindow.examples import STACK_TARGETS, footprint_demo, stack_bundle, stack_demo
from wheelwindow.history_view import encoded
from wheelwindow.workbench import PAGES, page

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
WEB = SCRIPTS / "web"


def build(name: str) -> str:
    parts = ["preview.js", "history_index.js"]
    bundle = None
    if name == "stack":
        parts += ["metadata.js", "stack_index.js"]
        bundle = stack_bundle()
        report = stack_demo()
        case = ROOT / "examples" / "stack"
        pins = [p["project"] + "==" + p["version"] for p in report["packages"]]
        for key, expected in (("requirements.txt", pins), ("targets.txt", STACK_TARGETS)):
            if (case / key).read_text("utf8").splitlines() != expected:
                raise SystemExit(f"Incorrect stack example file: {key}")
    else:
        parts += ["wheel_reader.js"]
        report = footprint_demo()
    parts.append(name + "_input.js")
    script = "\n".join((SCRIPTS / part).read_text("utf8") for part in parts)
    if name == "stack":
        script = script.replace("/*CATALOG*/", encoded(catalog()))
    return page(
        name,
        report,
        code=script,
        form=(WEB / (name + "_input.html")).read_text("utf8"),
        style=(WEB / "inputs.css").read_text("utf8"),
        bundle=bundle,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Reject stale site output")
    parser.add_argument("--page", choices=PAGES, help="Build just one page")
    args = parser.parse_args()
    for name in [args.page] if args.page else PAGES:
        path = ROOT / "docs" / (name + ".html")
        content = build(name)
        if args.check:
            if path.read_text("utf8") != content:
                raise SystemExit(f"Stale {name}.html. Run scripts/build_workbench.py")
        else:
            path.write_text(content, encoding="utf8", newline="\n")
        print(f"{name}.html · {len(content.encode('utf8')):,} bytes")


if __name__ == "__main__":
    main()
