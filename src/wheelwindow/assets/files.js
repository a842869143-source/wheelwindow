// All file facts are text nodes. Standalone exports have no network client.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const {cases, version, live, standalone, locale} = JSON.parse($("payload").textContent);
  const home = "https://github.com/a842869143-source/wheelwindow";
  const language = new URLSearchParams(location.search).get("lang") || locale;
  let zh = language ? language === "zh" : navigator.language.startsWith("zh");
  const t = (en, cn) => zh ? cn : en;
  const el = (tag, text, style) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (style) node.className = style;
    return node;
  };
  function icon(id) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#" + id);
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
  }
  const ui = toolsForPage(t, icon);
  const entries = Object.entries(cases);
  const needsCheck = r => r.yanked || (!r.allowed && r.kind !== "matched");
  const changed = r => r.yanked || r.kind !== "matched";
  let key, report, item, recent, selection, filter, shown, format = "cli", client = null, toastTimer;
  const rowState = row => row.yanked ? "yanked" : row.allowed ? "allowed" : row.kind;
  function kind(code) {
    return {
      matched: [t("Same SHA-256","摘要一致"),"ok","check"],
      mismatch: [t("Different SHA-256","摘要不同"),"gap","difference"],
      github_only: [t("GitHub only","仅 GitHub"),"gap","gap"],
      pypi_only: [t("PyPI only","仅 PyPI"),"gap","gap"],
      unverified: [t("No GitHub hash","GitHub 无摘要"),"late","inspect"],
      yanked: [t("Yanked","已撤回"),"yanked","yank"],
      allowed: [t("Allowed","已允许"),"late","check"]
    }[code];
  }
  function flag(code) {
    const [name, tone, glyph] = kind(code);
    const label = el("span", undefined, "flag " + tone);
    label.append(icon(glyph),name);
    return label;
  }
  function toast(message) {
    $("toast").textContent = message;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").hidden = true, 2200);
  }
  async function copy(value) {
    $("exports").open = false;
    try {
      await navigator.clipboard.writeText(value);
      toast(t("Copied","已复制"));
    } catch {
      $("text").value = value;
      $("fallback").showModal();
      $("text").select();
    }
  }
  function save(data, tag) {
    download(JSON.stringify(data, null, 2) + "\n",tag + ".json","application/json");
  }
  function download(content, suffix, type) {
    const url = URL.createObjectURL(new Blob([content], {type}));
    const a = el("a");
    a.download = [report.project, report.version, suffix].join("-");
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $("exports").open = false;
  }
  function urls(result) {
    return {
      github: "https://github.com/" + result.repository + "/releases/tag/" + encodeURIComponent(result.tag),
      pypi: "https://pypi.org/project/" + result.project + "/" + encodeURIComponent(result.version) + "/#files"
    };
  }
  const time = () => item.checked ? item.checked.slice(0,19).replace("T"," ") + " UTC" : "";
  function markdown(single = false) {
    const s = report.summary, links = urls(report);
    const changes = report.rows.filter(changed).sort((a,b) =>
      Number(a.allowed) - Number(b.allowed) || Number(b.kind==="mismatch") - Number(a.kind==="mismatch"));
    const rows = single ? [selection] : changes.slice(0, 40);
    const lines = [
      "### " + report.project + " " + report.version + " · " + t("release files", "发行文件"),
      "",
      "[GitHub](" + links.github + ") (" + report.github_files + ") / [PyPI](" + links.pypi + ") (" + report.pypi_files + ")",
      t(s.matched + " matching hashes, " + s.github_only + " GitHub only, " + s.pypi_only + " PyPI only, " +
        s.mismatch + " different, " + s.unverified + " unverified, " + s.yanked + " yanked, " + s.allowed + " allowed.",
        s.matched + " 份摘要一致，" + s.github_only + " 份仅 GitHub，" + s.pypi_only + " 份仅 PyPI，" +
        s.mismatch + " 份摘要不同，" + s.unverified + " 份无法核实，" + s.yanked + " 份已撤回，" + s.allowed + " 份已允许。"),
      ""
    ];
    for (const r of rows) {
      const tags = [r.kind, ...(r.yanked ? ["yanked"] : []), ...(r.allowed ? ["allowed"] : [])];
      lines.push("- `" + r.filename + "` — " + tags.map(x => kind(x)[0]).join(", "));
      if (single || r.kind === "mismatch") {
        if (r.github_sha256) lines.push("  - GitHub SHA-256 `" + r.github_sha256 + "`");
        if (r.pypi_sha256) lines.push("  - PyPI SHA-256 `" + r.pypi_sha256 + "`");
      }
    }
    if (!single && changes.length > rows.length) {
      lines.push(t("First 40 differences shown. Export JSON for the full list.", "这里只列前 40 项差异，完整清单见 JSON 导出。"));
    }
    lines.push("", "WheelWindow " + version + (time() ? " · " + time() : "") + " · " +
      t("Listed metadata only. Publication policies may differ.", "仅核对列出的元数据，两站的发布策略可能不同。"));
    return lines.join("\n");
  }
  function outcome(r) {
    const n = r.rows.filter(needsCheck).length;
    const s = r.summary;
    if (!n) return s.allowed ?
      t("Passed with exceptions","按例外规则通过") :
      t("All " + s.matched + " files match", s.matched + " 个文件全部一致");
    if (s.github_only === n && !s.yanked && !s.allowed) return t(n + (n === 1 ? " file" : " files") + " only on GitHub", n + " 个文件仅在 GitHub");
    if (s.pypi_only === n && !s.yanked) return t(n + (n === 1 ? " file" : " files") + " only on PyPI", n + " 个文件仅在 PyPI");
    if (s.mismatch === n && !s.yanked) return t(n + (n === 1 ? " hash differs" : " hashes differ"), n + " 个摘要不同");
    return t(n + (n === 1 ? " file to review" : " files to review"), n + " 个文件待核实");
  }
  function overview() {
    const s = report.summary;
    $("headline").textContent = outcome(report);
    $("description").textContent = s.passed && !s.allowed ?
      t("Every filename and SHA-256 agrees across both sites.","两站的文件名和 SHA-256 全部一致。") :
      t(s.matched + " of " + report.rows.length + " filenames have the same SHA-256 on both sites.",
        "两站共列出 " + report.rows.length + " 个不同文件名，其中 " + s.matched + " 个摘要一致。");
    const links = urls(report);
    const counts = new Map();
    // The same index represents the same filename on both rulers. Aggregate large sets by status.
    // Build the runs once, including location as well as verdict. Two missing
    // files can have the same color yet occupy opposite sides of the chart.
    const group = r => rowState(r) + "-" + r.kind;
    const ordered = [...report.rows].sort((a,b) =>
      Number(changed(a)) - Number(changed(b)) || group(a).localeCompare(group(b),"en"));
    const grouped = ordered.length > 60;
    const runs = new Map();
    for (const r of ordered) {
      const id = grouped ? group(r) : r.filename;
      if (!runs.has(id)) runs.set(id,{row:r, size:0});
      runs.get(id).size++;
    }
    for (const r of ordered) counts.set(rowState(r),(counts.get(rowState(r)) || 0) + 1);
    for (const site of ["github","pypi"]) {
      $(site+"Total").textContent = report[site+"_files"];
      $(site+"Page").href = links[site];
      $(site+"Page").title = site === "github" ? report.repository + " @ " + report.tag : report.project + " " + report.version;
      const rail = $(site+"Rail");
      rail.replaceChildren();
      rail.classList.toggle("grouped",grouped);
      for (const {row:r, size} of runs.values()) {
        const missing = r.kind === (site === "github" ? "pypi_only" : "github_only");
        const color = kind(rowState(r))[1] + (missing ? " absent" : "");
        const bar = el("i", undefined, color);
        bar.style.flexGrow = size;
        rail.append(bar);
      }
    }
    $("key").replaceChildren();
    for (const [k, n] of counts) {
      const entry = el("span",undefined,kind(k)[1]);
      entry.append(el("i"),n+" "+kind(k)[0]);
      $("key").append(entry);
    }
    $("ignored").hidden = !report.ignored.length;
    $("ignored").querySelector("summary").textContent = t("Other GitHub assets excluded","未纳入核对的 GitHub 附件") + " (" + report.ignored.length + ")";
    $("ignored").querySelector("ul").replaceChildren(...report.ignored.map(name => el("li",name)));
  }
  function evidence() {
    const r = selection;
    if (live) {
      $("history").href = "trials.html?lang=" + t("en","zh") + "#pypi?" + new URLSearchParams({name:report.project});
      $("replay").href = "index.html?lang=" + t("en","zh") + "&check=1#pypi?" +
        new URLSearchParams({name:report.project, version:report.version});
    }
    $("evidence").replaceChildren();
    if (!r) {
      $("evidence").append(el("p",t("Select a file to inspect both listings.","选择文件，查看两站的记录。")));
      $("issue").disabled = true;
      return;
    }
    $("issue").disabled = false;
    const tags = el("div",undefined,"row-flags");
    tags.append(flag(r.kind));
    if (r.allowed) tags.append(flag("allowed"));
    if (r.yanked) tags.append(flag("yanked"));
    const name = el("code",r.filename,"chosen-name");
    const hashes = el("dl");
    for (const site of ["github","pypi"]) {
      const label = el("dt",(site === "github" ? "GitHub" : "PyPI") + " SHA-256");
      const hash = r[site+"_sha256"];
      const missing = r.kind === (site === "github" ? "pypi_only" : "github_only");
      if (hash) {
        const copyHash = el("button",undefined,"icon quiet");
        copyHash.append(icon("copy"));
        copyHash.title = t("Copy ","复制 ") + label.textContent;
        copyHash.setAttribute("aria-label", copyHash.title);
        copyHash.onclick = () => copy(hash);
        label.append(copyHash);
      }
      const value = el("dd",hash || (missing ? t("File not listed","未列出这个文件") : t("No digest published","未提供摘要")),
        hash ? "hash" : "no-hash");
      hashes.append(label,value);
    }
    const hint = {
      matched:t("Both sites list the same SHA-256 for this file.","两站为这个文件列出了相同的 SHA-256。"),
      github_only:t("Check the PyPI upload list and any platform exclusions.","请核实上传到 PyPI 的清单及平台排除规则。"),
      pypi_only:t("Check which files the GitHub release was meant to include.","请核实 GitHub Release 计划包含哪些文件。"),
      mismatch:t("Compare each listed digest with your build receipt before reusing either file.","请将两份摘要与构建时保存的记录逐一比对，再决定使用哪个文件。"),
      unverified:t("The filename matches. GitHub did not return a SHA-256, so the contents remain unverified.","同名文件存在，但 GitHub 没有返回 SHA-256，无法核实文件是否一致。"),
      yanked:t("PyPI marks this file as yanked. Check the release notes before relying on it.","PyPI 已标记撤回。使用前请先查看发布说明。"),
      allowed:t("This exact GitHub-only filename was explicitly allowed for this run.","本次检查已明确允许该文件只在 GitHub 发布。")
    }[rowState(r)];
    $("evidence").append(tags,name,hashes,el("p",hint,"explain"));
    const links = client?.trace(r,report);
    if (links) {
      const trace = el("div",undefined,"trace");
      const note = el("span", t("Target suggested by filename","根据文件名建议的环境"));
      trace.append(note,el("code",links.target));
      for (const [key, label, shape] of [
        ["history",t("Compare releases","对比版本"),"grid"],
        ["replay",t("Replay uploads","上传回放"),"timeline"]
      ]) {
        const a = el("a");
        a.href = links[key];
        a.append(icon(shape), label);
        trace.append(a);
        $(key).href = links[key];
      }
      $("evidence").append(trace);
    }
  }
  const mobile = window.matchMedia("(max-width:939px)");
  function positionDetails() {
    const active = $("fileList").querySelector('[aria-pressed="true"]');
    if (mobile.matches && active) {
      active.after($("detail"));
      $("detail").hidden = false;
    } else {
      document.querySelector(".workspace").append($("detail"));
      $("detail").hidden = mobile.matches;
    }
  }
  mobile.addEventListener("change",positionDetails);
  function choose(row, button) {
    const collapse = mobile.matches && selection === row;
    selection = collapse ? null : row;
    const prev = $("fileList").querySelector('[aria-pressed="true"]');
    if (prev) prev.setAttribute("aria-pressed","false");
    button.setAttribute("aria-pressed",String(!collapse));
    evidence();
    positionDetails();
    if (mobile.matches) button.scrollIntoView({block:"nearest"});
  }
  function fileLine(row) {
    const b = el("button", undefined,"file-row");
    b.setAttribute("aria-pressed", String(selection === row));
    b.title = row.filename;
    const type = row.filename.endsWith(".whl") ? "cube" : "fileIcon";
    const name = el("span",undefined,"file-name");
    const plain = row.filename.split("-");
    // Keep the varying tags visible while retaining the exact, selectable filename.
    if (type === "cube" && plain.length >= 5) {
      const prefix = plain.splice(0,2).join("-") + "-";
      name.append(el("span",prefix),plain.join("-"));
    } else name.textContent = row.filename;
    b.append(icon(type),name,flag(rowState(row)),icon("right"));
    b.onclick = () => choose(row,b);
    return b;
  }
  function table() {
    const terms = $("fileSearch").value.trim().toLowerCase().split(/\s+/);
    const matches = report.rows.filter(r => (filter === "all" || changed(r)) &&
      terms.every(word => r.filename.toLowerCase().includes(word)));
    const visible = matches.slice(0,shown);
    const compact = visible.length < 6;
    if (compact) document.querySelector(".file-primary").append($("followup"));
    else document.querySelector(".workspace").after($("followup"));
    if (!visible.includes(selection)) selection = visible[0];
    $("filters").replaceChildren();
    for (const [value, label, n] of [
      ["diff",t("Differences","差异"),report.rows.filter(changed).length],
      ["all",t("All","全部"),report.rows.length]
    ]) {
      const b = el("button", label);
      b.append(el("span",n));
      b.setAttribute("aria-pressed",String(filter === value));
      b.onclick = () => {
        filter = value;
        shown = 40;
        table();
        $("filters").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      };
      $("filters").append(b);
    }
    document.querySelector(".workspace").append($("detail"));
    $("fileList").replaceChildren(...visible.map(fileLine));
    $("count").textContent = t("Showing " + visible.length + " of " + matches.length,
      "显示 " + visible.length + " / " + matches.length + " 个文件");
    $("more").hidden = matches.length <= shown;
    $("more").textContent = t("Show more","显示更多");
    $("empty").hidden = !!matches.length;
    $("empty").querySelector("p").textContent = $("fileSearch").value.trim() ?
      t("No filename matches. Try a platform or Python tag.","找不到文件，试试平台名或 Python 标签。") :
      t("No file differences.","没有文件差异。");
    evidence();
    positionDetails();
  }
  function snippet() {
    const r = report, spec = "pypi:" + r.project + "==" + r.version;
    const allowed = r.rows.filter(x=>x.allowed).map(x=>x.filename);
    const arg = text => /^[\w.+@/=-]+$/.test(text) ? text : "'" + text + "'";
    const cli = ["wheelwindow reconcile",arg(spec),"--github",r.repository,"--tag",arg(r.tag),
      ...allowed.map(x => "--allow-github-only " + arg(x)),"--html files.html"].join(" ");
    const ci = [
      "- uses: a842869143-source/wheelwindow@v" + version,
      "  with:",
      "    mode: warn",
      "    source: '" + spec + "'",
      "    github-repository: '" + r.repository + "'",
      "    github-tag: '" + r.tag + "'",
      ...(allowed.length ? ["    allow-github-only: |", ...allowed.map(x=>"      "+x)] : [])
    ];
    $("command").textContent = format === "cli" ? cli : ci.join("\n");
    $("instructions").textContent = format === "cli" ?
      t("Read the public listings again and write a standalone HTML report. The listings may have changed since this check.",
        "重新读取公开清单，生成独立的 HTML 报告。两站的记录可能已更新。") :
      t("Add this step after setting up Python and publishing both releases. Warn mode reports differences without blocking a release. Invalid inputs still fail.",
        "在准备好 Python、完成两站发布后加入此步骤。提醒模式遇到差异时不会中断发布，输入错误仍会失败。");
    $("formats").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.format === format)));
    $("guide").href = home + "/blob/main/docs/" + (format === "cli" ? "channels" : "action") + ".md";
  }
  function shareURL() {
    const url = new URL("files.html",location.protocol.startsWith("http") ? location.href :
      "https://a842869143-source.github.io/wheelwindow/");
    url.search = "?lang=" + t("en","zh");
    if (key) url.hash = key;
    else url.hash = "check?" + new URLSearchParams({
      name:report.project,version:report.version,repo:report.repository,tag:report.tag
    });
    return url.href;
  }
  function nav() {
    if (live) {
      $("fileAudit").href = shareURL();
      $("share").hidden = $("again").hidden = $("newCheck").hidden = false;
      $("share").querySelector("span").textContent = key ? t("Copy link","复制链接") : t("Copy setup link","复制查询链接");
      $("saveGithub").hidden = $("savePypi").hidden = !!key;
      $("pairs").replaceChildren();
      $("examples").replaceChildren();
      const options = recent ? [["",recent],...entries] : entries;
      for (const [id,{result}] of options) {
        const label = result.project + " " + result.version + (!id ? t(" (live)","（实时）") : "");
        const button = el("button");
        button.setAttribute("aria-pressed",String(id === key));
        const title = el("span",result.project);
        title.append(el("small",result.version));
        button.append(title,el("span",id ? outcome(result) : t("Latest lookup","上次查询"),"outcome"));
        button.onclick = () => show(id,id ? cases[id] : recent);
        $("pairs").append(button);
        const option = el("option",label);
        option.value = id;
        $("examples").append(option);
      }
      $("examples").value = key;
      $("examples").hidden = false;
      $("caseCount").textContent = options.length;
      $("examples").setAttribute("aria-label",t("Select a check","切换核对记录"));
      client.translate();
    }
  }
  function render() {
    document.documentElement.lang = t("en","zh-CN");
    const label = report.project + " " + report.version;
    document.title = label + " · " + t("File check","文件核对") + " · WheelWindow";
    document.querySelectorAll("[data-t]").forEach(n => n.textContent = t(...n.dataset.t.split("|")));
    $("title").replaceChildren(report.project," ",el("span",report.version));
    $("observation").textContent = !live ? t("Offline report","离线报告") + (time() ? " · " + time().slice(0,10) : "") :
      (key ? t("Saved example","已保存样例") : t("Checked","已核对")) + " · " + time().slice(0,key ? 10 : undefined);
    $("sourceRef").querySelector("span").textContent = report.repository + "  /  " + report.tag;
    $("edition").textContent = "WheelWindow " + version;
    $("fileSearch").placeholder = t("Filter filenames","筛选文件名");
    $("fileSearch").setAttribute("aria-label",$("fileSearch").placeholder);
    $("fileSearch").setAttribute("aria-keyshortcuts","/");
    $("text").setAttribute("aria-label",t("Text to copy","待复制的内容"));
    $("filters").setAttribute("aria-label",t("File filter","筛选文件"));
    $("formats").setAttribute("aria-label",t("Command format","命令格式"));
    ui.update();
    nav();
    overview();
    table();
    snippet();
  }
  function show(id, data, push=true) {
    key = id;
    item = data;
    if (!key) recent = data;
    report = item.result;
    filter = report.rows.some(changed) ? "diff" : "all";
    shown = 40;
    selection = null;
    $("fileSearch").value = "";
    render();
    if (live && push && location.protocol.startsWith("http")) history.replaceState(null,"",shareURL());
    if (push) window.scrollTo(0,0);
  }
  $("lang").onclick = () => {
    zh = !zh;
    render();
  };
  $("examples").onchange = e => show(e.target.value, cases[e.target.value] || recent);
  $("fileSearch").oninput = () => { shown = 40; table(); };
  $("reset").onclick = () => {
    $("fileSearch").value = "";
    filter = "all";
    shown = 40;
    table();
    $("fileSearch").focus();
  };
  $("more").onclick = () => {
    const firstNew = shown;
    shown += 40;
    table();
    $("fileList").querySelectorAll("button.file-row")[firstNew]?.focus();
  };
  $("formats").querySelectorAll("button").forEach(b => b.onclick = () => { format = b.dataset.format; snippet(); });
  $("copySnippet").onclick = () => copy($("command").textContent);
  $("share").onclick = () => copy(shareURL());
  $("markdown").onclick = () => copy(markdown());
  $("issue").onclick = () => copy(markdown(true));
  $("json").onclick = () => save(report,"files");
  $("saveGithub").onclick = () => save(item.github,"github");
  $("savePypi").onclick = () => save(item.pypi,"pypi");
  $("closeFallback").onclick = () => $("fallback").close();
  document.addEventListener("click",e => {
    if (!$("exports").contains(e.target)) $("exports").open = false;
  });
  document.addEventListener("keydown",e => {
    if (document.querySelector("dialog[open]") || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "Escape" && $("exports").open) {
      $("exports").open = false;
      $("exports").querySelector("summary").focus();
    }
    if (e.key === "/" && !e.target.matches("input,textarea,select")) {
      e.preventDefault();
      $("fileSearch").focus();
    }
    if (e.target.matches(".file-row") && ["ArrowDown","ArrowUp","Home","End"].includes(e.key)) {
      const rows = [...$("fileList").querySelectorAll("button.file-row")];
      const index = rows.indexOf(e.target);
      const next = {ArrowDown:index+1,ArrowUp:index-1,Home:0,End:rows.length-1}[e.key];
      e.preventDefault();
      rows[next]?.focus();
    }
  });
  /*HOSTED_QUERY*/
  if (!live) {
    document.body.classList.add("no-rail","local-files");
    document.querySelector("nav").hidden = true;
    $("library").hidden = true;
  }
  function init() {
    const hash = location.hash.slice(1);
    const id = Object.hasOwn(cases,hash) ? hash : entries[0][0];
    show(id,cases[id],false);
    if (live) client.prefill(hash);
  }
  init();
  document.querySelector('.file-foot a').onclick = e => {
    e.preventDefault();
    $("steps").scrollIntoView({block:"nearest"});
    $("formats").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  };
  if (live) window.addEventListener("hashchange",() => {
    if (location.hash !== "#steps") init();
  });
})();
