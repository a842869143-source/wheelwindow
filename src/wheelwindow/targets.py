"""Generate concrete installer tags for a host or a small, explicit CPython model."""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass
from functools import cached_property, lru_cache
from itertools import chain
from pathlib import Path

from packaging.tags import Tag, compatible_tags, cpython_tags, mac_platforms, sys_tags
from packaging.utils import canonicalize_name
from packaging.version import Version

from .model import Release, require

HOST_SCHEMA = "wheelwindow.target/v1"
PYTHONS = ("3.10", "3.11", "3.12", "3.13", "3.14", "3.15", "3.13t", "3.14t", "3.15t")
PLATFORMS = (
    "manylinux_2_17_x86_64",
    "manylinux_2_28_x86_64",
    "manylinux_2_28_aarch64",
    "musllinux_1_2_x86_64",
    "musllinux_1_2_aarch64",
    "win_amd64",
    "win_arm64",
    "macosx_12_0_x86_64",
    "macosx_12_0_arm64",
)
DEFAULTS = tuple(f"{py}@{platform}" for py in PYTHONS for platform in PLATFORMS)
# Extra floors for a pasted target list or a link from history to the replay.
# Never add these to the implicit CLI grid or the nine default replay lanes.
BROWSER_PLATFORMS = (
    *PLATFORMS,
    "win32",
    "manylinux_2_5_i686",
    "manylinux_2_5_x86_64",
    "manylinux_2_17_aarch64",
    "manylinux_2_17_armv7l",
    "manylinux_2_17_i686",
    "manylinux_2_17_ppc64le",
    "manylinux_2_17_s390x",
    "manylinux_2_28_i686",
    "manylinux_2_31_armv7l",
    "manylinux_2_39_riscv64",
    *(
        f"manylinux_2_{minor}_{arch}"
        for minor in (24, 31, 34, 35, 39)
        for arch in ("x86_64", "aarch64")
    ),
    "musllinux_1_2_armv7l",
    "musllinux_1_2_i686",
    "musllinux_1_2_riscv64",
    *(f"macosx_10_{minor}_x86_64" for minor in (9, 12, 13, 14, 15)),
    *(f"macosx_{major}_0_{arch}" for major in (11, 13, 14, 15, 26) for arch in ("x86_64", "arm64")),
)
LIMIT = 256
_LINUX = re.compile(
    r"(manylinux_2|musllinux_1)_(0|[1-9]\d?)_"
    r"(x86_64|aarch64|i686|armv7l|ppc64|ppc64le|s390x|riscv64|loongarch64)",
    re.ASCII,
)
_MAC = re.compile(r"macosx_(1\d|2\d)_(0|[1-9]\d?)_(x86_64|arm64)")
_PYTHON = re.compile(r"3\.(9|1[0-5])(?:\.(0|[1-9]\d{0,2}))?(t?)", re.ASCII)


def platforms(text: str) -> tuple[str, ...]:
    if text in ("win_amd64", "win_arm64", "win32"):
        return (text,)
    match = _MAC.fullmatch(text)
    if match:
        major, minor, arch = match.groups()
        os_version = int(major), int(minor)
        require(
            ((10, 9) <= os_version <= (10, 15) and arch == "x86_64")
            or (int(major) >= 11 and int(minor) == 0),
            "Use macOS 10.9–10.15 x86_64 or 11+ with minor 0",
        )
        return tuple(mac_platforms(version=os_version, arch=arch))
    match = _LINUX.fullmatch(text)
    if match:
        family, minor, arch = match.groups()
        musl = family == "musllinux_1"
        floor = 0 if musl else (5 if arch in ("x86_64", "i686") else 17)
        require(int(minor) >= floor, f"Unsupported platform floor: {text}")
        aliases = {17: "manylinux2014", 12: "manylinux2010", 5: "manylinux1"}
        tags = []
        for n in range(int(minor), floor - 1, -1):
            tags.append(f"{family}_{n}_{arch}")
            if not musl and n in aliases:
                tags.append(f"{aliases[n]}_{arch}")
        tags.append(f"linux_{arch}")
        return tuple(tags)
    raise ValueError(
        f"Unsupported platform '{text}'. Try manylinux_2_28_x86_64 or use a host file."
    )


@dataclass(frozen=True)
class Target:
    label: str
    python: Version
    ordered: tuple[Tag, ...]
    source: str = "explicit"

    @cached_property
    def accepted(self) -> frozenset[Tag]:
        return frozenset(self.ordered)

    @cached_property
    def abis(self) -> frozenset[tuple[str, str]]:
        return frozenset((t.interpreter, t.abi) for t in self.ordered)

    def host_dict(self) -> dict:
        return {
            "schema": HOST_SCHEMA,
            "python": str(self.python),
            "tags": [str(t) for t in self.ordered],
        }


def parse_target(text: str, *, source: str = "explicit") -> Target:
    if text == "local":
        return host()
    py, _, platform = text.partition("@")
    match = _PYTHON.fullmatch(py)
    if not match or not platform:
        raise ValueError(f"Expected 3.12@win_amd64 or 3.13.1t@manylinux_2_28_aarch64, got '{text}'")
    minor, patch, thread = match.groups()
    require(not thread or int(minor) >= 13, "Free-threaded targets start at 3.13t")
    version = 3, int(minor)
    interpreter = f"cp3{minor}"
    os_tags = platforms(platform)
    compiled = cpython_tags(version, [interpreter + thread], os_tags)
    pure = compatible_tags(version, interpreter, os_tags)
    tags = tuple(dict.fromkeys(chain(compiled, pure)))
    return Target(text, Version(f"3.{minor}.{patch or '0'}"), tags, source)


def host() -> Target:
    """Capture effective tags and release version only, never usernames or paths."""
    py = Version(".".join(map(str, sys.version_info[:3])))
    tags = tuple(sys_tags())
    return Target(f"host-{py}@{tags[0]}", py, tags, "host")


def read_host(obj: dict) -> Target:
    require(obj.get("schema") == HOST_SCHEMA, "Expected a v1 host target file")
    py = obj["python"]
    require(
        isinstance(py, str) and re.fullmatch(r"3\.\d{1,2}\.\d{1,3}", py, re.ASCII),
        "Invalid target Python version",
    )
    values = obj["tags"]
    require(isinstance(values, list) and 0 < len(values) <= 8192, "Invalid host tag list")
    tags = []
    for value in values:
        require(
            isinstance(value, str)
            and re.fullmatch(r"\w{1,50}-\w{1,50}-\w{1,100}", value, re.ASCII),
            "Expected a single uncompressed installer tag",
        )
        tags.append(Tag(*value.split("-")))
    return Target(f"host-{py}@{tags[0]}", Version(py), tuple(tags), "host")


def target_lines(path: Path, project: str | None = None) -> list[str]:
    require(path.stat().st_size <= 65536, "Targets file exceeds 64 KiB")
    values = []
    for line in path.read_text("utf-8-sig").splitlines():
        if line.strip().startswith("# wheelwindow-project:") and project:
            name = canonicalize_name(line.partition(":")[2].strip(), validate=True)
            require(name == project, f"Targets file is for {name}, got {project}")
        if target := line.partition("#")[0].strip():
            values.append(target)
    require(values, "Targets file is empty")
    return values


def _floors(platform: str) -> tuple[str, ...]:
    """Map supported wheel platform labels to plausible runtime floors."""
    if platform in ("win32", "win_arm64", "win_amd64"):
        return (platform,)
    for alias, minor in (("manylinux2014_", 17), ("manylinux2010_", 12), ("manylinux1_", 5)):
        if platform.startswith(alias):
            platform = f"manylinux_2_{minor}_{platform[len(alias) :]}"
            break
    if _LINUX.fullmatch(platform):
        try:
            platforms(platform)
        except ValueError:
            return ()
        return (platform,)
    mac = re.fullmatch(r"macosx_(1\d|2\d)_(\d{1,2})_(arm64|x86_64|universal2)", platform)
    if not mac:
        return ()
    major, minor = int(mac[1]), int(mac[2])
    if (major == 10 and minor > 15) or (major > 10 and minor != 0):
        return ()
    result = []
    if mac[3] in ("x86_64", "universal2"):
        result.append(f"macosx_{major}_{max(minor, 9) if major == 10 else 0}_x86_64")
    if mac[3] in ("arm64", "universal2"):
        result.append(f"macosx_{max(major, 11)}_0_arm64")
    return tuple(result)


@lru_cache(maxsize=64)
def higher_platforms(platform: str) -> dict[str, tuple[int, str]]:
    """For each newly accepted platform tag, find the first higher same-arch floor."""
    linux = _LINUX.fullmatch(platform)
    mac = _MAC.fullmatch(platform)
    if linux:
        family, minor, arch = linux.groups()
        higher = [f"{family}_{i}_{arch}" for i in range(int(minor) + 1, 100)]
    elif mac:
        major, minor, arch = mac.groups()
        higher = []
        if major == "10":
            higher.extend(f"macosx_10_{i}_{arch}" for i in range(int(minor) + 1, 16))
        higher.extend(f"macosx_{i}_0_{arch}" for i in range(int(major) + 1, 30))
    else:
        return {}
    known = set(platforms(platform))
    result = {}
    for rank, label in enumerate(higher):
        for t in platforms(label):
            if t not in known:
                result[t] = (rank, label)
                known.add(t)
    return result


@lru_cache(maxsize=1)
def _grid() -> tuple[Target, ...]:
    return tuple(parse_target(t, source="grid") for t in DEFAULTS)


def discover(
    reference: Release, include_yanked: bool = False, *, candidate: Release | None = None
) -> list[Target]:
    """Add witnesses from actual tags so fixed modern CI images don't hide a floor bump."""
    standard = list(_grid())
    # ABI pairs are independent of platform on the modeled CPython builds.
    versions = {t.label.split("@")[0]: t for t in standard}
    versions["3.9"] = parse_target("3.9@win_amd64")
    extra: dict[str, Target] = {}
    for f in chain(reference.files, candidate.files if candidate else ()):
        if f.yanked and not include_yanked:
            continue
        for tag in sorted(f.tags, key=str):
            for floor in _floors(tag.platform):
                for py, model in versions.items():
                    label = f"{py}@{floor}"
                    if label in DEFAULTS or label in extra:
                        continue
                    if (tag.interpreter, tag.abi) not in model.abis:
                        continue
                    if not f.specifier.contains(model.python, prereleases=True):
                        continue
                    target = parse_target(label, source="wheel")
                    if tag in target.accepted:
                        extra[label] = target
                        require(
                            len(extra) + len(standard) <= LIMIT,
                            "Too many wheel platforms. Supply explicit targets.",
                        )
    return standard + [extra[key] for key in sorted(extra)]


def targets(values: list[str], hosts: list[dict]) -> list[Target]:
    require(len(values) + len(hosts) <= LIMIT, f"Use at most {LIMIT} targets")
    selected = [parse_target(t) for t in values]
    selected.extend(read_host(obj) for obj in hosts)
    require(len({t.label for t in selected}) == len(selected), "Duplicate target")
    require(selected, "No explicit targets supplied")
    return selected
