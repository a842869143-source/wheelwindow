"""Compose both viewers from the same navigation, status marks and theme."""

from __future__ import annotations

from importlib.resources import files


def interface(name: str) -> tuple[str, str, str]:
    assets = files("wheelwindow").joinpath("assets")

    def asset(filename: str) -> str:
        return assets.joinpath(filename).read_text(encoding="utf8")

    header = asset("shell.html")
    label = (
        '<svg><use href="#search"/></svg>'
        '<span data-t="Check PyPI|查询 PyPI"></span>'
    )
    if name == "trials":
        mark = '<img src="__WHEEL__" alt="" width="30" height="30">'
        action = f'<a id="query" class="primary" href="index.html?check=1">{label}</a>'
        current = "history"
    else:
        mark = asset("mark.svg").replace("<svg ", '<svg aria-hidden="true" ')
        action = f'<button id="liveBtn" class="primary" hidden>{label}</button>'
        current = "replay"
    header = (
        header.replace("<!-- brand -->", mark)
        .replace("<!-- primary -->", action)
        .replace(f'id="{current}"', f'id="{current}" aria-current="page"')
    )
    markup = asset(name + ".html").replace("<!-- shell -->", header)
    style = asset("shared.css") + "\n" + asset(name + ".css")
    script = asset("shared.js") + "\n" + asset(name + ".js")
    return markup, style, script
