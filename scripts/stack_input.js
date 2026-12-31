// Input handlers exist only in the site build. Saved reports have neither a
// network client nor the full input snapshots.
(()=>{
  const catalog = /*CATALOG*/;
  const adapter = stackIndex(catalog, readMetadata);
  const pyOptions = Object.keys(catalog.pythons);
  const dialog = $("stackInput"), form = $("stackForm"), error = $("stackError");
  const pins = $("pinInput"), targets = $("targetText"), quick = $("quickPython");
  const tabs = ["pins","bundle","reuse"];
  let mode = "pins", active, timer, reading;
  const readText = async (file,max) => {
    if (!file || file.size > max) throw Error(max===65536?"pinsSize":"bundleSize");
    return new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
  };
  function explain(e) {
    const notes = {
      pinsSize:t("Use a UTF-8 pins file no larger than 64 KiB.","请使用不超过 64 KiB 的 UTF-8 依赖清单。"),
      pinsCount:t("Choose up to 24 packages.","请最多选择 24 个包。"),
      emptyPins:t("Enter at least one public name==version.","请至少填写一行公开的 包名==版本。"),
      pin:t("Use one public name==version per line. Remove options, ranges and URLs.","请每行填写一个公开的 包名==版本，移除参数、版本范围和链接。"),
      conflict:t("The same project has conflicting versions.","同一项目存在版本冲突。"),
      target:t("Choose a supported Python version and platform from the lists.","请在列表中选择支持的 Python 版本和平台。"),
      binding:t("This target file is bound to another project.","目标文件指定的项目与当前清单不符。"),
      targets:t("Enter 1–48 distinct targets, one per line.","请每行填写一个目标，合计 1 至 48 个，不可重复。"),
      bundleSize:t("Select a bundle or snapshot up to 24 MiB.","请选择不超过 24 MiB 的快照包或快照文件。"),
      bundle:t("Choose a WheelWindow bundle or one saved PyPI snapshot. A result report cannot be rechecked.","请选择 WheelWindow 快照包或单个 PyPI 快照。结果报告无法用于重算。"),
      network:t("Could not reach PyPI. Try a saved bundle or retry later.","无法访问 PyPI。请改用快照包或稍后重试。"),
      unknown:t("PyPI did not find this release. Check the exact version.","PyPI 未找到这个版本，请核对版本号。"),
      spec:t("This Requires-Python rule needs the CLI. No partial result was kept.","此 Requires-Python 条件需要命令行处理，未保留部分结果。"),
      files:t("Select fewer pins. The snapshots exceed 4,096 files.","快照文件总数超过 4,096，请减少包数。"),
      timeout:t("The request timed out. Try fewer packages or a saved bundle.","请求超时，请减少包数或使用本地快照。"),
    };
    const prefix = e.line ? t("Line "+e.line+" · ","第 "+e.line+" 行 · ") : e.project ? e.project+" · " : "";
    error.textContent = prefix + (Object.hasOwn(notes,e.message)?notes[e.message]:
      t("Cannot read this input. Review the metadata or use the CLI for unsupported formats.","无法读取输入。请检查元数据，或使用命令行处理其他格式。"));
    error.hidden = false;
    error.scrollIntoView({block:"nearest"});
  }
  function show(which) {
    mode = which;
    error.hidden = true;
    for (const key of tabs) $(key+"Mode").setAttribute("aria-pressed",String(key===mode));
    $("pinsBlock").hidden = $("privacy").hidden = mode !== "pins";
    $("bundleBlock").hidden = mode !== "bundle";
    $("reuseNote").hidden = mode !== "reuse";
    $("runStack").textContent = mode === "pins" ? t("Check on PyPI","查询 PyPI") : t("Check locally","本地检查");
  }
  function block(busy) {
    for (const control of form.elements) {
      if (control.id !== "cancelStack") control.disabled = busy;
    }
    form.setAttribute("aria-busy",String(busy));
    if (!busy) $("progress").textContent = "";
  }
  function cancel() {
    clearTimeout(timer);
    active?.abort();
    active = undefined;
    reading = undefined;
    block(false);
  }
  function open(which) {
    targets.value = app.targets();
    $("targetPython").value = quick.value || "3.13";
    $("targetOs").value = "win_arm64";
    if (state.source === "pypi") pins.value = app.pins();
    show(which);
    dialog.showModal();
    dialog.scrollTop = 0;
    if (which === "pins") pins.focus({preventScroll:true});
  }
  function options(node, keys, prefix="") {
    node.replaceChildren(...keys.map(k=>new Option(prefix+k,k)));
  }
  options($("targetPython"),pyOptions,"CP ");
  options($("targetOs"),Object.keys(catalog.platforms));
  for (const key of tabs) $(key+"Mode").onclick = ()=>show(key);
  $("newStudy").onclick = ()=>open("pins");
  $("editTargets").onclick = ()=>open("reuse");
  $("cancelStack").onclick = ()=>dialog.close();
  dialog.addEventListener("close",cancel);
  $("preset").onclick = () => {
    targets.value = data.report.targets.map(c=>$("targetPython").value+"@"+c.target.split("@")[1]).join("\n")+"\n";
    error.hidden = true;
  };
  $("addTarget").onclick = () => {
    const value = $("targetPython").value+"@"+$("targetOs").value;
    const lines = targets.value.split("\n").map(s=>s.split("#")[0].trim());
    if (lines.includes(value)) { explain(Error("targets")); return; }
    targets.value = [targets.value.trim(),value].filter(Boolean).join("\n")+"\n";
    targets.scrollTop = targets.scrollHeight;
    error.hidden = true;
  };
  $("useSample").onclick = () => {
    pins.value = data.report.packages.map(row=>row.project+"=="+row.version).join("\n");
    error.hidden = true;
    pins.focus();
  };
  $("openTxt").onclick = ()=>$("pinsFile").click();
  $("pinsFile").onchange = async e=>{
    const file = e.target.files[0];
    if (!file) return;
    const id = reading = {};
    e.target.value = "";
    block(true);
    try {
      const text = await readText(file,65536);
      if (id === reading) { pins.value=text; error.hidden=true; }
    } catch (e) { if (id === reading) explain(e); }
    finally { if (id === reading) { reading = undefined; block(false); } }
  };
  $("bundleFile").onchange = () => {
    $("bundleName").textContent = $("bundleFile").files[0]?.name || "JSON";
    error.hidden = true;
  };
  const recalculate = (labels,bundle=state.bundle,source=state.source) => {
    const report = adapter.evaluate(bundle,labels);
    setCase(report,source,{bundle});
  };
  form.onsubmit = async event=>{
    event.preventDefault();
    if (active || reading) return;
    const controller = active = new AbortController();
    error.hidden = true;
    block(true);
    try {
      if (mode==="pins") {
        timer = setTimeout(()=>controller.abort(),90000);
        const {report,bundle} = await adapter.lookup(pins.value,targets.value,controller.signal,(pin,i,n)=>{
          $("progress").textContent = (i+1)+"/"+n+" · "+pin.project;
        });
        if (controller!==active) return;
        setCase(report,"pypi",{bundle});
      } else {
        let bundle = state.bundle;
        if (mode==="bundle") {
          const text = await readText($("bundleFile").files[0],24*1024*1024);
          if (controller!==active) return;
          try { bundle = adapter.prepare(JSON.parse(text)); }
          catch { throw Error("bundle"); }
        }
        const labels = adapter.targets(targets.value,bundle.releases);
        recalculate(labels,bundle,mode==="bundle" ? "bundle" : state.source);
      }
      dialog.close();
      window.scrollTo(0,0);
    } catch(e) {
      if (controller === active) {
        const failure = controller.signal.aborted ? Error("timeout") : e instanceof TypeError && mode==="pins" ? Error("network") : e;
        explain(failure);
      }
    } finally {
      if (controller === active) cancel();
    }
  };
  quick.onchange = ()=>{
    if (!quick.value) { open("reuse"); return; }
    const labels = [...new Set(state.report.targets.map(c=>quick.value+"@"+c.target.split("@")[1]))];
    recalculate(labels);
  };
  ctx.sync = () => {
    $("switchTargets").hidden = false;
    $("resetCase").hidden = state.report === data.report;
    const versions = [...new Set(state.report.targets.map(c=>c.target.split("@")[0]))];
    options(quick,pyOptions,"Python ");
    if (versions.length > 1) quick.prepend(new Option(t("Mixed Python","多个版本"),""));
    quick.value = versions.length === 1 ? versions[0] : "";
  };
})();
