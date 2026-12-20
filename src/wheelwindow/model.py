"""The only accepted inputs are normalized release facts, never distribution code."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timezone

from packaging.specifiers import SpecifierSet
from packaging.tags import Tag
from packaging.utils import canonicalize_name, parse_sdist_filename, parse_wheel_filename
from packaging.version import Version

FORMAT = "wheelwindow.snapshot/v1"
MAX_FILES = 4096
SAFE_FILENAME = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.!+-]{0,510}")


def require(condition: object, message: str) -> None:
    if not condition:
        raise ValueError(message)


def timestamp(text: str) -> datetime:
    require(isinstance(text, str) and "T" in text, "Expected a timestamp with time zone")
    moment = datetime.fromisoformat(text[:-1] + "+00:00" if text.endswith("Z") else text)
    require(moment.tzinfo is not None, "Time zone missing, use e.g. 2026-04-07T01:00:00Z")
    return moment.astimezone(timezone.utc)


def iso(moment: datetime | None) -> str | None:
    return moment.isoformat().replace("+00:00", "Z") if moment is not None else None


def identity(filename: str) -> tuple[str, Version, frozenset[Tag]]:
    require(isinstance(filename, str) and SAFE_FILENAME.fullmatch(filename), "Invalid filename")
    if filename.endswith(".whl"):
        parts = filename.rsplit("-", 3)
        require(len(parts) == 4, f"Invalid wheel filename: {filename}")
        a, b, c = (part.count(".") + 1 for part in (*parts[1:3], parts[3][:-4]))
        require(a * b * c <= 512, f"Excessive tag expansion in {filename}")
        name, version, _, tags = parse_wheel_filename(filename, validate_order=False)
        require(
            all(re.fullmatch(r"[\w]+-[\w]+-[\w]+", str(t), re.ASCII) for t in tags),
            f"Invalid wheel tag in {filename}",
        )
        return name, version, tags
    name, version = parse_sdist_filename(filename)
    return name, version, frozenset()


@dataclass(frozen=True)
class File:
    filename: str
    sha256: str
    requires_python: str | None = None
    uploaded: datetime | None = None
    yanked: bool = False
    size: int | None = None
    tags: frozenset[Tag] = field(init=False, repr=False)
    name: str = field(init=False, repr=False)
    version: Version = field(init=False, repr=False)
    specifier: SpecifierSet = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        name, version, tags = identity(self.filename)
        require(
            isinstance(self.sha256, str) and re.fullmatch("[0-9a-f]{64}", self.sha256),
            f"Missing or invalid SHA-256 for {self.filename}",
        )
        require(type(self.yanked) is bool, f"Invalid yank flag for {self.filename}")
        require(
            self.size is None or (type(self.size) is int and 0 < self.size <= 2**53 - 1),
            f"Invalid byte size for {self.filename}",
        )
        if self.requires_python is not None:
            value = self.requires_python
            require(
                isinstance(value, str)
                and value.isascii()
                and value.isprintable()
                and len(value) <= 512,
                f"Invalid Requires-Python for {self.filename}",
            )
        object.__setattr__(self, "name", name)
        object.__setattr__(self, "version", version)
        object.__setattr__(self, "tags", tags)
        object.__setattr__(self, "specifier", SpecifierSet(self.requires_python or ""))

    def as_dict(self) -> dict:
        return {
            "filename": self.filename,
            "sha256": self.sha256,
            "requires_python": self.requires_python,
            "uploaded": iso(self.uploaded),
            "yanked": self.yanked,
            **({"size": self.size} if self.size is not None else {}),
        }


@dataclass(frozen=True)
class Release:
    project: str
    version: str
    origin: str
    files: tuple[File, ...]

    def __post_init__(self) -> None:
        require(self.origin in ("pypi", "dist"), "Unexpected snapshot origin")
        require(isinstance(self.project, str) and isinstance(self.version, str), "Invalid release")
        project = canonicalize_name(self.project, validate=True)
        version = Version(self.version)
        require(0 < len(self.files) <= MAX_FILES, f"Expected 1 to {MAX_FILES} release files")
        seen = set()
        for f in self.files:
            require(f.filename not in seen, f"Duplicate file: {f.filename}")
            seen.add(f.filename)
            require(
                f.name == project and f.version == version,
                f"Mixed packages or versions: {f.filename} does not belong to {project} {version}",
            )
            if self.origin == "pypi":
                require(f.uploaded is not None, f"Upload date missing for {f.filename}")
            else:
                require(not f.yanked and f.uploaded is None, "Build cannot have PyPI state")
        order = sorted(self.files, key=lambda f: (f.uploaded, f.filename))
        object.__setattr__(self, "project", project)
        object.__setattr__(self, "version", str(version))
        object.__setattr__(self, "files", tuple(order))

    @property
    def start(self) -> datetime | None:
        return self.files[0].uploaded

    def as_dict(self) -> dict:
        return {
            "schema": FORMAT,
            "project": self.project,
            "version": self.version,
            "origin": self.origin,
            "files": [f.as_dict() for f in self.files],
        }

    @classmethod
    def from_dict(cls, obj: dict) -> Release:
        require(isinstance(obj, dict) and obj.get("schema") == FORMAT, "Expected a v1 snapshot")
        rows = obj.get("files")
        require(isinstance(rows, list) and 0 < len(rows) <= MAX_FILES, "Invalid file list")
        files = []
        for row in rows:
            require(isinstance(row, dict), "Invalid file row")
            when = row["uploaded"]
            files.append(
                File(
                    row["filename"],
                    row["sha256"],
                    row["requires_python"],
                    timestamp(when) if when is not None else None,
                    row["yanked"],
                    row.get("size"),
                )
            )
        return cls(obj["project"], obj["version"], obj["origin"], tuple(files))
