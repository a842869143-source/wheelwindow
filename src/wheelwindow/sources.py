"""Read PyPI metadata, a local dist directory, or a frozen snapshot."""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import time
import zlib
from email.parser import BytesHeaderParser
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import BadZipFile, ZipFile

from packaging.utils import canonicalize_name
from packaging.version import Version

from . import __version__
from .model import MAX_FILES, File, Release, identity, require, timestamp

MAX_JSON = 24 * 1024 * 1024
MAX_METADATA = 4 * 1024 * 1024
USER_AGENT = f"wheelwindow/{__version__} (+https://github.com/a842869143-source/wheelwindow)"


def json_text(obj: object) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + "\n"


def unique_keys(fields: list) -> dict:
    result = {}
    for key, value in fields:
        require(key not in result, "Duplicate JSON key")
        result[key] = value
    return result


def decode(data: bytes) -> dict:
    require(len(data) <= MAX_JSON, "JSON input exceeds 24 MiB")
    result = json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique_keys)
    require(isinstance(result, dict), "Expected a JSON object")
    return result


def load_json(path: Path) -> dict:
    with path.open("rb") as stream:
        return decode(stream.read(MAX_JSON + 1))


def pypi_release(data: dict, name: str, version: str) -> Release:
    info = data["info"]
    require(
        canonicalize_name(info["name"], validate=True) == name, "Wrong project in PyPI response"
    )
    require(Version(info["version"]) == Version(version), "Wrong version in PyPI response")
    rows = data["urls"]
    require(isinstance(rows, list) and len(rows) <= MAX_FILES, "Invalid PyPI file list")
    files = []
    for row in rows:
        kind = row["packagetype"]
        require(kind in ("bdist_wheel", "sdist"), f"Unsupported distribution type: {kind}")
        file = File(
            row["filename"],
            row["digests"]["sha256"],
            row["requires_python"],
            timestamp(row["upload_time_iso_8601"]),
            row["yanked"],
            row.get("size"),
        )
        require(bool(file.tags) == (kind == "bdist_wheel"), "Inconsistent distribution type")
        files.append(file)
    return Release(name, version, "pypi", tuple(files))


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_pypi(spec: str) -> Release:
    parts = spec.split("==")
    require(len(parts) == 2 and all(parts), "Use pypi:project==1.2.3 with an exact version")
    name = canonicalize_name(parts[0], validate=True)
    version = str(Version(parts[1]))
    url = f"https://pypi.org/pypi/{name}/{quote(version, safe='')}/json"
    data = _request(url, "application/json", f"{name}=={version}")
    return pypi_release(data, name, version)


def fetch_index(project: str) -> dict:
    """A single public Index API lookup. File URLs in the result are never followed."""
    name = canonicalize_name(project, validate=True)
    data = _request(f"https://pypi.org/simple/{name}/", "application/vnd.pypi.simple.v1+json", name)
    require(canonicalize_name(data["name"], validate=True) == name, "Wrong project in index")
    require(isinstance(data["files"], list), "Invalid index file list")
    return data


def _request(url: str, accept: str, label: str) -> dict:
    request = Request(
        url, headers={"Accept": accept, "User-Agent": USER_AGENT, "Accept-Encoding": "gzip"}
    )
    client = build_opener(_NoRedirect())
    for attempt in range(3):
        try:
            with client.open(request, timeout=18) as response:
                require(response.status == 200, f"Incomplete PyPI response for {label}")
                if response.headers.get("Content-Encoding") == "gzip":
                    with gzip.GzipFile(fileobj=response) as stream:
                        return decode(stream.read(MAX_JSON + 1))
                return decode(response.read(MAX_JSON + 1))
        except HTTPError as exc:
            exc.close()
            if exc.code not in (500, 502, 503, 504) or attempt == 2:
                raise ValueError(f"PyPI HTTP {exc.code} for {label}") from exc
        except HTTPException as exc:
            raise ValueError(f"Incomplete PyPI response for {label}") from exc
        except (gzip.BadGzipFile, EOFError, zlib.error) as exc:
            raise ValueError(f"Invalid compressed PyPI response for {label}") from exc
        except (TimeoutError, URLError) as exc:
            if attempt == 2:
                raise ValueError(f"Could not reach PyPI for {label}") from exc
        time.sleep(2**attempt)
    raise AssertionError("unreachable")


def wheel_requirement(path: Path) -> str | None:
    """Read only the wheel's core metadata headers. Never extract or import files."""
    name, version, _ = identity(path.name)
    try:
        with ZipFile(path) as archive:
            matches = [
                entry
                for entry in archive.infolist()
                if re.fullmatch(r"[^/\\]+\.dist-info/METADATA", entry.filename)
            ]
            require(len(matches) == 1, f"Expected one .dist-info/METADATA in {path.name}")
            entry = matches[0]
            require(entry.file_size <= MAX_METADATA, f"Oversized metadata in {path.name}")
            with archive.open(entry) as stream:
                payload = stream.read(MAX_METADATA + 1)
    except (BadZipFile, RuntimeError, NotImplementedError, EOFError) as exc:
        raise ValueError(f"Unreadable wheel: {path.name}") from exc
    require(len(payload) <= MAX_METADATA, f"Oversized metadata in {path.name}")
    headers = BytesHeaderParser().parsebytes(payload)
    require(not headers.defects, f"Malformed metadata headers in {path.name}")
    for key in ("Name", "Version", "Requires-Python"):
        require(len(headers.get_all(key, [])) <= 1, f"Duplicate {key} in {path.name}")
    require(
        canonicalize_name(str(headers.get("Name", "")), validate=True) == name
        and Version(str(headers.get("Version", ""))) == version,
        f"Metadata disagrees with filename: {path.name}",
    )
    spec = headers.get("Requires-Python")
    return str(spec).strip() if spec is not None else None


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_dist(directory: Path) -> Release:
    paths = sorted(
        path
        for path in directory.iterdir()
        if path.name.lower().endswith((".whl", ".tar.gz", ".zip"))
    )
    require(0 < len(paths) <= MAX_FILES, "No distributions or too many in the dist directory")
    files = []
    for path in paths:
        require(not path.is_symlink() and path.is_file(), "Expected a regular distribution file")
        size = path.stat().st_size
        require(size > 0, f"Empty distribution: {path.name}")
        _, _, tags = identity(path.name)
        spec = wheel_requirement(path) if tags else None
        files.append(File(path.name, file_hash(path), spec, size=size))
    return Release(files[0].name, str(files[0].version), "dist", tuple(files))


def load(source: str, *, offline: bool = False) -> Release:
    if source.startswith("pypi:"):
        require(not offline, "Offline mode blocks pypi: sources. Supply a snapshot instead.")
        return fetch_pypi(source[5:])
    path = Path(source)
    if path.is_dir():
        return read_dist(path)
    return Release.from_dict(load_json(path))
