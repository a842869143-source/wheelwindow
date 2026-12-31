// The selection is a package/target pair, independent of sorting and filters.
workbench(ctx => {
  "use strict";
  const { $, data, state, t, locale, el, icon, label, btn, size, digest, copy, save, format, ui } = ctx;
  let onlyGaps = false, selected = null;
  const isGap = cell => cell.status !== "ready";
  const pins = () => state.report.packages.map(pkg=>pkg.project+"=="+pkg.version).join("\n")+"\n";
  const explicit = () => state.report.targets.filter(col=>!col.target.startsWith("host-"));
  const hostCount = () => state.report.targets.length-explicit().length;
  const targets = () => explicit().map(col=>col.target).join("\n")+"\n";
  function title(status) {
    return {
      ready:t("Wheel available","有匹配的 wheel"),
      platform:t("Platform mismatch","平台不匹配"),
      abi:t("Python or ABI mismatch","Python 或 ABI 不匹配"),
      "requires-python":t("Python version excluded","不满足 Python 版本要求"),
      yanked:t("Matching wheel yanked","匹配文件已撤回"),
      "no-wheel":t("No wheel published","没有发布 wheel"),
    }[status];
  }
  function reason(cell) {
    if (cell.higher_target) return t("The wheel needs a higher platform floor. Check ","此 wheel 需要更高的平台版本，可检查 ")+cell.higher_target+t(".","。");
    return {
      ready:t("Python, ABI and platform tags match this target.","Python、ABI 和平台标签均匹配这个目标。"),
      platform:t("A wheel matches Python and ABI, but its platform tag excludes this target.","有 wheel 符合 Python 和 ABI 要求，但其平台标签不覆盖此目标。"),
      abi:t("No wheel has a compatible interpreter and ABI pair.","没有 wheel 同时匹配这个解释器和 ABI。"),
      "requires-python":t("The tag matches, but Requires-Python excludes this interpreter.","标签匹配，但 Requires-Python 排除了当前解释器。"),
      yanked:t("PyPI marks the matching file as yanked. Check the release notes.","PyPI 将匹配文件标记为撤回，请核对发布说明。"),
      "no-wheel":t("No wheel appears in this snapshot.","这份快照中没有 wheel 文件。"),
    }[cell.status];
  }
  function describe(target) {
    const [py,os] = target.split("@");
    if (py.startsWith("host-")) return [t("Host","主机"),t("Host","主机"),py.slice(5),""];
    if (!os) return [target,target,"",""];
    let name = os, arch = "", short = "";
    for (const suffix of ["arm64","aarch64","x86_64","amd64","armv7l","ppc64le","s390x","i686"]) {
      if (!os.endsWith("_"+suffix)) continue;
      arch = ({arm64:"ARM64",aarch64:"ARM64",x86_64:"x64",amd64:"x64",i686:"x86"})[suffix] || suffix;
      break;
    }
    if (os.startsWith("manylinux")) name = "Linux";
    if (os.startsWith("musllinux")) name = "musl";
    if (os.startsWith("macosx")) name = "macOS";
    if (os.startsWith("win")) { name = "Windows"; short = "Win"; arch ||= "x86"; }
    const version = os.match(/_(\d+)_(\d+)_/);
    const floor = version ? version[1]+"."+version[2] : "";
    return [name+" "+arch,(short || name)+" "+arch,py,floor];
  }
  function drawHeaders() {
    const {packages,targets:cols} = state.report;
    $("platforms").replaceChildren(el("th",t("Package","依赖包")));
    $("totals").replaceChildren(el("th",t("Download","下载量")));
    const names = cols.map(c=>describe(c.target));
    const steps = names.map(([name,,py])=>name+" "+py);
    $("pins").style.minWidth = "calc(var(--pin) + "+cols.length+" * var(--col))";
    cols.forEach((col,i)=>{
      const [name,short,py,floor] = names[i];
      const th = el("th",null,col.blocked.length?"problem":"");
      th.scope = "col";
      th.title = col.target;
      th.setAttribute("aria-label",col.target+" · "+col.ready+"/"+packages.length);
      th.append(el("strong",name,"wide"),el("strong",short,"narrow"));
      if (py) {
        const showFloor = steps.indexOf(steps[i]) !== steps.lastIndexOf(steps[i]);
        const extra = floor && showFloor ? " · "+floor : "";
        th.append(el("span","Python "+py+extra,"wide"), el("span",py+extra,"narrow"));
      }
      th.append(el("small",col.ready+" / "+packages.length));
      $("platforms").append(th);
      const total = el("td",size(col.size));
      total.title = col.size != null ? ctx.num(col.size)+" B" : col.blocked.length ? col.blocked.join(", ") : t("Size unknown","大小未知");
      $("totals").append(total);
    });
    $("platforms").firstChild.scope = "col";
    $("totals").firstChild.scope = "row";
  }
  function active() {
    if (!selected) return null;
    const [p,i] = selected, pkg = state.report.packages[p], cell = pkg.cells[i];
    return {pkg,cell,target:state.report.targets[i].target};
  }
  function line({pkg,cell,target}) {
    return pkg.project+"=="+pkg.version+" · "+target+" · "+title(cell.status);
  }
  function evidence() {
    const body = $("pinEvidence"), links = $("pinLinks"), selection = active();
    body.replaceChildren();
    links.replaceChildren();
    links.hidden = true;
    $("copyCell").disabled = !selection;
    if (!selection) {
      body.append(el("p",t("Select a package and a target in the matrix.","请选择一个依赖包和目标环境。")));
      return;
    }
    const {pkg,cell,target} = selection;
    const gap = isGap(cell);
    const heading = el("h3",pkg.project);
    heading.append(el("span"," "+pkg.version));
    const status = el("div",null,"reason "+(gap?"problem":"ready"));
    status.append(icon(gap?"gap":"check"),title(cell.status));
    body.append(heading,el("code",target),status,el("p",reason(cell)));
    if (gap) {
      body.append(el("p",pkg.sdist ?
        t("A source archive is listed. A build may be needed.","有源码包，可能需要从源码构建。") :
        t("No active source archive is listed either.","也没有找到未撤回的源码包。")));
    }
    if (cell.filename) {
      const details = el("dl");
      const add = (key,value) => {
        const dd = el("dd");
        dd.append(el("code",value));
        details.append(el("dt",key),dd);
      };
      add(gap ? t("Excluded file","排除的文件") : t("Matched file","匹配的文件"),cell.filename);
      if (cell.tag) add(t("Matching tag","匹配标签"),cell.tag);
      if (cell.requires_python) add("Requires-Python",cell.requires_python);
      if (cell.uploaded) add(t("Uploaded (UTC)","上传时间 (UTC)"),cell.uploaded.slice(0,19).replace("T"," "));
      body.append(details,digest(cell.sha256));
    }
    // Only hard-coded public examples and explicit PyPI checks can prefill a remote page.
    if (data.hosted && ["sample","pypi"].includes(state.source)) {
      const [py,os] = target.split("@");
      const common = "?lang="+locale();
      const history = "trials.html"+common+"&finder=1#pypi?"+new URLSearchParams({name:pkg.project,targets:target});
      const replay = "index.html"+common+"&check=1#pypi?"+new URLSearchParams({name:pkg.project,version:pkg.version,py,os});
      for (const [id,href,text,glyph] of [
        ["history",history,t("Find versions","找可用版本"),"grid"],
        ["replay",replay,t("Replay uploads","回放上传"),"timeline"],
      ]) {
        const link = el("a");
        link.href = $(id).href = href;
        link.append(icon(glyph),text);
        links.append(link);
      }
      links.hidden = false;
      ui.linkFiles(pkg);
    }
    $("copyCell").onclick = () => copy(line(selection)+"\n"+reason(cell)+(cell.filename ?
      "\n"+(gap?t("Excluded file","排除的文件"):t("Matched file","匹配的文件"))+" · "+cell.filename+"\nSHA-256 "+cell.sha256:""));
  }
  function select(node, jump) {
    selected = [Number(node.dataset.row),Number(node.dataset.col)];
    for (const b of $("results").querySelectorAll(".match")) b.setAttribute("aria-pressed",String(b === node));
    evidence();
    if (jump && matchMedia("(max-width:940px)").matches) {
      $("pinDetail").focus({preventScroll:true});
      $("pinDetail").scrollIntoView({block:"nearest"});
    }
  }
  function rows() {
    const {packages,targets:cols,summary} = state.report;
    const q = $("filter").value.trim().toLowerCase();
    const list = packages.map((pkg,p)=>({pkg,p})).filter(({pkg})=>
      (!onlyGaps || pkg.cells.some(isGap)) && (pkg.project+"=="+pkg.version).toLowerCase().includes(q));
    $("allPins").setAttribute("aria-pressed",String(!onlyGaps));
    $("blockers").setAttribute("aria-pressed",String(onlyGaps));
    $("allPins").querySelector("span").textContent = packages.length;
    $("blockers").querySelector("span").textContent = summary.blocked;
    $("blank").hidden = !!list.length;
    $("matrixWrap").hidden = $("matrixKey").hidden = !list.length;
    $("blank").querySelector("p").textContent = onlyGaps && !summary.blocked ?
      t("Every listed pin has a matching wheel.","所有列出的包都有匹配的 wheel。") : t("No packages match that filter.","没有符合筛选条件的包。");
    const current = $("results");
    current.replaceChildren();
    let selectedButton = null;
    for (const {pkg,p} of list) {
      const tr = el("tr"), th = el("th",pkg.project);
      th.scope = "row";
      th.append(el("span",pkg.version));
      tr.append(th);
      pkg.cells.forEach((cell,i)=>{
        const td = el("td"), gap = isGap(cell);
        const b = btn(null,gap?"gap":"check",()=>select(b,true),"match "+(gap?"problem":"ready"));
        const text = gap ? t("Missing","缺少") : cell.size == null ? t("Ready","可用") : size(cell.size);
        b.append(el("span",text));
        label(b,line({pkg,cell,target:cols[i].target})+(!gap && cell.size ? " · "+size(cell.size) : ""));
        b.dataset.row = p;
        b.dataset.col = i;
        if (selected && selected[0] === p && selected[1] === i) selectedButton = b;
        td.append(b);
        tr.append(td);
      });
      current.append(tr);
    }
    if (list.length) select(selectedButton || current.querySelector(".problem") || current.querySelector("button"),false);
    else { selected = null; evidence(); }
  }
  $("results").onkeydown = e=>{
    if (!e.target.matches(".match")) return;
    const td = e.target.parentElement;
    const pos = td.cellIndex;
    const moves = {
      ArrowLeft:td.previousElementSibling, ArrowRight:td.nextElementSibling,
      ArrowUp:td.parentElement.previousElementSibling?.cells[pos],
      ArrowDown:td.parentElement.nextElementSibling?.cells[pos],
    };
    const next = moves[e.key]?.querySelector?.("button");
    if (next) { e.preventDefault(); next.focus(); select(next,false); }
  };
  $("allPins").onclick = () => { onlyGaps=false; rows(); };
  $("blockers").onclick = () => { onlyGaps=true; rows(); };
  $("clearFilters").onclick = () => { $("filter").value=""; onlyGaps=false; rows(); $("filter").focus(); };
  $("filter").oninput = rows;
  function result() {
    const {targets,summary:s} = state.report;
    if (s.passed) return t("All targets covered","全部目标均有覆盖");
    return t(s.complete+" of "+targets.length+" targets covered",targets.length+" 个目标中 "+s.complete+" 个覆盖完整");
  }
  function render(reset) {
    if (reset) {
      onlyGaps = false;
      selected = null;
      $("filter").value = "";
      $("matrixWrap").scrollTo(0,0);
    }
    const {packages,targets:cols,summary:s} = state.report;
    const n = packages.length;
    $("workTitle").textContent = t("Package coverage","依赖覆盖检查");
    $("workNote").textContent = t(
      n+" pinned "+(n===1?"package":"packages")+" · "+cols.length+" targets · Wheels only",
      n+" 个固定版本 · "+cols.length+" 个目标环境 · 仅检查 wheel");
    $("ring").replaceChildren(ui.wheel(cols.map(c=>c.blocked.length?"gap":"ok"),-1,result()));
    $("outcome").textContent = result();
    const blocked = packages.filter(pkg=>pkg.cells.some(isGap));
    const label1 = s.missing === 1 ? t("One missing wheel","缺少 1 个匹配项") :
      t(s.missing+" gaps across "+s.blocked+" packages",s.blocked+" 个包有 "+s.missing+" 个缺口");
    $("issue").textContent = s.passed ? t("Every pin has a matching wheel.","所有依赖都有匹配的 wheel。") :
      s.blocked === 1 ? blocked[0].project+" · "+label1 : label1;
    $("filter").placeholder = t("Filter packages","筛选包名");
    $("filter").setAttribute("aria-label",$("filter").placeholder);
    drawHeaders();
    rows();
    ctx.sync?.();
  }
  function table() {
    const {packages,targets} = state.report;
    return [["project","version","target","status","sdist","filename","size","sha256","tag","requires_python","uploaded","yanked","higher_target"],
      ...packages.flatMap(p=>p.cells.map((cell,i)=>[p.project,p.version,targets[i].target,cell.status,p.sdist,cell.filename,
        cell.size,cell.sha256,cell.tag,cell.requires_python,cell.uploaded,cell.yanked,cell.higher_target]))];
  }
  function extras() {
    const outputs = [[t("Exact pins","依赖清单"),"TXT",pins,"text/plain","requirements.txt"]];
    if (explicit().length) outputs.push([hostCount()?t("Explicit targets only","仅显式目标"):t("Target list","目标清单"),"TXT",targets,"text/plain","targets.txt"]);
    if (state.bundle) outputs.unshift([t("Reusable snapshots","可重算的快照包"),"JSON",()=>format(state.bundle),"application/json","bundle.json"]);
    return outputs;
  }
  function commands() {
    const lines = [];
    if (state.source === "sample" && state.report === data.report) {
      lines.push([t("Replay the built-in example without a connection.","离线重放内置示例。"),"wheelwindow demo stack --html stack.html"]);
    }
    if (state.bundle) {
      lines.push([t("Save the two inputs below into one folder, then run this offline.","将下方两个输入文件保存到同一目录，再离线重算。"),
        "wheelwindow stack bundle.json --offline --targets targets.txt --html stack.html",
        btn("bundle.json","download",()=>save("bundle.json",format(state.bundle),"application/json"))]);
      lines.push(["",null,btn("targets.txt","download",()=>save("targets.txt",targets()))]);
    }
    const hasTargets = explicit().length>0;
    if (hostCount()) lines.push([t("Restore the original host profiles. A host label cannot reconstruct the installer tags. Replace the example host filenames below.",
      "请使用原始主机配置替换下方的示例文件名。仅凭标签无法恢复主机的全部兼容标签。")]);
    const flags = (hasTargets ? " --targets targets.txt" : "")+
      Array.from({length:hostCount()},(_,i)=>" --host host-"+(i+1)+".json").join("");
    lines.push([t("For a new public check, review the exported inputs first. Names and versions go to PyPI.",
      "如需查询最新公开信息，请先核对导出的输入。包名和版本将发送到 PyPI。"),
      "wheelwindow stack requirements.txt --pypi"+flags+" --save-bundle bundle.json --html stack.html"]);
    if (!hostCount()) lines.push([t("For a read-only GitHub Actions step, save both files in the repository and install the locked packaging dependency first.",
      "要在 GitHub Actions 中离线检查，请先将快照包与目标清单存入仓库并安装指定版本的 packaging。"),
      "- uses: a842869143-source/wheelwindow@v"+data.version+"\n  with:\n    command: stack\n    source: bundle.json\n    targets-file: targets.txt\n    offline: 'true'\n    mode: warn"]);
    return lines;
  }
  function summary() {
    const lines = ["### WheelWindow · "+result(),""];
    for (const col of state.report.targets) {
      lines.push("- `"+col.target.replaceAll("`","")+"` · "+col.ready+"/"+state.report.packages.length+" · "+
        (col.blocked.length?t("Blocked by ","缺少 ")+col.blocked.join(", "):size(col.size)));
    }
    lines.push("",t("Checked pins only","仅检查以下固定版本"),"","```text",pins().trim(),"```");
    return lines.join("\n");
  }
  function linkParams() {
    if (state.source!=="sample") return null;
    const labels = state.report.targets.map(c=>c.target);
    const py = labels[0].split("@")[0];
    if (!/^3\.\d{1,2}t?$/.test(py) || labels.length !== data.report.targets.length ||
        !labels.every((target,i)=>target === py+"@"+data.report.targets[i].target.split("@")[1])) return null;
    return py==="3.12" ? {} : {python:py};
  }
  function startup(params) {
    const value = params.get("python");
    if (value && [...$("quickPython").options].some(opt=>opt.value===value)) {
      $("quickPython").value = value;
      $("quickPython").onchange();
    }
  }
  return {render, table, extras, commands, summary, pins, targets, linkParams, startup,
    exportNote:()=>hostCount() ? t("JSON and CSV include the host labels. To replay host checks, keep the original host profiles separately.",
      "JSON 与 CSV 包含主机标签。复查主机环境还需要另行保留原始主机配置。") :
      t("Includes all listed packages and targets, regardless of filters.","包含全部包和目标，筛选不会影响导出。")};
});
