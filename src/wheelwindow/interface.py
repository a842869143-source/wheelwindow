"""Compose all viewers from the same navigation, status marks and theme."""

from __future__ import annotations

from importlib.resources import files


def interface(name: str) -> tuple[str, str, str]:
    assets = files("wheelwindow").joinpath("assets")

    def asset(filename: str) -> str:
        return assets.joinpath(filename).read_text(encoding="utf8")

    header = asset("shell.html")
    label = '<svg><use href="#search"/></svg><span data-t="Check PyPI|查询 PyPI"></span>'
    if name == "trials":
        mark = '<img src="__WHEEL__" alt="" width="30" height="30">'
        action = (
            '<button id="query" class="primary" hidden><svg><use href="#search"/></svg>'
            '<span data-t="Compare PyPI|对比 PyPI"></span></button>'
        )
        current = "history"
    else:
        mark = asset("mark.svg").replace("<svg ", '<svg aria-hidden="true" ')
        if name in ("stack", "footprint"):
            current = name
            icon, caption = (
                ("layers", "Check pins|检查依赖")
                if name == "stack"
                else ("open", "Open wheel|打开 wheel")
            )
            action = (
                f'<button id="newStudy" class="primary" hidden><svg><use href="#{icon}"/></svg>'
                f'<span data-t="{caption}"></span></button>'
            )
        elif name == "files":
            action = (
                '<button id="newCheck" class="primary" hidden><svg><use href="#search"/></svg>'
                '<span data-t="Check files|核对文件"></span></button>'
            )
            current = "fileAudit"
        else:
            action = f'<button id="liveBtn" class="primary" hidden>{label}</button>'
            current = "replay"
    header = (
        header.replace("<!-- brand -->", mark)
        .replace("<!-- primary -->", action)
        .replace(f'id="{current}"', f'id="{current}" aria-current="page"')
    )
    markup = asset(name + ".html")
    style = asset("shared.css")
    modules = ["shared.js"]
    if name in ("stack", "footprint"):
        markup = asset("workbench.html").replace("<!-- tool -->", markup)
        style += "\n" + asset("workbench.css")
        modules.append("workbench.js")
    markup = markup.replace("<!-- shell -->", header)
    style += "\n" + asset(name + ".css")
    if name == "trials":
        modules.append("readiness.js")
    modules.append(name + ".js")
    script = "\n".join(asset(module) for module in modules)
    return markup, style, script
