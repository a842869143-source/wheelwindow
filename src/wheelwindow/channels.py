"""Compare public GitHub Release assets with PyPI metadata, without downloading files."""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Iterable
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, build_opener

from packaging.version import Version

from .model import MAX_FILES, SAFE_FILENAME, Release, identity, require
from .sources import MAX_JSON, USER_AGENT, _NoRedirect, unique_keys

GITHUB_FORMAT = "wheelwindow.github/v1"
REPOSITORY = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9._-]{1,100}")
TAG = re.compile(r"[a-zA-Z0-9@][a-zA-Z0-9@!._+/-]{0,239}")
SHA256 = re.compile("[0-9a-f]{64}")


def _location(repository: str, tag: str) -> None:
    require(
        isinstance(repository, str)
        and REPOSITORY.fullmatch(repository)
        and repository.split("/")[1] not in (".", ".."),
        "Use --github OWNER/REPO for a public GitHub repository",
    )
    require(
        isinstance(tag, str)
        and TAG.fullmatch(tag)
        and ".." not in tag
        and all(p and not p.startswith(".") and not p.endswith(".") for p in tag.split("/")),
        "Specify a release tag such as --tag v1.2.3",
    )


def _github(url: str) -> tuple[dict | list, bool]:
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2026-03-10",
        },
    )
    try:
        with build_opener(_NoRedirect()).open(request, timeout=18) as response:
            require(response.status == 200, "Incomplete GitHub response")
            data = response.read(MAX_JSON + 1)
            require(len(data) <= MAX_JSON, "GitHub response exceeds 24 MiB")
            # Do not follow API-provided links. Construct every page on the same origin.
            more = 'rel="next"' in response.headers.get("Link", "")
            return json.loads(data.decode("utf-8"), object_pairs_hook=unique_keys), more
    except HTTPError as exc:
        exc.close()
        hint = {
            403: " Check the public API rate limit.",
            404: " Check the public repository and published release tag.",
            429: " Retry after the API rate limit resets.",
        }.get(exc.code, "")
        raise ValueError(f"GitHub HTTP {exc.code}.{hint}") from exc
    except (HTTPException, TimeoutError, URLError) as exc:
        raise ValueError("Could not read GitHub release metadata") from exc


def _id(value: int) -> int:
    require(type(value) is int and 0 < value < 2**53, "Invalid GitHub ID")
    return value


def _name(value: str) -> str:
    require(
        isinstance(value, str)
        and 0 < len(value) <= 512
        and value.isprintable()
        and "/" not in value
        and "\\" not in value,
        "Invalid GitHub asset name",
    )
    return value


def _inventory(assets: list) -> dict:
    """Retain only stable metadata. For example, download_count may change between reads."""
    require(isinstance(assets, list) and len(assets) <= MAX_FILES, "Invalid GitHub asset list")
    rows = {}
    names = set()
    for row in assets:
        require(isinstance(row, dict), "Invalid GitHub asset")
        key, name = _id(row.get("id")), _name(row.get("name"))
        require(key not in rows and name not in names, "Repeated GitHub asset")
        require(
            row.get("state") == "uploaded", "Incomplete GitHub asset. Retry after uploads finish."
        )
        size = row.get("size")
        require(type(size) is int and 0 <= size < 2**53, "Invalid GitHub asset size")
        digest = row.get("digest")
        if digest is not None:
            require(
                isinstance(digest, str) and re.fullmatch("sha256:[0-9a-f]{64}", digest),
                "Invalid GitHub SHA-256",
            )
            digest = digest[7:]
        rows[key] = (name, size, digest)
        names.add(name)
    return rows


def fetch_github(repository: str, tag: str) -> dict:
    """Capture a minimal GitHub inventory after cross-checking both public listings."""
    _location(repository, tag)
    base = f"https://api.github.com/repos/{repository}/releases"
    data, _ = _github(f"{base}/tags/{quote(tag, safe='')}")
    require(isinstance(data, dict), "Invalid GitHub release")
    release_id = _id(data.get("id"))
    canonical_url = data.get("url")
    require(
        data.get("tag_name") == tag
        and data.get("draft") is False
        and isinstance(canonical_url, str)
        and canonical_url.isascii()
        and canonical_url.lower() == f"{base}/{release_id}".lower(),
        "Unexpected GitHub repository, tag or draft release",
    )
    embedded = _inventory(data.get("assets"))
    remaining = embedded.copy()
    inconsistent = "GitHub asset listings changed or are incomplete. Retry after uploads finish."
    for page in range(1, MAX_FILES // 100 + 2):
        part, more = _github(f"{base}/{release_id}/assets?per_page=100&page={page}")
        require(isinstance(part, list) and len(part) <= 100, "Invalid GitHub assets page")
        # Drop each verified ID once. Partial or overlapping pages cannot pass.
        for key, asset in _inventory(part).items():
            require(remaining.pop(key, None) == asset, inconsistent)
        if len(part) < 100 and not more:
            break
    else:
        raise ValueError("Too many GitHub assets pages")
    require(not remaining, inconsistent)
    return {
        "schema": GITHUB_FORMAT,
        "repository": repository,
        "tag": tag,
        "release_id": release_id,
        "assets": [
            {"name": name, "sha256": digest} for name, _, digest in sorted(embedded.values())
        ],
    }


def github_distributions(project_name: str, version_text: str, github: dict) -> tuple[dict, list]:
    """Validate a release snapshot against a canonical project and exact version."""
    require(
        isinstance(github, dict)
        and github.get("schema") == GITHUB_FORMAT
        and set(github) == {"schema", "repository", "tag", "release_id", "assets"},
        "Expected a wheelwindow.github/v1 snapshot",
    )
    _location(github["repository"], github["tag"])
    _id(github["release_id"])
    assets = github["assets"]
    require(isinstance(assets, list) and len(assets) <= MAX_FILES, "Invalid GitHub asset list")
    selected, ignored = {}, []
    seen = set()
    expected = Version(version_text)
    for row in assets:
        require(
            isinstance(row, dict) and set(row) == {"name", "sha256"},
            "Invalid GitHub snapshot asset",
        )
        name, digest = _name(row["name"]), row["sha256"]
        require(name not in seen, "Duplicate GitHub asset name")
        seen.add(name)
        require(
            digest is None or (isinstance(digest, str) and SHA256.fullmatch(digest)),
            "Invalid GitHub SHA-256",
        )
        if not name.endswith((".whl", ".tar.gz", ".zip")):
            ignored.append(name)
            continue
        try:
            project, version, _ = identity(name)
        except ValueError:
            # A generic archive such as docs.zip need not be a Python distribution.
            if name.endswith(".whl"):
                raise
            ignored.append(name)
            continue
        if project != project_name:
            ignored.append(name)
            continue
        require(version == expected, f"Wrong version in GitHub asset {name}")
        selected[name] = digest
    require(selected, "No GitHub distributions for this project and version. Check the tag.")
    return selected, sorted(ignored)


def reconcile(release: Release, github: dict, *, allow_github_only: Iterable[str] = ()) -> dict:
    """Compare exact filenames and listed hashes. A yank is independent of both."""
    require(release.origin == "pypi", "Use an exact PyPI release or a saved PyPI snapshot")
    assets, ignored = github_distributions(release.project, release.version, github)
    pypi = {f.filename: f for f in release.files}
    allowed = set()
    for name in allow_github_only:
        require(
            isinstance(name, str) and SAFE_FILENAME.fullmatch(name),
            "Use an exact distribution filename with --allow-github-only",
        )
        require(name not in allowed, f"Repeated GitHub-only exception for {name}")
        require(
            name in assets and name not in pypi,
            f"Remove the --allow-github-only exception for {name}. It is not a GitHub-only file.",
        )
        allowed.add(name)
    rows = []
    counts = Counter()
    for name in sorted(assets.keys() | pypi.keys()):
        digest, file = assets.get(name), pypi.get(name)
        if name not in assets:
            kind = "pypi_only"
        elif file is None:
            kind = "github_only"
        elif digest is None:
            kind = "unverified"
        elif digest != file.sha256:
            kind = "mismatch"
        else:
            kind = "matched"
        counts[kind] += 1
        rows.append(
            {
                "filename": name,
                "kind": kind,
                "github_sha256": digest,
                "pypi_sha256": file.sha256 if file else None,
                "yanked": file.yanked if file else False,
                "allowed": name in allowed,
            }
        )
    yanked = sum(f.yanked for f in release.files)
    summary = {
        "passed": counts["matched"] + len(allowed) == len(rows) and not yanked,
        "matched": counts["matched"],
        "github_only": counts["github_only"],
        "pypi_only": counts["pypi_only"],
        "mismatch": counts["mismatch"],
        "unverified": counts["unverified"],
        "yanked": yanked,
        "allowed": len(allowed),
        "ignored": len(ignored),
    }
    return {
        "schema": "wheelwindow.reconcile/v1",
        "project": release.project,
        "version": release.version,
        "repository": github["repository"],
        "tag": github["tag"],
        "release_id": github["release_id"],
        "github_files": len(assets),
        "pypi_files": len(pypi),
        "summary": summary,
        "rows": rows,
        "ignored": ignored,
    }


def format_reconciliation(
    result: dict, *, markdown: bool = False, compact: bool = False, all_files: bool = False
) -> str:
    """Show differences first and bound the GitHub job summary. JSON keeps every row."""
    s = result["summary"]
    verdict = "passed" if s["passed"] else "review"
    code = "`" if markdown else ""
    ref = f"{result['repository']} @ {result['tag']}"
    counts = [f"{s['matched']} matching SHA-256"]
    totals = {
        "mismatch": "different",
        "unverified": "unverified",
        "github_only": "GitHub only",
        "pypi_only": "PyPI only",
        "yanked": "yanked on PyPI",
    }
    for key, label in totals.items():
        if s[key]:
            suffix = f" ({s['allowed']} allowed)" if key == "github_only" and s["allowed"] else ""
            counts.append(f"{s[key]} {label}{suffix}")
    ignored = f" · {s['ignored']} other GitHub assets ignored" if s["ignored"] else ""
    lines = [
        ("### WheelWindow · " if markdown else "")
        + f"{result['project']} {result['version']} · GitHub and PyPI · {verdict}",
        "",
        f"{code}{ref}{code} · {result['github_files']} files on GitHub, "
        f"{result['pypi_files']} on PyPI{ignored}",
        "",
        " · ".join(counts),
        "",
    ]
    labels = {
        "matched": "Matching SHA-256",
        "github_only": "GitHub only",
        "pypi_only": "PyPI only",
        "mismatch": "Different SHA-256",
        "unverified": "No GitHub SHA-256",
    }
    findings = [r for r in result["rows"] if all_files or r["kind"] != "matched" or r["yanked"]]
    findings.sort(key=lambda r: (r["allowed"], r["kind"] != "mismatch", not r["yanked"]))
    limit = len(findings) if all_files else 12 if compact else 80
    for row in findings[:limit]:
        label = labels[row["kind"]]
        if row["yanked"]:
            label += " · yanked"
        if row["allowed"]:
            label += " · allowed"
        lines.append(f"- {label} · {code}{row['filename']}{code}")
        if row["kind"] == "mismatch":
            lines.append(f"  - GitHub {code}{row['github_sha256']}{code}")
            lines.append(f"  - PyPI {code}{row['pypi_sha256']}{code}")
    if len(findings) > limit:
        lines.append(f"- {len(findings) - limit} more. See the full reconciliation JSON.")
    if findings:
        lines.append("")
    if s["github_only"] > s["allowed"] or s["pypi_only"]:
        lines.append("Check intended platform exclusions and the files selected for each upload.")
    if s["mismatch"] or s["unverified"]:
        lines.append("Compare both listings with the build receipt before drawing conclusions.")
    lines.append("Public metadata only. File contents, compatibility and provenance are unknown.")
    return "\n".join(lines) + "\n"
