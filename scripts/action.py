"""GitHub Actions adapter. All user input arrives as data through environment variables."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]


def setting(key: str, default: str = "") -> str:
    return os.environ.get("WW_" + key, default).strip()


def option(key: str) -> bool:
    value = setting(key, "false").lower()
    if value not in ("true", "false"):
        raise ValueError(f"{key.lower()} must be true or false")
    return value == "true"


def prepare_python(output: Path, offline: bool) -> None:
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


def arguments(offline: bool):
    from wheelwindow.cli import parser

    # argparse echoes invalid choices and numbers directly to the runner log.
    if setting("POLICY") not in ("", "any", "preserve", "require"):
        raise ValueError("policy must be any, preserve or require")
    if after := setting("AFTER"):
        try:
            float(after)
        except ValueError:
            raise ValueError("after must be a number of seconds") from None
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
        value = setting(key)
        if value:
            argv.append(f"--{flag}={value}")
    for line in setting("TARGETS").splitlines():
        target = line.partition("#")[0].strip()
        if target:
            argv.append("--target=" + target)
    source = setting("SOURCE")
    if not source:
        raise ValueError("Specify a source")
    return parser().parse_args([*argv, "--", source])


def github_reference(args):
    from wheelwindow.channels import fetch_github
    from wheelwindow.sources import load_json

    repository, tag = setting("GITHUB_REPOSITORY"), setting("GITHUB_TAG")
    path = setting("GITHUB_SNAPSHOT")
    allowed = [s.strip() for s in setting("ALLOW_GITHUB_ONLY").splitlines() if s.strip()]
    if bool(repository) != bool(tag):
        raise ValueError("Supply github-repository and github-tag together")
    if repository and (path or args.offline):
        raise ValueError("A public GitHub lookup cannot use github-snapshot or offline mode")
    if (repository or path) and args.after is not None:
        raise ValueError("Compare complete GitHub and PyPI inventories without after")
    if path:
        return load_json(Path(path)), allowed
    if repository:
        return fetch_github(repository, tag), allowed
    if allowed:
        raise ValueError("allow-github-only requires a GitHub reference")
    return None, []


def validate_wait(args, source, base, built) -> tuple[str, str]:
    """Validate fixed inputs before polling, even if PyPI still returns 404."""
    from packaging.utils import canonicalize_name
    from packaging.version import Version

    from wheelwindow.cli import selected_targets
    from wheelwindow.targets import target_lines

    if args.offline or args.after is not None or not source.startswith("pypi:"):
        raise ValueError("wait-seconds needs a live PyPI source without after or offline")
    if args.file_limit or args.project_limit or args.project_used:
        raise ValueError("Upload limits apply to staged builds only")
    project, _, version = source[5:].partition("==")
    project, version = canonicalize_name(project, validate=True), Version(version)
    if built and (project != built.project or version != Version(built.version)):
        raise ValueError("The build must match the same project and version")
    if base and base.project != project:
        raise ValueError("Baseline belongs to a different project")
    if args.policy == "preserve" and not base:
        raise ValueError("Preserve needs a baseline")
    if args.targets:
        args.target.extend(target_lines(args.targets, project))
        args.targets = None
    if args.target:
        selected_targets(args, project)
    return project, str(version)


def pending(report: dict, comparison: dict | None) -> bool:
    """Retry only if adding PyPI files could satisfy all fixed inventories."""
    rows = report["rows"]
    failures = report["summary"]["failures"]
    if "empty-baseline" in failures:
        return False

    missing = None
    if comparison:
        counts = comparison["summary"]
        if any(counts[k] for k in ("pypi_only", "mismatch", "unverified", "yanked")):
            return False
        missing = {
            row["filename"]: row["github_sha256"]
            for row in comparison["rows"]
            if row["kind"] == "github_only" and not row["allowed"]
        }
        if not missing or not all(missing.values()):
            return False
    if report["built"]:
        differences = report["differences"]
        if not differences or any(item["issues"] != ["missing"] for item in differences):
            return False
        expected = {d["filename"]: d["expected_sha256"] for d in differences}
        if missing is not None and missing != expected:
            return False
        missing = expected
        if any(row["required"] and row["built"]["status"] != "ready" for row in rows):
            return False
        # Discovery can add targets when a wheel arrives. Explicit targets stay fixed.
        if "no-coverage" in failures and all(
            row["source"] in ("explicit", "host") and row["built"]["status"] != "ready"
            for row in rows
        ):
            return False
    if missing is not None:
        return "missing-sdist" not in failures or any(not n.endswith(".whl") for n in missing)

    # With no receipt, use the evidence available for the selected targets.
    if "missing-sdist" in failures and any(
        item["yanked"] and not item["filename"].endswith(".whl")
        for item in report["release"]["files"]
    ):
        return False
    blocked = {"yanked", "requires-python"}
    if "no-coverage" in failures:
        return any(row["release"]["status"] not in blocked for row in rows)
    return bool(failures) and not any(
        row["required"] and row["release"]["status"] in blocked for row in rows
    )


def inspect_release(args, wait: int):
    from wheelwindow.channels import github_distributions, reconcile
    from wheelwindow.cli import evaluate_release, prepare_check
    from wheelwindow.sources import load

    source, base, built = prepare_check(args)
    identity = validate_wait(args, source, base, built) if wait else None
    github, allowed = github_reference(args)
    if identity and github is not None:
        assets, _ = github_distributions(*identity, github)
        if len(set(allowed)) != len(allowed) or not set(allowed).issubset(assets):
            raise ValueError("Each allow-github-only entry must name a distinct GitHub file")
    if not (
        args.target
        or args.targets
        or args.base
        or args.built
        or args.policy
        or args.file_limit
        or args.project_limit
        or github is not None
    ):
        raise ValueError("Supply targets, a baseline, a receipt, a GitHub reference or a policy")

    # Only re-read the candidate. Other inventories stay fixed and GitHub is queried once.
    deadline = time.monotonic() + wait
    attempt, interval = 0, 5
    while True:
        attempt += 1
        try:
            release = load(source, offline=args.offline)
        except ValueError as exc:
            cause = exc.__cause__
            if not wait or not isinstance(cause, HTTPError) or cause.code != 404:
                raise
            release = None
        if release is not None:
            report = evaluate_release(args, release, base, built)
            comparison = (
                reconcile(release, github, allow_github_only=allowed)
                if github is not None
                else None
            )
            if not wait or not pending(report, comparison):
                break
        delay = min(interval, wait, deadline - time.monotonic())
        if delay <= 0:
            if release is None:
                raise ValueError("PyPI HTTP 404 after waiting. Check the project and version.")
            break
        print(f"Waiting {delay:.1f}s for missing PyPI files (attempt {attempt}).", flush=True)
        time.sleep(delay)
        wait -= delay
        interval = min(30, interval * 2)
    return report, github, comparison, attempt


def run() -> int:
    offline = option("OFFLINE")
    mode = setting("MODE", "enforce").lower()
    if mode not in ("enforce", "warn"):
        raise ValueError("mode must be enforce or warn")
    wait = setting("WAIT_SECONDS", "0")
    if not (wait.isascii() and wait.isdigit() and len(wait) <= 3 and int(wait) <= 300):
        raise ValueError("wait-seconds must be an integer from 0 to 300")
    output = Path(tempfile.mkdtemp(prefix="wheelwindow-", dir=os.environ["RUNNER_TEMP"]))
    prepare_python(output, offline)

    from wheelwindow import render
    from wheelwindow.channels import format_reconciliation
    from wheelwindow.sources import json_text

    report, github, comparison, attempts = inspect_release(arguments(offline), int(wait))
    receipt, result, html = (
        output / name for name in ("receipt.json", "report.json", "report.html")
    )
    receipt.write_text(json_text(report["release"]), encoding="utf8", newline="\n")
    result.write_text(json_text(report), encoding="utf8", newline="\n")
    html.write_text(render.html([report]), encoding="utf8", newline="\n")
    summary = report["summary"]
    passed = summary["passed"] and (comparison is None or comparison["summary"]["passed"])
    outputs = {
        "receipt": receipt,
        "report": result,
        "html": html,
        "passed": str(passed).lower(),
        "check-passed": str(summary["passed"]).lower(),
        "attempts": attempts,
        "lost": summary["lost"],
        "missing": len(summary["missing_targets"]),
        "differences": len(report["differences"]),
    }
    if comparison:
        from wheelwindow.channels_view import html as comparison_html

        counts = comparison["summary"]
        outputs["reconciled"] = str(counts["passed"]).lower()
        for key in ("github_only", "allowed", "pypi_only", "mismatch", "unverified", "yanked"):
            outputs[key.replace("_", "-")] = counts[key]
        for name, data in (("github-receipt", github), ("reconciliation", comparison)):
            path = output / (name + ".json")
            path.write_text(json_text(data), encoding="utf8", newline="\n")
            outputs[name] = path
        page = output / "reconciliation.html"
        page.write_text(comparison_html(comparison), encoding="utf8", newline="\n")
        outputs["reconciliation-html"] = page
    if any("\n" in str(value) or "\r" in str(value) for value in outputs.values()):
        raise ValueError("Expected single-line output values")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf8") as stream:
        for name, value in outputs.items():
            stream.write(f"{name}={value}\n")
    release = report["release"]
    verdict = "PASS" if passed else "FAIL"
    title = f"WheelWindow · {verdict}  {release['project']} {release['version']}"
    with Path(os.environ["GITHUB_STEP_SUMMARY"]).open("a", encoding="utf8") as stream:
        stream.write(f"### {title}\n\n")
        if mode == "warn":
            stream.write("**Advisory check. Policy failures do not block this job.**\n\n")
        if attempts > 1:
            stream.write(f"Final PyPI inventory after {attempts} attempts.\n\n")
        if comparison:
            check_status = "passed" if summary["passed"] else "review"
            channel_status = "passed" if counts["passed"] else "review"
            fragment = format_reconciliation(comparison, markdown=True, compact=True)
            stream.write(f"#### GitHub and PyPI · {channel_status}\n" + fragment.partition("\n")[2])
            stream.write(f"\n#### Coverage and build · {check_status}\n")
        stream.write(render.markdown(report, compact=True).partition("\n")[2])
    print(title)
    print("\n".join(render.description(report)))
    if comparison:
        print(
            f"GitHub only {counts['github_only']} ({counts['allowed']} allowed), "
            f"PyPI only {counts['pypi_only']}, different SHA-256 {counts['mismatch']}, "
            f"unverified {counts['unverified']}, yanked {counts['yanked']}."
        )
    if not passed:
        level = "warning" if mode == "warn" else "error"
        print(f"::{level}::WheelWindow found a release discrepancy. See the job summary.")
    return 0 if passed or mode == "warn" else 1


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
        detail = exc.strerror if isinstance(exc, OSError) and exc.strerror else str(exc)
        detail = " ".join(detail.splitlines())[:400].replace("##[", "# #[").replace("::", ": :")
        print("WheelWindow error: " + detail, file=sys.stderr)
        raise SystemExit(2) from None
