"""The same evidence reports for CLI output, the website and its HTML exports."""

from __future__ import annotations

import base64
import hashlib

from . import __version__
from .history_view import encoded
from .interface import interface

PAGES = {
    "stack": (
        "Check pinned packages",
        "Check exact Python package versions across platforms. Find missing wheels and "
        "estimate the download size for each complete target.",
    ),
    "footprint": (
        "Compare wheel sizes",
        "Open Python wheels locally, explore their contents, compare versions and set "
        "archive size budgets. Files stay on your device.",
    ),
}


def _template(name: str, code: str = "", form: str = "", style: str = "") -> str:
    markup, css, js = interface(name)
    title, description = PAGES[name]
    if code:
        if name == "stack":
            markup = markup.replace("connect-src 'none'", "connect-src https://pypi.org")
        markup = (
            markup.replace(
                "font-src 'none'; img-src data:", "font-src 'self'; img-src 'self' data:"
            )
            .replace("<!-- hosted form -->", form)
            .replace(
                "<!-- hosted assets -->",
                '<link rel="icon" href="images/mark.svg">'
                '<meta property="og:image" content="https://a842869143-source.github.io/'
                'wheelwindow/images/social.png"><meta name="twitter:card" content="summary_large_image">',
            )
        )
        css += (
            "\n@font-face{font-family:Space;font-weight:300 700;font-display:swap;"
            "src:url(type/space-grotesk-latin.woff2) format('woff2')}\n" + style
        )
    js = js.replace("/*INPUTS*/", code)
    digest = base64.b64encode(hashlib.sha256(js.encode("utf8")).digest()).decode("ascii")
    return (
        markup.replace("__TITLE__", title)
        .replace("__DESCRIPTION__", description)
        .replace("/*STYLE*/", css)
        .replace("__DIGEST__", digest)
        .replace("/*SCRIPT*/", js)
    )


def page(
    name: str,
    report: dict,
    *,
    code: str = "",
    form: str = "",
    style: str = "",
    bundle: dict | None = None,
) -> str:
    data = {"version": __version__, "tool": name, "hosted": bool(code), "report": report}
    if code:
        # An exported report contains only its result. No input form, live code or other cases.
        data["standalone"] = _template(name).split("/*DATA*/")
        if bundle is not None:
            data["bundle"] = bundle
    return _template(name, code, form, style).replace("/*DATA*/", encoded(data))


def stack_html(report: dict) -> str:
    return page("stack", report)


def footprint_html(report: dict) -> str:
    return page("footprint", report)
