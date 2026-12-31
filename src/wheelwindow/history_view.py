"""Render public case studies and local history reports from the same evidence."""

from __future__ import annotations

import base64
import hashlib
import json
from importlib.resources import files

from packaging.version import Version

from . import __version__
from .interface import interface
from .model import require, timestamp


def matrix(result: dict) -> dict:
    """Keep a compact ordered record of each earliest eligible file or rejection."""
    labels = result["targets"] + (["sdist"] if result["require_sdist"] else [])
    releases = {}
    for row in result["rows"]:
        matches = row["first_matches"]
        cells = [matches[key] if key in matches else [None, row["missing"][key]] for key in labels]
        n = sum(f is not None and timestamp(t) <= timestamp(row["cutoff"]) for f, t in cells)
        require(row["ready_at_cutoff"] == n, "History and individual matches disagree")
        releases[row["version"]] = {
            "first": row["first_upload"],
            "files": row["files"],
            "yanked": row["yanked"],
            "equivalent": row["equivalent_groups"],
            "cells": cells,
        }
    return {"targets": labels, "releases": releases}


def encoded(obj: dict) -> str:
    return (
        json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        .replace("<", r"\u003c")
        .replace(">", r"\u003e")
        .replace("&", r"\u0026")
    )


def page(
    projects: dict,
    *,
    local: bool,
    after: int = 300,
    live_script: str = "",
    live_form: str = "",
    live_css: str = "",
) -> str:
    assets = files("wheelwindow").joinpath("assets")
    markup, css, script = interface("trials")

    def image(name: str, kind: str) -> str:
        body = base64.b64encode(assets.joinpath(name).read_bytes()).decode("ascii")
        return f"data:image/{kind};base64,{body}"

    if local:
        markup = markup.split("<!-- social -->")[0] + markup.split("<!-- end social -->")[1]
        css = "\n".join(line for line in css.splitlines() if not line.startswith("@font-face"))
    elif live_script:
        css += "\n" + live_css
        markup = markup.replace("connect-src 'none'", "connect-src https://pypi.org")
        markup = markup.replace("img-src data:", "img-src 'self' data:")
        markup = markup.replace("<!-- hosted form -->", live_form)
        script = script.replace("/*HOSTED_QUERY*/", live_script)
    digest = base64.b64encode(hashlib.sha256(script.encode("utf8")).digest()).decode("ascii")
    # The visible matrix keeps explicit input order. Offline reports and saved
    # examples can use Python's version ordering without bundling an index reader.
    ordered = {
        name: {**p, "version_order": sorted(p["versions"], key=Version)}
        for name, p in projects.items()
    }
    data = {"version": __version__, "projects": ordered, "local": local, "after": after}
    return (
        markup.replace("/*STYLE*/", css)
        .replace("__DIGEST__", digest)
        .replace("__FONT__", "'none'" if local else "'self'")
        .replace("__MARK__", image("mark.svg", "svg+xml"))
        .replace("__WHEEL__", image("wheel.webp", "webp"))
        .replace("/*SCRIPT*/", script)
        .replace("/*DATA*/", encoded(data))
    )


def history_html(result: dict) -> str:
    project = result["project"]
    versions = [r["version"] for r in result["rows"]]
    example = {
        "label": project,
        "versions": versions,
        "focus": versions[-1],
        "sdist": result["require_sdist"],
        "skipped": result["skipped_index_filenames"],
        **matrix(result),
    }
    return page({project: example}, local=True, after=result["after"])
