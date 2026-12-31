// Shared UI for all standalone reports. The theme is the only saved preference.
function toolsForPage(translate, glyphFor) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const theme = document.getElementById("theme");
  const savedKey = "wheelwindow:appearance";
  let choice;
  try {
    if (location.protocol.startsWith("http")) choice = localStorage.getItem(savedKey);
  } catch {}
  const dark = () => choice === "dark" || (choice !== "light" && media.matches);
  function applyTheme() {
    const night = dark();
    root.dataset.theme = night ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = night ? "#17191f" : "#ffffff";
    theme.replaceChildren(glyphFor(night ? "sun" : "moon"));
    theme.title = night ? translate("Switch to light mode","切换到浅色") : translate("Switch to dark mode","切换到深色");
    theme.setAttribute("aria-label", theme.title);
  }
  theme.onclick = () => {
    choice = dark() ? "light" : "dark";
    applyTheme();
    try {
      if (location.protocol.startsWith("http")) localStorage.setItem(savedKey, choice);
    } catch {}
  };
  media.addEventListener("change",applyTheme);
  const updateTools = toolFinder(translate, glyphFor);
  function update() {
    applyTheme();
    updateTools();
    const language = document.getElementById("lang");
    language.lang = translate("zh-CN","en");
    language.replaceChildren(glyphFor("globe"),translate("中文","English"));
    language.title = translate("切换到中文","Switch to English");
    // Preserve the project or example in the URL when navigating past the rail.
    document.querySelector("nav [aria-current]").onclick = event => {
      if (event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
      event.preventDefault();
      window.scrollTo(0, 0);
    };
    const skip = document.querySelector(".skip");
    skip.onclick = event => {
      event.preventDefault();
      document.getElementById("content").focus();
    };
  }
  // Only a public, explicitly requested lookup can prefill another hosted tool.
  function linkFiles(release) {
    const link = new URL("https://a842869143-source.github.io/wheelwindow/files.html");
    link.searchParams.set("lang", translate("en", "zh"));
    if (release) {
      link.hash = "check?" + new URLSearchParams({name:release.project, version:release.version});
    }
    document.getElementById("fileAudit").href = link.href;
  }
  function wheel(states, selected, title) {
    const ns = "http://www.w3.org/2000/svg";
    const view = document.createElementNS(ns, "svg");
    view.setAttribute("viewBox","0 0 100 100");
    view.setAttribute("aria-hidden","true");
    const n = states.length;
    const gap = Math.min(0.18, 0.012 * n);
    const mark = document.createElement("div");
    mark.className = "wheel";
    mark.setAttribute("role","img");
    mark.setAttribute("aria-label",title);
    // Follow table order clockwise, starting at twelve o'clock. The dot follows the selection.
    states.forEach((state, i) => {
      const a = document.createElementNS(ns, "circle");
      a.setAttribute("cx", "50");
      a.setAttribute("cy", "50");
      a.setAttribute("r", "39");
      a.setAttribute("class", state);
      a.setAttribute("pathLength", n);
      a.setAttribute("stroke-dasharray", [1-gap, n-1+gap].join(" "));
      a.setAttribute("transform", "rotate("+(-90+360*(i+gap/2)/n)+" 50 50)");
      view.append(a);
    });
    if (selected >= 0 && selected < n) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("class","pin");
      dot.setAttribute("cx","50");
      dot.setAttribute("cy","2.5");
      dot.setAttribute("r","2.3");
      dot.setAttribute("transform","rotate("+360*(selected+0.5)/n+" 50 50)");
      view.append(dot);
    }
    const score = document.createElement("span");
    const count = document.createElement("strong");
    count.textContent = states.filter(s=>s==="ok" || s==="ready").length;
    score.append(count, "/"+n);
    mark.classList.toggle("dense", n > 9);
    mark.append(view,score);
    return mark;
  }
  return {update, wheel, linkFiles};
}

// All actions point to controls already on this page. No search query leaves the tab.
function toolFinder(t, icon) {
  const $ = id => document.getElementById(id);
  const opener = $("findTool"), dialog = $("toolbox"), box = $("toolText"), list = $("toolList");
  const shortcuts = [
    ["stack","layers","Check pinned packages across platforms","按平台检查固定版本的依赖","pins python requirements.txt dependencies 依赖清单 依赖检查 兼容性"],
    ["footprint","area","Compare wheel contents and sizes","比较两个 wheel 的内容和体积","local diff budget growth duplicates duplicate files treemap 体积预算 体积分析 文件大小 本地 重复文件 增长"],
    ["fileAudit","align","Match GitHub and PyPI files","核对 GitHub 和 PyPI 的文件","sha256 sha-256 digest hash assets reconcile 摘要 哈希 文件核对"],
    ["history","grid","Find a version with the wheels you need","查找满足目标的历史版本","latest recovery versions platform 最新 恢复"],
    ["replay","timeline","Replay the upload timeline","回放文件到达的时间线","delay late upload time 延迟 耗时"],
  ];
  let rows = [], index = 0;
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";
  opener.querySelector("kbd").textContent = shortcut;
  function mark(move) {
    for (const [i, node] of Array.from(list.children).entries()) {
      node.setAttribute("aria-selected", String(index === i));
      if (index === i) {
        box.setAttribute("aria-activedescendant", node.id);
        if (move) node.scrollIntoView({block:"nearest"});
      }
    }
  }
  function choose(i) {
    const item = rows[i];
    if (!item) return;
    dialog.close();
    item.el.click();
  }
  function draw() {
    index = 0;
    box.removeAttribute("aria-activedescendant");
    list.replaceChildren();
    const match = box.value.trim().toLowerCase().split(/\s+/);
    const actions = [];
    const current = document.querySelector("nav [aria-current]");
    const primary = document.querySelector(".utilities .primary:not([hidden])");
    if (primary && !primary.disabled) {
      actions.push({el:primary, key:"new open 新建 打开", symbol:"open",
        name:primary.textContent.trim(), note:current.querySelector("span").textContent});
    }
    for (const [id,symbol,en,cn,keywords] of shortcuts) {
      const el = $(id);
      const name = el.querySelector("span").textContent;
      actions.push({el, symbol, name, note:t(en,cn),
        key:[id,en,cn,keywords,el.querySelector("span").dataset.t].join(" ")});
    }
    actions.push({el:$("theme"),symbol:"moon",name:$("theme").title,note:t("Appearance","外观"),key:"theme dark light 主题 深色 浅色"});
    rows = actions.filter(row=>match.every(q=>(row.name+" "+row.key+" "+row.note).toLowerCase().includes(q)));
    $("emptyTools").hidden = !!rows.length;
    rows.forEach(({el,symbol,name,note},i)=>{
      const option = document.createElement("div"), text = document.createElement("div");
      option.id = "tool-option-" + i;
      option.setAttribute("role","option");
      const title = document.createElement("strong"), detail = document.createElement("span");
      title.textContent = name;
      detail.textContent = note;
      text.append(title,detail);
      option.append(icon(symbol),text,icon(el === current ? "check" : "right"));
      option.onclick = () => choose(i);
      option.onpointermove = () => { if (index !== i) { index = i; mark(false); } };
      list.append(option);
    });
    list.scrollTop = 0;
    mark(false);
  }
  function open() {
    if (opener.hidden || document.querySelector("dialog[open]")) return;
    box.value = "";
    draw();
    dialog.showModal();
    box.focus();
  }
  document.addEventListener("keydown", e=>{
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k" || opener.hidden) return;
    if (document.querySelector("dialog[open]") && !dialog.open) return;
    e.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
  box.oninput = draw;
  box.onkeydown = e=>{
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); dialog.close(); }
    if (!rows.length) return;
    if (e.key === "Enter") { e.preventDefault(); choose(index); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      index = (index + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      mark(true);
    }
  };
  $("closeTools").onclick = () => dialog.close();
  opener.onclick = open;
  dialog.addEventListener("click",e=>{
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  return () => {
    opener.hidden = document.querySelector("nav").hidden;
    box.placeholder = t("Find a tool or action…","查找工具或操作…");
    opener.title = t("Find a tool","查找工具") + " (" + shortcut + ")";
    opener.setAttribute("aria-label",opener.title);
    $("closeTools").setAttribute("aria-label", t("Close","关闭"));
    for (const [id, ,en,cn] of shortcuts) {
      const link = $(id);
      link.title = t(en,cn);
      if ((id === "stack" || id === "footprint") && !link.hasAttribute("aria-current")) {
        const base = document.getElementById("liveBtn")?.hidden ?
          "https://a842869143-source.github.io/wheelwindow/" : "";
        link.href = base + id + ".html?lang=" + t("en","zh");
      }
    }
  };
}
