"""Small GitHub Actions adapter. All user input arrives as data through environment variables."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def option(key: str) -> bool:
    value = os.environ.get("WW_" + key, "false").strip().lower()
    if value not in ("true", "false"):
        raise ValueError(f"{key.lower()} must be true or false")
    return value == "true"


def run() -> int:
    offline = option("OFFLINE")
    mode = os.environ.get("WW_MODE", "enforce").strip().lower()
    if mode not in ("enforce", "warn"):
        raise ValueError("mode must be enforce or warn")
    output = Path(tempfile.mkdtemp(prefix="wheelwindow-", dir=os.environ["RUNNER_TEMP"]))
    if not offline:
        # Do not add packages to the caller's environment or install from their checkout.
        dep = output / "dependency"
        subprocess.run(
            [
                sys.executable,
                "-I",
                "-m",
                "pip",
                "--isolated",
                "install",
                "--disable-pip-version-check",
                "--no-deps",
                "--only-binary=:all:",
                "--require-hashes",
                "--no-cache-dir",
                "--target",
                str(dep),
                "--index-url",
                "https://pypi.org/simple",
                "-r",
                str(ROOT / "scripts/packaging.lock"),
            ],
            check=True,
        )
        sys.path.insert(0, str(dep))
    sys.path.insert(0, str(ROOT / "src"))

    import packaging

    if packaging.__version__ != "26.4":
        raise ValueError("The action needs packaging 26.4. Install the locked dependency first.")

    from wheelwindow import render
    from wheelwindow.cli import evaluate, parser
    from wheelwindow.sources import json_text

    argv = ["check"]
    if offline:
        argv.append("--offline")
    if option("REQUIRE_SDIST"):
        argv.append("--require-sdist")
    for key, flag in (
        ("BASE", "base"),
        ("BUILT", "built"),
        ("POLICY", "policy"),
        ("LIST", "targets"),
        ("AFTER", "after"),
        ("FILE_LIMIT", "file-limit"),
        ("PROJECT_LIMIT", "project-limit"),
        ("PROJECT_USED", "project-used"),
    ):
        value = os.environ.get("WW_" + key, "").strip()
        if value:
            argv.append(f"--{flag}={value}")
    for line in os.environ.get("WW_TARGETS", "").splitlines():
        target = line.partition("#")[0].strip()
        if target:
            argv.append("--target=" + target)
    source = os.environ["WW_SOURCE"].strip()
    if not source:
        raise ValueError("Specify a source")
    args = parser().parse_args([*argv, "--", source])
    if not (
        args.target
        or args.targets
        or args.base
        or args.built
        or args.policy
        or args.file_limit
        or args.project_limit
    ):
        raise ValueError("Supply targets, a baseline, a build receipt or an explicit policy")
    report = evaluate(args)
    receipt, result, html = (
        output / name for name in ("receipt.json", "report.json", "report.html")
    )
    receipt.write_text(json_text(report["release"]), encoding="utf8", newline="\n")
    result.write_text(json_text(report), encoding="utf8", newline="\n")
    html.write_text(render.html([report]), encoding="utf8", newline="\n")
    summary = report["summary"]
    outputs = {
        "receipt": receipt,
        "report": result,
        "html": html,
        "passed": str(summary["passed"]).lower(),
        "lost": summary["lost"],
        "missing": len(summary["missing_targets"]),
        "differences": len(report["differences"]),
    }
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf8") as stream:
        for name, value in outputs.items():
            stream.write(f"{name}={value}\n")
    with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf8") as stream:
        if mode == "warn":
            stream.write("**Advisory check. Policy failures do not block this job.**\n\n")
        stream.write(render.markdown(report, compact=True))
    print(render.title(report))
    print("\n".join(render.description(report)))
    if not summary["passed"] and mode == "warn":
        print("::warning::WheelWindow found a release discrepancy. See the job summary.")
        return 0
    return 0 if summary["passed"] else 1


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except (
        ImportError,
        ValueError,
        KeyError,
        OSError,
        TypeError,
        OverflowError,
        RecursionError,
        subprocess.CalledProcessError,
    ) as exc:
        print("WheelWindow error: " + " ".join(str(exc).splitlines())[:400], file=sys.stderr)
        raise SystemExit(2) from None
