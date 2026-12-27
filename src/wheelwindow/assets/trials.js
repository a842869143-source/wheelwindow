(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const {projects, version, local, after} = JSON.parse($("payload").textContent);
  const names = Object.keys(projects);
  const query = new URLSearchParams(location.search);
  const lang = query.get("lang");
  let zh = lang ? lang === "zh" : navigator.language.startsWith("zh");
  const t = (en, cn) => zh ? cn : en;
  const num = n => String(n).padStart(2, "0");
  const anchor = () => names.includes(location.hash.slice(1)) ? location.hash.slice(1) : names[0];
  let name = anchor(), example, row, col, timer;
  let cutoff = !local && ["all", "3600"].includes(query.get("after")) ? query.get("after") : String(after);
  let kind = "cli";
  const glyph = {ok:"check", late:"wait", gap:"gap", yanked:"yank"};
  const ui = toolsForPage(t,icon);
  const stateText = state => ({
    ok:t("Matched","已匹配"), late:t("Arrived later","稍后上传"),
    gap:t("No match","未匹配"), yanked:t("Yanked","已撤回")
  })[state];
  function el(type, value, style) {
    const node = document.createElement(type);
    if (value != null) node.textContent = value;
    if (style) node.className = style;
    return node;
  }
  function icon(id) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    const use = document.createElementNS(svg.namespaceURI,"use");
    use.setAttribute("href","#"+id);
    svg.setAttribute("aria-hidden","true");
    svg.append(use);
    return svg;
  }
  function label(target) {
    if (target === "sdist") return [t("Source archive","源码包"), "sdist"];
    const [py, platform] = target.split("@");
    if (py.startsWith("host-")) return [platform, py.slice(5)];
    const windows = {win_amd64:"Windows x64", win32:"Windows x86", win_arm64:"Windows ARM64"};
    const family = platform.startsWith("macosx") ? "macOS" : platform.startsWith("musl") ? "musl" : "Linux";
    const cpu = platform.replace(/^\w+?_\d+_\d+_/, "");
    const display = {x86_64:"x64", arm64:"ARM64", aarch64:"ARM64", armv7l:"ARMv7", riscv64:"RISC-V", i686:"x86"};
    const floor = local && platform.match(/_(\d+)_(\d+)_/);
    const os = family==="Linux" && floor ? "glibc" : family;
    const system = floor ? os+" "+floor[1]+"."+floor[2] : os;
    return [windows[platform] || system + " " + (display[cpu] || cpu), py];
  }
  // Normalized UTC values from the Python engine retain microsecond precision.
  function micros(utc) {
    return Date.parse(utc.slice(0,19)+"Z")*1000 + Number((utc.split(".")[1] || "").replace("Z","").padEnd(6,"0"));
  }
  function duration(us, full=false) {
    const s = Math.floor(us / 1000000);
    if (full) return "+"+[Math.floor(s/3600), Math.floor(s/60)%60, s%60].map(num).join(":");
    if (s >= 360000) return Math.floor(s/86400) + "d";
    if (s >= 3600) return Math.floor(s/3600) + "h";
    if (s >= 60) return Math.floor(s/60) + "m";
    return us && !s ? "<1s" : s+"s";
  }
  function cell(i, j, data=example) {
    const v = data.versions[j], release = data.releases[v];
    const [file, value] = release.cells[i];
    const elapsed = file && micros(value)-micros(release.first);
    const state = file ? (cutoff === "all" || elapsed <= Number(cutoff)*1e6 ? "ok" : "late") :
      (value === "yanked" || release.files === release.yanked ? "yanked" : "gap");
    return {v, release, file, value, elapsed, state};
  }
  function filterLibrary() {
    const term = $("filter").value.trim().toLowerCase();
    let count = 0;
    for (const b of $("projects").children) {
      b.hidden = ![b.value,projects[b.value].label].some(x=>x.toLowerCase().includes(term));
      if (!b.hidden) count++;
    }
    $("noResults").hidden = count !== 0;
    $("projectCount").textContent = term ? count+"/"+names.length : names.length;
  }
  function updateLibrary() {
    if (local) return;
    // Each column is the fraction of that project's targets met at the chosen cutoff.
    for (const b of $("projects").children) {
      const sample = projects[b.value];
      b.setAttribute("aria-pressed",String(b.value===name));
      const chart = b.lastElementChild;
      const values = sample.versions.map((_,j)=>sample.targets.filter((_,i)=>cell(i,j,sample).state==="ok").length);
      chart.replaceChildren(...values.map(total=>{
        const bar = el("i");
        bar.style.height = (100*total/sample.targets.length)+"%";
        if (!total) bar.className="zero";
        return bar;
      }));
      b.title = sample.label+" · "+t("Matches per release","各版匹配数")+"  "+values.join(", ")+" / "+sample.targets.length;
    }
    filterLibrary();
  }
  function link() {
    const url = new URL(location.protocol.startsWith("http") ? location.href :
      "https://a842869143-source.github.io/wheelwindow/trials.html");
    url.search = "";
    url.searchParams.set("lang", t("en","zh"));
    if (cutoff !== "300") url.searchParams.set("after", cutoff);
    url.searchParams.set("v", example.versions[col]);
    url.searchParams.set("target", example.targets[row]);
    url.hash = name;
    return url.href;
  }
  function showDetails() {
    const {v, release, file, value, elapsed, state} = cell(row,col);
    const target = example.targets[row], [platform, py] = label(target);
    const flag = el("span", null, "flag "+state);
    flag.append(icon(glyph[state]), stateText(state) + (file ? "  "+duration(elapsed,true) : ""));
    const summary = el("div",null,"selection"), detail = el("dl");
    summary.append(el("h3", platform + (target === "sdist" ? "" : " · "+py)), el("code",target,"target"),flag);
    const states = example.targets.map((_,i)=>cell(i,col).state);
    const count = states.filter(s=>s==="ok").length;
    const total = example.targets.length;
    const timing = cutoff === "all" ? t("in the full snapshot","完整快照") :
      cutoff === "300" ? t("at +5 min","上传 5 分钟后") :
      cutoff === "3600" ? t("at +1 hr","上传 1 小时后") : t("at +"+cutoff+"s","上传 "+cutoff+" 秒后");
    const report = t(v+" passes "+count+" of "+total+" checks "+timing+".",
      v+" · "+timing+"，"+count+" / "+total+" 项匹配。");
    const coverage = el("div",null,"coverage"), meta = el("div",null,"meta");
    const breakdown = [];
    for (const status of ["late","gap","yanked"]) {
      const n = states.filter(s=>s===status).length;
      if (n) {
        const caption = {
          late:t(n+" late",n+" 项稍后上传"),
          gap:t(n+" missing",n+" 项未匹配"),
          yanked:t(n+" yanked",n+" 项已撤回")
        };
        breakdown.push(caption[status]);
      }
    }
    meta.append(el("strong",t("Release ","版本 ")+v), el("span",timing), el("span",
      breakdown.length ? breakdown.join(t(", ","，")) : t("All targets matched","已全部匹配")));
    coverage.append(ui.wheel(states,row,report),meta);
    const jump = $("jump");
    jump.querySelector("span").textContent = [v,platform,py==="sdist" ? "" : py,
      file ? stateText(state)+" "+duration(elapsed,true) : stateText(state)].filter(Boolean).join(" · ");
    jump.hidden = false;
    function field(title,text,style) {
      detail.append(el("dt",title),el("dd",text,style));
    }
    if (file) {
      field(t("First matching file","首次匹配的文件"),file,"filename");
      field(t("Uploaded · UTC","上传时间 · UTC"),value.replace("T"," ").replace("Z",""),"target");
    } else {
      const reasons = {
        "platform": t("No eligible wheel matches this platform and Python pair.","没有符合该平台与 Python 组合的可用 wheel。"),
        "requires-python": t("Requires-Python excludes this target.","Requires-Python 限制不允许此版本。"),
        "abi": t("The interpreter or ABI tags do not match.","解释器或 ABI 标签不匹配。"),
        "missing-sdist": t("No eligible source archive is listed.","未列出可用的源码包。")
      };
      summary.append(el("p", state === "yanked" ?
        t("The listed files are yanked for this check.","此项检查排除了已撤回的文件。") :
        (reasons[value] || t("No eligible wheel in the snapshot.","快照中没有可用 wheel。"))));
      const other = step => {
        for(let j=col+step; j>=0 && j<example.versions.length; j+=step) {
          const data = cell(row,j);
          if (data.file) return data.v;
        }
        return null;
      };
      const nearby = [other(-1),other(1)].filter(Boolean);
      if (nearby.length) {
        const matches = el("dd",null,"neighbors");
        for (const neighbor of nearby) {
          const button = el("button",neighbor);
          button.append(icon("right"));
          button.onclick = () => choose(row,example.versions.indexOf(neighbor),true);
          matches.append(button);
        }
        detail.append(el("dt",t("Nearby matches","相邻的匹配版本")),matches);
      }
    }
    field(t("Full inventory","完整清单"), t(release.files+" files",release.files+" 个文件") +
      (release.yanked ? t(" · "+release.yanked+" yanked"," · "+release.yanked+" 个已撤回") : "") +
      (release.equivalent ? t(" · "+release.equivalent+" equivalent tag groups"," · "+release.equivalent+" 组等价标签") : ""));
    $("evidence").replaceChildren(coverage,summary,detail);
    $("pypi").href = "https://pypi.org/project/"+name+"/"+v+"/#files";
    if (!local) {
      let replay = "delay";
      if (name === "cargo-xwin") replay = "repeat";
      if (name === "rapidfuzz") replay = v === "3.14.5" ? "recovery" : "partial";
      $("replay").href = "index.html?lang="+t("en","zh")+"#"+replay;
      $("history").href = link();
      if (location.protocol.startsWith("http")) history.replaceState(null,"",link());
    }
  }
  function choose(i, j, focus=false) {
    row=i; col=j;
    const table = $("matrix");
    for (const [r, tr] of Array.from(table.rows).entries()) {
      if (r === 0) {
        Array.from(tr.cells).forEach((th,index)=>th.classList.toggle("focused", index===col+1));
        continue;
      }
      tr.cells[0].classList.toggle("focused",r===row+1);
      for (const [c,button] of tr.querySelectorAll("button").entries()) {
        const on = r===row+1 && c===col;
        button.tabIndex = on ? 0 : -1;
        button.setAttribute("aria-pressed", String(on));
      }
    }
    const active = table.querySelector('[aria-pressed="true"]');
    const scroll = table.parentElement, sticky = table.rows[0].cells[0].offsetWidth;
    const x = active.getBoundingClientRect().left - scroll.getBoundingClientRect().left;
    if (x < sticky || x + active.offsetWidth > scroll.clientWidth) {
      scroll.scrollLeft += x - sticky - (scroll.clientWidth-sticky-active.offsetWidth)/2;
    }
    const y = active.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
    if (y < table.tHead.offsetHeight || y+active.offsetHeight > scroll.clientHeight) {
      scroll.scrollTop += y - scroll.clientHeight/2;
    }
    if (focus) {
      active.focus({preventScroll:true});
      active.scrollIntoView({block:"nearest",inline:"nearest"});
    }
    showDetails();
  }
  function scrollHint() {
    const area = $("matrix").parentElement;
    $("hint").hidden = area.scrollWidth <= area.clientWidth + 1;
  }
  function drawGrid() {
    document.querySelectorAll("[data-time]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.time===cutoff)));
    updateLibrary();
    const table = $("matrix");
    table.replaceChildren();
    const versions = example.versions, targets = example.targets;
    table.style.setProperty("--cols",versions.length);
    const head = table.createTHead().insertRow();
    const first = el("th"), labels = el("span",t("Platform","平台"));
    labels.append(el("small","Python"));
    first.append(labels);
    first.scope="col";
    head.append(first);
    for (const [j,v] of versions.entries()) {
      const th = el("th",v);
      th.scope="col";
      const count = targets.filter((_,i)=>cell(i,j).state==="ok").length;
      th.append(el("small",count+" / "+targets.length));
      head.append(th);
    }
    const body = table.createTBody();
    let yanked = false;
    for (const [i,target] of targets.entries()) {
      const tr = body.insertRow(), th = el("th");
      const [platform,py] = label(target);
      const text = el("span",platform);
      text.append(el("small",py));
      th.append(text);
      th.title = target;
      th.scope="row";
      tr.append(th);
      for (const [j,v] of versions.entries()) {
        const {state, file, elapsed} = cell(i,j);
        yanked ||= state === "yanked";
        const button = el("button",null,state);
        button.append(icon(glyph[state]));
        if (file) button.append(el("span",duration(elapsed)));
        button.title = [v,target,stateText(state),file && duration(elapsed,true)].filter(Boolean).join(" · ");
        button.setAttribute("aria-label",button.title);
        button.onclick = () => choose(i,j);
        button.onkeydown = event => {
          const shift = {ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowDown:[1,0],ArrowUp:[-1,0]}[event.key];
          if (!shift) return;
          event.preventDefault();
          const r = i+shift[0], c=j+shift[1];
          if (r>=0 && r<targets.length && c>=0 && c<versions.length) choose(r,c,true);
        };
        tr.insertCell().append(button);
      }
    }
    $("yankKey").hidden = !yanked;
    choose(row,col);
    scrollHint();
  }
  const home = "https://github.com/a842869143-source/wheelwindow";
  function snippets() {
    if (local) return;
    document.querySelectorAll("[data-kind]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.kind===kind)));
    const targets = example.targets.filter(s=>s!=="sdist");
    const filename = name+".txt";
    const list = "# wheelwindow-project: "+name+"\n# Review these sample targets before enforcing them. This is not an upstream policy.\n"+
      (example.sdist ? "# The study also uses --require-sdist.\n" : "")+targets.join("\n")+"\n";
    $("downloadList").download = filename;
    $("downloadList").href = "data:text/plain;charset=utf-8,"+encodeURIComponent(list);
    $("downloadList").querySelector("span").textContent = filename;
    if (kind === "cli") {
      let after = cutoff;
      if (cutoff === "all") {
        const delays = example.versions.flatMap((_,j)=>example.targets.map((_,i)=>cell(i,j).elapsed || 0));
        after = String(Math.ceil(Math.max(...delays)/1e6));
      }
      $("code").textContent = "wheelwindow history pypi:"+name+" --versions "+example.versions.join(" ")+
        " --targets "+filename+" --after "+after+(example.sdist ? " --require-sdist" : "")+" --html "+name+"-history.html";
      $("note").textContent = t(
        "Save "+filename+" in the working directory. The CLI builds a standalone comparison from live PyPI records, which may change. ",
        "请将 "+filename+" 保存到工作目录。命令行会根据实时 PyPI 数据生成独立对照页，结果可能随时间变化。")+
        (cutoff==="all" ? t("The cutoff includes every matched upload shown here.","命令中的截止时间已包含此处所有匹配的上传。") : "");
      $("more").href = home+(zh ? "/blob/main/README.zh-CN.md" : "")+"#quickstart";
      $("more").querySelector("span").textContent = t("Install","安装");
    } else {
      $("code").textContent = "- uses: a842869143-source/wheelwindow@v"+version+
        "\n  with:\n    mode: warn\n    source: dist/\n    targets-file: "+filename+
        (example.sdist ? "\n    require-sdist: 'true'" : "");
      $("note").textContent = t("Save "+filename+" in the repository. Run after gathering a complete dist/ in a read-only job. Policy violations warn. Setup and input errors still fail.",
        "将 "+filename+" 保存到仓库。汇总完整的 dist/ 后，在只读任务里运行。检查不通过时给出警告，配置和输入错误仍会失败。");
      $("more").href = home+"/blob/main/docs/action.md";
      $("more").querySelector("span").textContent = t("Action guide","接入说明");
    }
  }
  function render() {
    const current = names.indexOf(name);
    document.documentElement.lang = t("en","zh-CN");
    document.title = example.label+t(" · Release history"," · 版本对比")+" • WheelWindow";
    document.querySelectorAll("[data-t]").forEach(e=>e.textContent=t(...e.dataset.t.split("|")));
    ui.update();
    $("filter").placeholder = t("Filter projects","筛选项目");
    $("filter").setAttribute("aria-label", $("filter").placeholder);
    $("filter").setAttribute("aria-keyshortcuts","/");
    $("text").setAttribute("aria-label",t("Text to copy","待复制的内容"));
    $("extent").textContent = t(example.versions.length+" releases",example.versions.length+" 个版本")+
      "  ·  "+t(example.targets.length+" targets",example.targets.length+" 项检查");
    $("query").href = "index.html?lang="+t("en","zh")+"&check=1";
    $("name").textContent = example.label;
    $("count").textContent = num(current+1)+" / "+num(names.length);
    $("project").value = name;
    $("project").setAttribute("aria-label",t("Choose a project","选择项目"));
    $("prev").setAttribute("aria-label",t("Previous project","上一个项目"));
    $("next").setAttribute("aria-label",t("Next project","下一个项目"));
    for (const id of ["next","prev"]) $(id).title = $(id).getAttribute("aria-label");
    $("cutoffs").setAttribute("aria-label",t("Time since first file","距首个文件上传的时间"));
    $("snippets").setAttribute("aria-label",t("Command format","命令格式"));
    if (local) {
      $("headline").textContent = name;
      $("intro").textContent = t(
        "Compare "+example.targets.length+" requirements across "+example.versions.length+" releases. Select a cell to inspect the first eligible file or copy the finding.",
        "按同一份清单对比 "+example.versions.length+" 个版本的 "+example.targets.length+" 项要求。点选单元格可查看首次匹配的文件或复制检查结果。");
      $("scope").textContent = t(
        "Each column starts at its first listed upload. Times are rounded down. Current yank flags apply. A match does not establish installability.",
        "每列从该版本首个现存文件起算，时间向下取整，按快照中的撤回标记判断。匹配文件仍需实际安装测试。");
      if (example.skipped) $("scope").textContent+=t(" Unrecognized filenames across the index: "," 索引中无法识别的文件名数量为 ")+example.skipped;
      $("share").replaceChildren(icon("copy"),t("Copy","复制"));
    } else {
      $("headline").textContent = t(...example.title);
      $("caseBody").textContent = t(...example.body);
      $("intro").hidden = true;
      $("why").textContent = t(...example.why);
      $("issue").href = example.issue;
      $("workflow").hidden = !example.workflow;
      if (example.workflow) $("workflow").href = example.workflow;
    }
    const total = Object.values(projects).reduce((n,e)=>n+e.versions.length,0);
    $("edition").textContent = "WheelWindow "+version+(local ? t(" · Offline history"," · 离线对照") :
      t(" · "+names.length+" projects · "+total+" releases", " · "+names.length+" 个项目 · "+total+" 个版本"));
    drawGrid();
    snippets();
  }
  function open(key, v, target) {
    name=key;
    if ($("filter").value) {
      const destination = [...$("projects").children].find(b=>b.value===name);
      if (destination?.hidden) $("filter").value="";
    }
    example=projects[key];
    col=example.versions.indexOf(v);
    if (col<0) col=example.versions.indexOf(example.focus);
    row=example.targets.indexOf(target);
    if (row<0) row=Math.max(0,example.targets.findIndex((_,i)=>cell(i,col).state!=="ok"));
    render();
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      $("toast").textContent = t("Copied","已复制");
      $("toast").hidden = false;
      clearTimeout(timer);
      timer=setTimeout(()=>$("toast").hidden=true,1800);
    } catch {
      $("text").value=text;
      $("fallback").showModal();
      $("text").select();
    }
  }
  $("closeFallback").onclick=()=>$("fallback").close();
  for (const id of names) {
    $("project").add(new Option(projects[id].label,id));
    if (local) continue;
    const b = el("button");
    b.value=id;
    const plot = el("span",null,"mini");
    plot.setAttribute("aria-hidden","true");
    b.append(el("span",projects[id].label),plot);
    b.onclick = () => open(id);
    $("projects").append(b);
  }
  $("filter").oninput = filterLibrary;
  $("filter").onkeydown = event => {
    if (event.key==="Enter") {
      const b = $("projects").querySelector("button:not([hidden])");
      if (b) { b.click(); b.focus(); }
    }
  };
  document.addEventListener("keydown",event=>{
    if (event.key!=="/" || event.ctrlKey || event.altKey || event.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || !$("filter").offsetWidth ||
        $("fallback").open) return;
    event.preventDefault();
    $("filter").focus();
    $("filter").select();
  });
  $("jump").onclick=()=>{
    $("details").focus({preventScroll:true});
    $("detail").scrollIntoView({block:"nearest"});
  };
  $("matrix").onpointerover = event => {
    if (event.pointerType !== "mouse") return;
    const slot = event.target.closest("td");
    for (const th of $("matrix").tHead.rows[0].cells) {
      th.classList.toggle("hovered",th.cellIndex===slot?.cellIndex);
    }
  };
  $("matrix").onpointerleave = ()=>$("matrix").querySelector(".hovered")?.classList.remove("hovered");
  $("project").onchange=()=>open($("project").value);
  $("prev").onclick=()=>open(names.at(names.indexOf(name)-1));
  $("next").onclick=()=>open(names[(names.indexOf(name)+1)%names.length]);
  $("lang").onclick=()=>{zh=!zh;render();};
  $("share").onclick=()=>{
    if (!local) return copy(link());
    const item = cell(row,col);
    copy([name+" "+item.v,example.targets[row],stateText(item.state),
      t("First upload","首个文件上传时间")+" "+item.release.first,
      t("Cutoff","截止时间")+" "+(cutoff==="all" ? t("All uploads","全部上传") : "+"+cutoff+"s"),
      item.file, item.value, "WheelWindow "+version].filter(Boolean).join("\n"));
  };
  $("copyCode").onclick=()=>copy($("code").textContent);
  document.querySelectorAll("[data-time]").forEach(b=>b.onclick=()=>{cutoff=b.dataset.time;drawGrid();snippets();});
  document.querySelectorAll("[data-kind]").forEach(b=>b.onclick=()=>{kind=b.dataset.kind;snippets();});
  window.addEventListener("hashchange",()=>open(anchor()));
  window.addEventListener("resize",scrollHint);
  if (local) {
    document.body.classList.add("offline","no-rail");
    document.querySelectorAll("nav,#library,#query,.switcher,.try,#note,footer a[data-t]").forEach(node=>node.hidden=true);
    if (after!==300) {
      const button = document.querySelector('[data-time="300"]');
      if (after===3600) button.hidden=true;
      else {
        button.dataset.time=String(after);
        button.dataset.t="+"+after+"s|"+after+" 秒";
      }
    }
  }
  open(name,query.get("v"),query.get("target"));
})();
