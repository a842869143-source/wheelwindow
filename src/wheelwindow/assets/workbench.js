// Reports always render from structured data. Only the Pages build has input adapters.
function workbench(start) {
  "use strict";
  const $ = id => document.getElementById(id);
  const data = JSON.parse($("payload").textContent);
  const {tool, hosted, version} = data;
  const state = {report:data.report, source:hosted ? "sample" : "report", bundle:data.bundle};
  const base = "https://github.com/a842869143-source/wheelwindow";
  let zh = (new URLSearchParams(location.search).get("lang") || data.locale || navigator.language).startsWith("zh");
  const t = (en, cn) => zh ? cn : en;
  const locale = () => t("en","zh");
  const el = (tag, text, css) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (css) node.className = css;
    return node;
  };
  const icon = key => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg"), use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#" + key);
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
  };
  const ui = toolsForPage(t, icon);
  const label = (node, value) => {
    node.title = value;
    node.setAttribute("aria-label",value);
    return node;
  };
  const btn = (title, glyph, action, css="") => {
    const node = el("button", null, css);
    node.type = "button";
    if (glyph) node.append(icon(glyph));
    if (title) node.append(title);
    node.onclick = action;
    return node;
  };
  const num = bytes => bytes.toLocaleString("en-US");
  function size(bytes, sign=false) {
    if (bytes == null) return "—";
    const n = Math.abs(bytes);
    const power = n < 1024 ? 0 : Math.min(4, Math.floor(Math.log2(n) / 10));
    const value = n / 1024 ** power;
    const norm = Number(value.toFixed(!power ? 0 : value < 10 ? 2 : 1));
    return (bytes < 0 ? "−" : sign && bytes > 0 ? "+" : "") + norm + " " + ["B","KiB","MiB","GiB","TiB"][power];
  }
  function digest(value, title="SHA-256") {
    const group = el("div",null,"digest");
    const caption = el("div",title);
    if (value) caption.append(label(btn(null,"copy",()=>copy(value),"icon quiet"),t("Copy ","复制 ")+title));
    group.append(caption, el("code",value || "—"));
    return group;
  }
  let timer;
  function notify(message) {
    clearTimeout(timer);
    const toast = $("toast");
    const owner = document.querySelector("dialog[open]") || document.body;
    owner.append(toast);
    toast.textContent = message;
    toast.hidden = false;
    timer = setTimeout(()=>toast.hidden = true,2000);
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify(t("Copied","已复制"));
    } catch {
      $("copyText").value = value;
      $("manualCopy").showModal();
      $("copyText").select();
    }
  }
  function save(name, value, type="text/plain") {
    const link = el("a");
    const url = URL.createObjectURL(new Blob([value], {type:type+";charset=utf-8"}));
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function format(obj) {
    return JSON.stringify(obj,null,2)+"\n";
  }
  function spreadsheet(rows) {
    // Some spreadsheet apps treat an initial formula character as executable input.
    return "\ufeff" + rows.map(row=>row.map(value=>{
      let text = String(value ?? "");
      if (typeof value === "string" && (/^\s*[=+@-]/.test(text) || /^[\r\n\t]/.test(text))) text = "'" + text;
      return '"' + text.replaceAll('"','""') + '"';
    }).join(",")).join("\r\n") + "\r\n";
  }
  function exportHtml() {
    const [before,after] = data.standalone;
    const payload = JSON.stringify({version,tool,hosted:false,locale:locale(),report:state.report})
      .replaceAll("<","\\u003c").replaceAll(">","\\u003e").replaceAll("&","\\u0026");
    return before + payload + after;
  }
  function downloads() {
    const list = $("downloads");
    list.replaceChildren();
    const prefix = "wheelwindow-"+tool;
    const outputs = [
      [t("Offline report","离线报告"),"HTML",()=>exportHtml(),"text/html"],
      [t("Full report","完整报告"),"JSON",()=>format(state.report),"application/json"],
      [t("Spreadsheet","电子表格"),"CSV",()=>spreadsheet(app.table()),"text/csv"],
      ...(app.extras?.() || []),
    ];
    if (!hosted) outputs.shift();
    for (const [name,ext,value,mime,filename] of outputs) {
      const item = btn(name,"download",()=>{
        save(filename || prefix+"."+ext.toLowerCase(),value(),mime);
        $("exports").close();
      });
      item.append(el("span",ext));
      list.append(item);
    }
    list.append(btn(t("Copy GitHub summary","复制 GitHub 摘要"),"copy",()=>copy(app.summary())));
    $("exportNote").textContent = app.exportNote();
    $("exports").showModal();
  }
  function commands() {
    const box = $("commands");
    box.replaceChildren();
    for (const [note, source, action] of app.commands()) {
      box.append(el("p",note));
      if (source) {
        const block = el("div",null,"command-block");
        block.append(el("code",source),label(btn(null,"copy",()=>copy(source),"quiet icon"),t("Copy command","复制命令")));
        box.append(block);
      }
      if (action) box.append(action);
    }
    const guide = el("a", t("Install WheelWindow","安装 WheelWindow"));
    guide.href = base+(zh ? "/blob/main/README.zh-CN.md" : "")+"#quickstart";
    guide.target = "_blank";
    guide.rel = "noreferrer";
    guide.append(icon("external"));
    box.append(guide);
    $("runHere").showModal();
  }
  function setCase(report,source,extra={}) {
    Object.assign(state, {report, source, bundle:undefined}, extra);
    render(true);
  }
  function render(reset) {
    document.documentElement.lang = t("en","zh-CN");
    document.querySelectorAll("[data-t]").forEach(node=>node.textContent = t(...node.dataset.t.split("|")));
    document.querySelectorAll("[data-alt]").forEach(node=>label(node,t(...node.dataset.alt.split("|"))));
    document.querySelectorAll("[data-dismiss]").forEach(node=>label(node,t("Close","关闭")));
    $("buildInfo").textContent = "WheelWindow " + version;
    $("method").href = base+"/blob/main/docs/"+tool+".md";
    $("resetCase").hidden = !hosted || state.source === "sample";
    $("sourceLabel").textContent = {
      sample:t("Example","示例"),
      report:t("Offline report","离线报告"),
      pypi:t("PyPI check","PyPI 查询"),
      bundle:t("Saved bundle","本地快照"),
      wheel:t("Local files","本地文件"),
    }[state.source];
    for (const a of document.querySelectorAll("nav a")) {
      a.href = a.getAttribute("href").split("?")[0]+"?lang="+locale();
    }
    ui.update();
    app.render(reset);
    const params = app.linkParams?.();
    const link = $("sampleLink");
    link.hidden = !hosted || state.source !== "sample" || params == null;
    link.onclick = null;
    if (!link.hidden) {
      // Only encode the example's allowlisted display options, never local
      // paths, budget values, custom targets, pins or imported annotations.
      const query = new URLSearchParams({lang:locale(),...params});
      const href = "https://a842869143-source.github.io/wheelwindow/"+tool+".html?"+query;
      link.onclick = () => copy(href);
    }
    document.title = $("workTitle").textContent + " · WheelWindow";
  }
  document.querySelector("nav").hidden = !hosted;
  document.body.classList.toggle("offline", !hosted);
  $("newStudy").hidden = !hosted;
  $("command").onclick = commands;
  $("exportBtn").onclick = downloads;
  $("lang").onclick = () => {
    zh = !zh;
    render(false);
  };
  $("resetCase").onclick = () => setCase(data.report,"sample",{bundle:data.bundle});
  for (const e of document.querySelectorAll("[data-dismiss]")) e.onclick = ()=>e.closest("dialog").close();
  document.addEventListener("keydown", e=>{
    if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector("dialog[open]") || e.target.closest("input,select,textarea")) return;
    if (e.key === "/" && $("filter")) { e.preventDefault(); $("filter").focus(); }
  });
  const ctx = { $, data, state, t, locale, el, icon, label, btn, num, size, digest, notify, copy, save, format, setCase, render, ui };
  const app = start(ctx);
  /*INPUTS*/
  render(true);
  if (hosted) {
    const params = new URLSearchParams(location.search);
    app.startup?.(params);
    if (params.get("check")==="1") $("newStudy").click();
  }
}
