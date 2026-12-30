"""Self-contained file comparison. Only the Pages build includes an API client."""

from __future__ import annotations

import base64
import hashlib

from . import __version__
from .history_view import encoded
from .interface import interface


def html(result: dict) -> str:
    return explorer({"report": {"result": result}})


def explorer(examples: dict, *, script: str = "", form: str = "", style: str = "") -> str:
    data = {"version": __version__, "live": bool(script), "cases": examples}
    if script:
        # Embed the very same offline shell as the CLI, never a copy of the live DOM.
        before, after = _template().split("/*DATA*/")
        data["standalone"] = [before, after]
    return _template(script, form, style).replace("/*DATA*/", encoded(data))


def _template(script: str = "", form: str = "", style: str = "") -> str:
    markup, css, js = interface("files")
    live = bool(script)
    if live:
        markup = (
            markup.replace(
                "connect-src 'none'", "connect-src https://api.github.com https://pypi.org"
            )
            .replace("font-src 'none'; img-src data:", "font-src 'self'; img-src 'self' data:")
            .replace("<!-- hosted form -->", form)
            .replace(
                "<!-- hosted assets -->",
                '<link rel="icon" href="images/mark.svg">'
                '<meta property="og:image" content="https://a842869143-source.github.io/'
                'wheelwindow/images/social.png"><meta name="twitter:card" content="summary_large_image">',
            )
        )
    js = js.replace("/*HOSTED_QUERY*/", script)
    digest = base64.b64encode(hashlib.sha256(js.encode("utf8")).digest()).decode("ascii")
    return (
        markup.replace("/*STYLE*/", css + "\n" + style)
        .replace("__DIGEST__", digest)
        .replace("/*SCRIPT*/", js)
    )
