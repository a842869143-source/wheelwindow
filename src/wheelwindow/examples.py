"""Small reproducible questions about public files, never claims about actual installs."""

from __future__ import annotations

from importlib.resources import files

from .channels import reconcile
from .engine import Options, check
from .model import Release
from .sources import decode
from .targets import targets

CASES = {
    "delay": {
        "name": "pandas-2.2.3",
        "targets": [
            f"3.{minor}@manylinux_2_28_{arch}"
            for minor in (10, 11, 12, 13)
            for arch in ("x86_64", "aarch64")
        ],
        "options": Options(after=300),
        "expected": (4, 0, 4, False),
    },
    "partial": {
        "name": "rapidfuzz-3.14.4",
        "base": "rapidfuzz-3.14.3",
        "targets": [
            f"3.{minor}@{platform}"
            for minor in (11, 12, 13, 14)
            for platform in ("manylinux_2_28_x86_64", "win_amd64")
        ],
        "options": Options(include_yanked=True, require_sdist=True),
        "expected": (3, 5, 0, False),
    },
    "recovery": {
        "name": "rapidfuzz-3.14.5",
        "base": "rapidfuzz-3.14.3",
        "targets": [
            f"3.{minor}@{platform}"
            for minor in (11, 12, 13, 14)
            for platform in ("manylinux_2_28_x86_64", "win_amd64")
        ],
        "options": Options(require_sdist=True),
        "expected": (8, 0, 0, True),
    },
    "arm": {
        "name": "autobahn-26.6.1",
        "base": "autobahn-25.12.2",
        "targets": [f"3.{py}@manylinux_2_28_aarch64" for py in ("11", "12", "13", "14", "14t")],
        "options": Options(),
        "expected": (4, 0, 0, False),
    },
    "floor": {
        "name": "pyarrow-18.0.0",
        "base": "pyarrow-17.0.0",
        "targets": [
            f"3.{minor}@macosx_{platform}"
            for minor in (12, 11)
            for platform in ("10_15_x86_64", "12_0_x86_64", "11_0_arm64", "12_0_arm64")
        ],
        "options": Options(),
        "expected": (4, 4, 0, False),
    },
    "repeat": {
        "name": "cargo-xwin-0.24.2",
        "base": "cargo-xwin-0.23.1",
        "targets": [
            f"3.12@{platform}"
            for platform in (
                "win_amd64",
                "win32",
                "manylinux_2_17_armv7l",
                "manylinux_2_17_aarch64",
                "manylinux_2_5_i686",
                "manylinux_2_5_x86_64",
                "macosx_11_0_arm64",
                "macosx_10_12_x86_64",
            )
        ],
        "options": Options(),
        "expected": (5, 3, 0, False),
    },
}


# project-version, GitHub distributions, PyPI distributions, identical, mismatch
FILE_CASES = {
    "files": ("spacy-3.8.14", 40, 30, 30, 0),
    "digest": ("lxml-6.2.1", 164, 164, 163, 1),
    "synced": ("spacy-3.8.16", 40, 40, 40, 0),
}


def file_demo(key: str) -> dict:
    name, *expected = FILE_CASES[key]
    data = decode(files("wheelwindow").joinpath("samples", "channels", name + ".json").read_bytes())
    result = reconcile(Release.from_dict(data["pypi"]), data["github"])
    summary = result["summary"]
    observed = [
        result["github_files"],
        result["pypi_files"],
        summary["matched"],
        summary["mismatch"],
    ]
    if observed != expected or summary["passed"] != (key == "synced"):
        raise ValueError(f"Example {key} no longer matches its recorded outcome")
    return result


STACK_TARGETS = [
    "3.12@manylinux_2_28_x86_64",
    "3.12@manylinux_2_28_aarch64",
    "3.12@macosx_12_0_arm64",
    "3.12@win_amd64",
]


def stack_bundle() -> dict:
    return decode(files("wheelwindow").joinpath("samples", "tools", "stack.json").read_bytes())


def stack_demo() -> dict:
    from .stack import evaluate

    report = evaluate(stack_bundle(), targets(STACK_TARGETS, []))
    if (
        report["summary"]["missing"] != 1
        or report["targets"][1]["blocked"] != ["hdbscan"]
        or len(report["packages"]) != 6
    ):
        raise ValueError("Recheck the Linux ARM64 stack example")
    return report


def footprint_demo() -> dict:
    report = decode(
        files("wheelwindow").joinpath("samples", "tools", "footprint.json").read_bytes()
    )
    if (
        report["summary"]["growth"] != 44_832
        or report["candidate"]["size"] != 169_126
        or report["base"]["size"] != 124_294
    ):
        raise ValueError("Recheck the WheelWindow size example")
    return report


def sample(name: str) -> Release:
    path = files("wheelwindow").joinpath("samples", name + ".json")
    return Release.from_dict(decode(path.read_bytes()))


def demo(key: str) -> dict:
    case = CASES[key]
    report = check(
        sample(case["name"]),
        targets(case["targets"], []),
        base=sample(case["base"]) if "base" in case else None,
        options=case["options"],
    )
    summary = report["summary"]
    observed = tuple(summary[k] for k in ("covered", "lost", "later", "passed"))
    if observed != case["expected"]:
        raise ValueError(f"Example {key} no longer matches its recorded outcome: {observed}")
    report["example"] = key
    return report
