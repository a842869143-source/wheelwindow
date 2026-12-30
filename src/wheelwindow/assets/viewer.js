"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let zh = (params.get("lang") || navigator.language || "en").startsWith("zh");
  const tr = (en, cn) => zh ? cn : en;
  const labels = {
    delay: ["Late ARM wheels", "ARM 延后上传"],
    partial: ["Partial release", "上传不完整"],
    recovery: ["Follow-up release", "后续修复"],
    arm: ["Threading mismatch", "线程模式不同"],
    floor: ["macOS minimum", "macOS 最低版本"],
    repeat: ["Repeated gaps", "连续缺失"],
  };
  const sketches = {
    delay: [
      "Five minutes in, x86-64 had wheels. How long did Linux ARM64 have to wait?",
      "发布 5 分钟后，Linux x86-64 已有可用的 wheel。ARM64 还要等多久？"
    ],
    partial: [
      "A partial upload left gaps across Python versions. This view includes yanked files to show what arrived.",
      "文件只上传了一部分。为了查看当时传上了什么，这里也计入了目前已撤回的文件。"
    ],
    recovery: [
      "Did 3.14.5 restore the eight combinations covered by 3.14.3 after an interrupted release?",
      "经历一次不完整的发布后，3.14.5 是否恢复了 3.14.3 覆盖的这 8 种组合？"
    ],
    arm: [
      "One ARM64 wheel is for free-threaded Python. Can a standard 3.14 interpreter use it?",
      "新上传的 ARM64 文件里有一个面向自由线程版 Python。普通版 3.14 能用吗？"
    ],
    floor: [
      "The release has more files, but the macOS minimum changed. Select a target to compare.",
      "发布的文件更多了，macOS 最低版本也变了。点选一个环境，对照两个版本的文件。"
    ],
    repeat: [
      "Both 0.24.1 and 0.24.2 lack the same three targets. Use 0.23.1 as a fixed reference to see them.",
      "0.24.1 和 0.24.2 连续缺少同样三个环境。改用 0.23.1 作为固定参考，就能看到这三个缺口。"
    ]
  };
  const statuses = {
    ready: ["Wheel available", "已有匹配的 wheel"],
    later: ["Uploaded later", "稍后才上传"],
    yanked: ["Wheel yanked", "匹配文件已撤回"],
    "requires-python": ["Python version excluded", "Python 版本受限"],
    platform: ["Platform not covered", "平台无匹配"],
    abi: ["No matching interpreter or ABI", "解释器或 ABI 无匹配"],
    "no-wheel": ["No wheel files", "没有 wheel 文件"]
  };
  const follow = {
    ready: ["The tags and Python requirement match. Dependencies and runtime behavior are outside this check.",
            "标签和 Python 版本条件匹配。依赖解析和实际运行仍需另测。"],
    later: ["The matching file arrived after this point in the replay.",
            "匹配的文件在当前回放时刻之后才上传。"],
    yanked: ["A compatible file is marked yanked in this snapshot. Its earlier yank history is unknown.",
             "快照中的匹配文件标记为已撤回，无法从当前索引确定过去的撤回状态。"],
    "requires-python": ["The tag matches, but Requires-Python excludes this Python version.",
                        "文件标签匹配，但 Requires-Python 排除了这个 Python 版本。"],
    platform: ["A wheel has the right interpreter and ABI on a different platform. Check the OS floor and architecture.",
               "有解释器和 ABI 匹配的文件，但平台不同。请核对系统最低版本和架构。"],
    abi: ["Check the interpreter, ABI and free-threaded build settings. Other platforms may also differ.",
          "请核对解释器、ABI 和自由线程构建选项。平台也可能不同。"],
    "no-wheel": ["The snapshot contains no wheel files. A source archive does not count as a wheel.",
                 "快照中没有 wheel。源码包不能算作二进制 wheel。"]
  };
  const failures = {
    "required-targets": ["Required wheels missing", "缺少必需的 wheel"],
    "missing-sdist": ["Source archive missing", "缺少源码包"],
    "empty-baseline": ["Baseline has no coverage", "基线未覆盖任何所选环境"],
    "no-coverage": ["No matching wheel", "没有匹配文件"],
    "artifact-drift": ["File mismatch", "产物不一致"],
    "file-limit": ["Staged file too large", "文件超出指定大小"],
    "project-limit": ["Over project budget", "预计超出项目配额"],
    "filename-conflict": ["Existing filename has different bytes", "索引中同名文件的内容不同"],
  };
  const sources = {
    partial: "https://github.com/rapidfuzz/RapidFuzz/issues/478",
    recovery: "https://github.com/rapidfuzz/RapidFuzz/issues/478#issuecomment-4197434290",
    arm: "https://github.com/crossbario/autobahn-python/issues/1848",
    floor: "https://github.com/apache/arrow/issues/44314",
  };
  const publicLookups = new WeakSet();
  let replayPlatform = "";
  const reports = JSON.parse($("payload").textContent);
  const byExample = reports.find(r => r.example && r.example === location.hash.slice(1));
  let report = byExample || reports[0], focus = 0, index = 0, times = [], initial = 0, page = 0;
  let messageTimer, shown = [];
  const pageSize = 10;
  const icon = name => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#" + name);
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
  };
  const ui = toolsForPage(tr,icon);
  let playback;
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function link(url, text) {
    const a = el("a", text);
    a.href = url;
    a.target = "_blank";
    a.rel = "noreferrer";
    return a;
  }
  function error(message = "") {
    $("notice").hidden = !message;
    $("notice").textContent = message;
  }
  function toast(message) {
    $("toast").hidden = false;
    $("toast").textContent = message;
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => $("toast").hidden = true, 2300);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast(tr("Copied", "已复制"));
    } catch {
      if ($("how").open) $("how").close();
      $("clipboard").value = text;
      $("fallback").showModal();
      $("clipboard").select();
    }
  }

  // Reports carry UTC timestamps to microsecond precision. Preserve sub-millisecond ties.
  function stamp(text) {
    if (!text) return 0;
    const whole = Date.parse(text.replace(/\.\d+Z$/, "Z"));
    const sub = Number(((text.match(/\.(\d+)Z$/) || [])[1] || "").padEnd(6, "0"));
    return whole * 1000 + sub;
  }
  const hasTime = () => report.release.origin === "pypi";
  const start = () => stamp(report.release.files[0].uploaded);
  const time = () => stamp(times[index]);
  const uploaded = f => !hasTime() || stamp(f.uploaded) <= time();
  const moment = ts => ts ? ts.slice(0,19).replace("T", " ") + " UTC" : "";
  function duration(us) {
    const ms = Math.round(Math.abs(us) / 1000);
    const seconds = Math.floor(ms / 1000);
    const whole = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    const clock = whole.map(x => String(x).padStart(2,"0")).join(":");
    return (us < 0 ? "−" : "+") + clock + (ms && !seconds ? "." + String(ms).padStart(3,"0") : "");
  }
  function shortLabel(text) {
    let [python, platform] = text.split("@");
    if (python.startsWith("host-")) {
      python = python.slice(5);
      platform = platform.split("-").slice(2).join("-");
    }
    const parts = platform.match(/^(manylinux|musllinux|macosx)_(\d+)_(\d+)_(.+)$/);
    let os = platform;
    if (parts) {
      const [, family, major, minor, arch] = parts;
      const base = family === "macosx" ? "macOS" : family === "manylinux" ? "glibc" : "musl";
      const display = family === "macosx" && minor === "0" ? major : major + "." + minor;
      const cpu = ({x86_64:"x64", aarch64:"ARM64", arm64:"ARM64", i686:"x86"})[arch] || arch;
      os = `${base} ${display} ${cpu}`;
    } else {
      os = ({win32:"Windows x86", win_amd64:"Windows x64", win_arm64:"Windows ARM64"})[platform] || platform;
    }
    return [python, os];
  }
  function rowState(row) {
    const m = row.release;
    return ["ready","later"].includes(m.status) ? (uploaded(m) ? "ready" : "later") : m.status;
  }
  const style = s => s === "ready" || s === "later" ? s : "missing";
  const glyph = s => s === "ready" ? "check" : s === "later" ? "wait" : "gap";
  const urlFor = r => "https://pypi.org/pypi/" + encodeURIComponent(r.project) + "/" + encodeURIComponent(r.version) + "/json";

  function setPlayLabel() {
    const button = $("playToggle");
    button.replaceChildren(icon(playback ? "pause" : "play"));
    button.title = playback ? tr("Pause replay","暂停回放") :
      index===times.length-1 ? tr("Replay from start","从头回放") : tr("Play upload events","播放上传事件");
    button.setAttribute("aria-label",button.title);
  }
  function stop() {
    if (playback) clearInterval(playback);
    playback = undefined;
    setPlayLabel();
  }
  function seek(next) {
    stop();
    index = next;
    refresh();
  }
  $("playToggle").onclick = () => {
    if (playback) return stop();
    if (index===times.length-1) index = 0;
    // File-order steps, not a wall-clock playback of the upload durations.
    playback = setInterval(() => {
      index = Math.min(index+1,times.length-1);
      if (index===times.length-1) stop();
      refresh();
    },Math.min(780, Math.max(200,14000/times.length)));
    refresh();
  };
  document.addEventListener("visibilitychange",()=>{ if (document.hidden) stop(); });
  function selectReport(value, target) {
    stop();
    report = value;
    const current = report.release;
    const stamps = current.files.map(f => f.uploaded);
    if (report.cutoff) stamps.push(report.cutoff);
    times = Array.from(new Set(stamps)).sort((a,b) => stamp(a) - stamp(b));
    initial = report.cutoff ? times.indexOf(report.cutoff) : times.length - 1;
    index = initial;
    focus = report.rows.findIndex(row => row.required && row.release.status !== "ready");
    if (report.example === "delay") focus = report.rows.findIndex(r=>r.target==="3.12@manylinux_2_28_aarch64");
    if (target && report.rows.some(r=>r.target===target)) focus=report.rows.findIndex(r=>r.target===target);
    if (focus < 0) focus = 0;
    shown = report.rows.map((_,i)=>i);
    $("targetSearch").value = "";
    $("group").value = "all";
    page = Math.floor(focus / pageSize);
    $("scrub").max = String(times.length - 1);
    $("files").open = false;
    error();
    draw();
  }

  function staticLabels() {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.querySelectorAll("[data-t]").forEach(node => node.textContent = tr(...node.dataset.t.split("|")));
    document.querySelectorAll("[data-title]").forEach(node => {
      node.title = tr(...node.dataset.title.split("|"));
      node.setAttribute("aria-label", node.title);
    });
    ui.update();
    $("scrub").setAttribute("aria-label", tr("Upload event", "上传事件"));
    $("clipboard").setAttribute("aria-label",tr("Text to copy","待复制的内容"));
    $("examples").hidden = reports.length < 2;
    $("library").hidden = reports.length < 2;
    document.body.classList.toggle("no-rail",reports.length < 2);
    $("caseCount").textContent = reports.length;
    $("casePicker").hidden = reports.length < 2;
    $("casePicker").setAttribute("aria-label",tr("Saved examples","切换历史回放"));
    $("casePicker").replaceChildren();
    if (!reports.includes(report)) {
      const extra = el("option",tr("Current report","当前报告"));
      extra.value = "";
      $("casePicker").append(extra);
    }
    $("examples").replaceChildren();
    // Never transfer settings from an imported report, even if it claims to be a preview.
    const trial = new URL("https://a842869143-source.github.io/wheelwindow/trials.html");
    trial.searchParams.set("lang", zh ? "zh" : "en");
    if (publicLookups.has(report)) {
      trial.hash = "pypi?" + new URLSearchParams({
        name:report.release.project, targets:report.rows.map(r=>r.target).join(",")
      });
    } else if (reports.includes(report) && ["partial","recovery","repeat"].includes(report.example)) {
      trial.searchParams.set("v", report.release.version);
      trial.hash = report.example === "repeat" ? "cargo-xwin" : "rapidfuzz";
    }
    $("history").href = trial.href;
    ui.linkFiles(publicLookups.has(report) ? report.release : null);
    $("replay").href = "https://a842869143-source.github.io/wheelwindow/index.html?lang=" +
      (zh ? "zh" : "en") + (report.example ? "#"+report.example : "");
    for (const r of reports) {
      if (!Object.hasOwn(labels, r.example)) continue;
      const button = el("button");
      const item = el("span",r.release.project);
      item.append(el("small",r.release.version));
      button.append(item,el("span",tr(...labels[r.example])));
      button.setAttribute("aria-pressed", String(report === r));
      const option = el("option",tr("Replay","回放") + " · " + r.release.project + " · " + tr(...labels[r.example]));
      option.value = r.example;
      option.selected = report === r;
      $("casePicker").append(option);
      button.onclick = () => {
        if (location.protocol.startsWith("http")) history.replaceState(null,"","#" + r.example);
        selectReport(r);
      };
      $("examples").append(button);
    }
    $("filters").hidden = report.rows.length <= pageSize;
    $("targetSearch").placeholder = tr("Find a target","搜索环境");
    $("targetSearch").setAttribute("aria-label",$("targetSearch").placeholder);
    $("group").setAttribute("aria-label",tr("Filter original result","筛选原始结果"));
    const group = $("group").value || "all";
    $("group").replaceChildren();
    const groups = [["all","All targets","全部环境"],["missing","Missing at check","检查时缺失"]];
    if (report.base) groups.push(["lost","Lost coverage","原有覆盖丢失"],["gained","Gained coverage","新增覆盖"]);
    for (const [key,en,cn] of groups) {
      const o = el("option",tr(en,cn));
      o.value = key;
      o.selected = key === group;
      $("group").append(o);
    }
    $("disclosure").textContent = tr(
      "Only the public name and versions go to PyPI. Checks nine default platforms at Python X.Y.0. Use the CLI for exact patches and release gates.",
      "仅向 PyPI 发送公开包名和版本。默认检查 Python X.Y.0 的九种平台。指定补丁版本或设置发布条件请用命令行。"
    );
    if (replayPlatform) $("disclosure").textContent+=tr(" Selected platform · "," 所选平台 · ")+replayPlatform;
  }

  function draw() {
    staticLabels();
    const release = report.release;
    $("title").replaceChildren(release.project," ",el("span",release.version));
    $("title").classList.toggle("long",$("title").textContent.length > 15);
    document.title = $("title").textContent + " · WheelWindow";
    $("origin").textContent = report.preview ? tr("PyPI preview","PyPI 预览") :
        report.example ? tr("Saved example","历史样例") :
        hasTime() ? tr("PyPI snapshot","PyPI 快照") : tr("Local build","本地构建");
    $("originLink").hidden = !hasTime();
    if (hasTime()) $("originLink").href = urlFor(release);
    const baseline = report.base ? tr("Compared with ", "对比版本 ") + report.base.version + ". " : "";
    $("deck").textContent = Object.hasOwn(sketches, report.example) ? tr(...sketches[report.example]) :
      baseline + tr("Select an environment to inspect the first matching wheel and the checks behind it.",
                    "点选一个环境，查看最先匹配的 wheel 以及判断依据。");
    $("versions").textContent = `WheelWindow ${report.engine.wheelwindow}  /  packaging ${report.engine.packaging}`;
    $("ruler").hidden = !hasTime();
    $("seek").hidden = !hasTime() || times.length < 2;
    $("scrub").disabled = times.length < 2;
    $("axis").textContent = hasTime() ? tr("Upload order","上传顺序") : tr("Local wheel match","本地匹配结果");
    $("lastLabel").textContent = tr("Status","状态");
    $("lanes").classList.toggle("static", !hasTime());
    $("legend").replaceChildren(el("span",hasTime() ? tr("First match","首次匹配") : tr("Matched","已匹配"),"ready"));
    if (hasTime()) $("legend").append(el("span",tr("Later upload","稍后上传"),"later"));
    $("legend").append(el("span",tr("No match","无匹配"),"missing"));
    if (hasTime()) $("legend").append(el("span",tr("Steps follow upload order.","横轴按上传顺序排列。"),"axis-note"));
    document.querySelector(".board").classList.toggle("build",!hasTime());
    drawLanes();
    drawDecision();
    drawFiles();
    drawMethod();
    drawInstructions();
  }

  // Several targets may share a file and a timestamp. Jump only when coverage changes.
  let stops = [];
  function buildStops() {
    const byTime = new Map();
    const indices = new Map(times.map((value,i)=>[value,i]));
    for (const i of shown) {
      const match = report.rows[i].release, at = indices.get(match.uploaded);
      if (hasTime() && at !== undefined && ["ready","later"].includes(match.status) && !byTime.has(at)) {
        byTime.set(at,i);
      }
    }
    stops = [...byTime].sort((a,b)=>a[0]-b[0]);
    $("matchStops").hidden = stops.length < 2;
    $("notches").replaceChildren(...stops.map(([at]) => {
      const mark = el("i");
      mark.style.left = 100 * at / Math.max(times.length - 1,1) + "%";
      return mark;
    }));
  }
  function jumpStop(forward) {
    const target = forward ? stops.find(([at])=>at>index) : [...stops].reverse().find(([at])=>at<index);
    if (!target) return;
    stop();
    [index,focus] = target;
    page = Math.floor(shown.indexOf(focus)/pageSize);
    drawLanes();
    if ($(forward ? "later" : "earlier").disabled) $(forward ? "earlier" : "later").focus({preventScroll:true});
  }
  $("earlier").onclick = () => jumpStop(false);
  $("later").onclick = () => jumpStop(true);
  function drawLanes() {
    buildStops();
    const visibleRows = shown.slice(page * pageSize, (page + 1) * pageSize);
    $("filtered").textContent = `${shown.length} / ${report.rows.length}`;
    $("lanes").dataset.empty = tr("No targets match. Clear the search or change the filter.","没有匹配的环境。请清空搜索或更改筛选。");
    $("lanes").replaceChildren();
    visibleRows.forEach(i => {
      const row = report.rows[i];
      const b = el("button", undefined, "run lane");
      const [py, os] = shortLabel(row.target);
      const name = el("span", undefined, "name");
      name.append(el("strong",py), el("span",os));
      const track = el("span", undefined,"track");
      const mark = el("i");
      const at = hasTime() && row.release.uploaded ? times.indexOf(row.release.uploaded) : 0;
      mark.style.setProperty("--at", (100 * Math.max(0,at) / Math.max(1,times.length - 1)) + "%");
      track.append(mark);
      b.append(name,track,el("span",undefined,"status"));
      b.title = row.target;
      b.onclick = () => {
        focus = i;
        refresh();
      };
      b.onkeydown = event => {
        if (!["ArrowUp","ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const next = shown.indexOf(i) + (event.key === "ArrowUp" ? -1 : 1);
        if (next<0 || next>=shown.length) return;
        page = Math.floor(next/pageSize);
        focus = shown[next];
        drawLanes();
        $("lanes").children[next%pageSize].focus();
      };
      $("lanes").append(b);
    });
    $("back").disabled = page === 0;
    $("more").disabled = page >= Math.ceil(shown.length/pageSize) - 1;
    $("pages").hidden = shown.length <= pageSize;
    $("pageCount").textContent = `${page + 1} / ${Math.ceil(shown.length / pageSize)}`;
    refresh();
  }

  function refresh() {
    const n = report.rows.length;
    const count = report.rows.filter(r => rowState(r) === "ready").length;
    const total = report.release.files.length;
    const arrived = report.release.files.filter(uploaded).length;
    $("boardTitle").textContent = tr(`${count} of ${n} targets covered`, `${count} / ${n} 个环境已有匹配文件`);
    $("position").textContent = hasTime() ? `${moment(times[index])}` :
      tr(`${total} files inspected`, `共检查 ${total} 个文件`);
    const states = report.rows.map(row=>style(rowState(row)));
    $("currentWheel").replaceChildren(ui.wheel(states,shown.length ? focus : -1,$("boardTitle").textContent));
    setPlayLabel();
    $("prev").disabled = index === 0;
    if (!$("matchStops").hidden) {
      $("earlier").disabled = index <= stops[0][0];
      $("later").disabled = index >= stops[stops.length-1][0];
      $("earlier").title = tr("Previous first match in the displayed targets","上一次有筛选范围内的环境首次匹配");
      $("later").title = tr("Next first match in the displayed targets","下一次有筛选范围内的环境首次匹配");
      for (const [i,mark] of [...$("notches").children].entries()) {
        mark.className = stops[i][0] < index ? "arrived" : stops[i][0] === index ? "here" : "";
      }
    }
    $("nextBtn").disabled = index === times.length - 1;
    $("reset").disabled = index === initial;
    $("end").disabled = index === times.length - 1;
    $("end").hidden = initial === times.length - 1;
    $("total").textContent = tr(`${arrived}/${total} files`, `${arrived}/${total} 文件`);
    $("elapsed").textContent = hasTime() ? duration(time() - start()) : "";
    $("scrub").value = String(index);
    $("scrub").setAttribute("aria-valuetext",$("position").textContent + ", " + $("total").textContent);
    document.querySelector(".board").style.setProperty("--x", (100 * index / Math.max(1,times.length-1)) + "%");
    [...$("lanes").children].forEach((b,i) => {
      const idx = shown[page * pageSize + i];
      const row = report.rows[idx];
      const s = rowState(row);
      b.setAttribute("aria-pressed",String(focus === idx));
      b.setAttribute("aria-label",row.target + " " + tr(...statuses[s]));
      b.className = "run lane " + style(s);
      b.tabIndex = idx===focus ? 0 : -1;
      b.setAttribute("aria-keyshortcuts","ArrowUp ArrowDown");
      const text = s === "ready" ? tr("Ready","已匹配") : s === "later" ? tr("Later","稍后") :
        s === "yanked" ? tr("Yanked","已撤回") : tr("Missing","缺失");
      b.querySelector(".status").replaceChildren(icon(glyph(s)), text);
    });
    $("copyEvidence").hidden = !shown.length;
    $("jump").hidden = !shown.length;
    if (shown.length) evidence();
    else $("evidence").replaceChildren(el("p",tr("Select a matching target to see file details.",
      "筛选到匹配的环境后即可查看文件详情。"),"empty"));
  }

  function hint(row, s) {
    if (s === "ready" && row.release.yanked)
      return tr("This is a tag match only. The snapshot marks this file as yanked.",
                "此文件标签匹配，但在当前快照中已撤回。这里只比较上传结构。");
    if (row.built && s !== "later" && s !== "yanked") {
      if (s !== "ready" && row.built.status === "ready")
        return tr("The build had a match. Check upload logs and the file differences below.",
                  "构建产物中有匹配文件。请核对上传日志和下方文件差异。");
      if (s !== "ready" && s !== "requires-python")
        return tr("The assembled build also lacks a match. Check build jobs and the artifact collection step.",
                  "本地收集的文件中也没有匹配项。请检查构建任务和产物汇总步骤。");
    }
    return tr(...follow[s]);
  }
  function evidence() {
    const row = report.rows[focus], m = row.release, s = rowState(row);
    const detail = $("evidence");
    const label = el("span",undefined,"flag " + style(s));
    label.append(icon(glyph(s)), tr(...statuses[s]));
    const [py,os] = shortLabel(row.target);
    const name = el("h2","Python " + py);
    name.id = "focusTitle";
    $("jump").querySelector("span").textContent = [py,os,tr(...statuses[s])].join(" · ");
    const selection = el("div",undefined,"selection");
    const heading = el("span",os);
    name.append(heading);
    selection.append(name,el("code",row.target),label);
    detail.replaceChildren(selection);
    const eligible = s === "ready" || s === "later";
    if (hasTime() && eligible) {
      selection.append(el("div",duration(stamp(m.uploaded) - start()),"delta"),
        el("small", tr("after the first file","距首个文件的时间")));
    }
    selection.append(el("p",hint(row,s),"note"));
    const facts = el("div",undefined,"facts");
    if (s === "later") {
      const jump = el("button",tr("Go to upload","跳到上传时刻"),"to-event");
      jump.append(icon("right"));
      jump.onclick = () => {
        const when=times.indexOf(m.uploaded);
        if (when<0) return;
        seek(when);
        $("scrub").focus();
      };
      if (times.includes(m.uploaded)) selection.append(jump);
    }
    function fact(key,value) {
      const code = el("code");
      const pieces = value.split(/(?<=[.-])/);
      pieces.forEach(part => code.append(part,el("wbr")));
      facts.append(el("strong",key),code);
    }
    if (m.filename) {
      if (m.higher_target) fact(tr("Same architecture matches at","同架构可匹配的较高版本"),m.higher_target);
      fact(eligible ? tr("First matching file","首个匹配文件") :
        tr("Rejected example from full set","完整快照中的未匹配示例"),m.filename);
      if (m.uploaded) facts.append(el("small",moment(m.uploaded)));
      if (m.requires_python) fact("Requires-Python",m.requires_python);
    }
    if (row.base) fact(tr("Baseline ","基线版本 ") + report.base.version,
        row.base.status === "ready" ? row.base.filename : tr(...statuses[row.base.status]));
    if (row.built) fact(tr("Assembled build","构建产物"),
        row.built.status === "ready" ? row.built.filename : tr(...statuses[row.built.status]));
    if (row.source === "wheel") facts.append(el("p",tr("This target came from an observed wheel tag.",
      "根据文件清单中的 wheel 标签自动补充此环境。"),"note"));
    if (facts.childNodes.length) detail.append(facts);
    $("copyEvidence").onclick = () => {
      const note = [`${report.release.project} ${report.release.version} / ${row.target}`];
      if (hasTime()) note.push(tr("Upload cutoff","上传截止时间") + " " + times[index]);
      note.push(tr(...statuses[s]));
      if (m.filename) note.push((eligible ? tr("Match","匹配") : tr("Rejected example","不匹配示例")) + "  " + m.filename);
      if (m.uploaded) note.push(m.uploaded);
      if (m.requires_python) note.push("Requires-Python " + m.requires_python);
      if (m.higher_target) note.push(tr("The full set matches ","完整快照匹配 ") + m.higher_target);
      if (row.base) note.push(report.base.version + "  " + tr(...statuses[row.base.status]));
      if (row.built) note.push(tr("Build","本地构建") + "  " + tr(...statuses[row.built.status]));
      if (report.include_yanked) note.push(tr("Includes currently yanked files.","含当前已撤回文件。"));
      note.push(tr("File evidence only. No install attempted.","仅检查文件信息，未尝试安装。"));
      if (hasTime()) note.push(urlFor(report.release));
      note.push($("versions").textContent);
      copy(note.join("\n"));
    };
  }

  function drawDecision() {
    const summary = report.summary;
    const original = report.preview ? tr("Browser preview","浏览器预览") : tr("Original check","原始检查");
    const result = tr(`${summary.covered}/${report.rows.length} covered`,`${summary.covered}/${report.rows.length} 个环境匹配`);
    const msg = el("span",result);
    if (!report.preview) {
      msg.append("  ·  ",el("b",summary.passed ? tr("Passed","通过") :
        summary.failures.map(k => tr(...failures[k])).join(zh ? "，" : ", ")));
      if (summary.passed) msg.querySelector("b").style.color = "var(--sea)";
    }
    if (report.base) msg.append(tr(`  ·  ${summary.lost} lost, ${summary.gained} gained vs ${report.base.version}`,
      `  ·  相比 ${report.base.version} 减少 ${summary.lost} 个，新增 ${summary.gained} 个`));
    if (report.cutoff) msg.append(tr("  ·  Through ","  ·  截至 ") + moment(report.cutoff));
    if (report.require_sdist || report.cutoff) msg.append(tr("  ·  Source archives ","  ·  源码包 ") + summary.sdists.length);
    if (report.include_yanked) msg.append(tr("  ·  Counts yanked files","  ·  含已撤回文件"));
    if (Array.isArray(report.equivalent_tags) && report.equivalent_tags.length) {
      const count = report.equivalent_tags.length;
      msg.append(tr(`  ·  Review ${count} groups with equivalent tags in the file list`,
                    `  ·  请在清单中核对 ${count} 组兼容标签相同的文件`));
    }
    if (Number.isSafeInteger(report.budget?.pending)) {
      const value = report.budget.pending.toLocaleString(zh ? "zh" : "en");
      msg.append(tr(`  ·  ${value} pending bytes`, `  ·  待上传 ${value} 字节`));
      if (Number.isSafeInteger(report.budget.remaining)) {
        const bytes = report.budget.remaining.toLocaleString(zh ? "zh" : "en");
        msg.append(tr(`  ·  ${bytes} bytes estimated remaining`, `  ·  预计剩余 ${bytes} 字节`));
      }
    }
    if (Object.hasOwn(sources,report.example)) {
      msg.append("  ·  ",link(sources[report.example],tr("Maintainer discussion","维护者讨论")));
    }
    $("decision").replaceChildren(el("strong",original),msg);
  }

  function drawFiles() {
    const files = report.release.files;
    const count = files.length;
    $("filesTitle").textContent = tr(`File inventory (${count})`,`完整文件清单（${count}）`);
    const body = $("artifacts");
    body.replaceChildren();
    if (Array.isArray(report.equivalent_tags) && report.equivalent_tags.length) {
      body.append(el("h3", tr("Same build tag, wheel tags and Python requirement", "构建编号、兼容标签与 Python 版本要求相同")));
      for (const g of report.equivalent_tags) {
        if (!Array.isArray(g?.filenames)) continue;
        const p = el("p",g.same_digest ? tr("Same digest", "摘要相同") : tr("Different digests", "摘要不同"));
        for (const name of g.filenames) p.append(el("br"),el("code",name));
        body.append(p);
      }
    }
    if (report.built) {
      body.append(el("h3",tr("Build compared with published files at check time","检查时刻的构建与发布文件差异")));
      if (!report.differences.length) body.append(el("p",tr("No differences found.","未发现差异。")));
      for (const d of report.differences) {
        const p = el("p",d.issues.join(" / ") + "  ");
        p.append(el("code",d.filename));
        for (const [label,digest] of [[tr("Build","构建"),d.expected_sha256],[tr("Release","发布"),d.actual_sha256]]) {
          if (digest) p.append(el("br"),label + "  ",el("code",digest));
        }
        body.append(p);
      }
    }
    const filter = el("input");
    filter.type = "search";
    filter.placeholder = tr("Filter filenames","搜索文件名");
    filter.setAttribute("aria-label",filter.placeholder);
    const table = el("table"), top = el("tr"), rows = el("tbody");
    top.append(el("th",tr("Upload (UTC)","上传 (UTC)")),el("th",tr("Filename and SHA-256","文件名和 SHA-256")),el("th","Python"));
    table.append(top,rows);
    function show() {
      rows.replaceChildren();
      const term = filter.value.toLowerCase();
      for (const f of files.filter(x => x.filename.toLowerCase().includes(term))) {
        const row = el("tr");
        const cell = el("td");
        cell.append(el("code",f.filename),el("br"),el("code",f.sha256));
        if (Number.isSafeInteger(f.size)) cell.append(el("br"),el("small", f.size.toLocaleString() + " B"));
        if (Array.isArray(report.budget?.oversized) && report.budget.oversized.includes(f.filename))
          cell.prepend(el("strong",tr("Over file limit ", "超出文件上限 ")));
        if (Array.isArray(report.budget?.conflicts) && report.budget.conflicts.includes(f.filename))
          cell.prepend(el("strong",tr("Filename conflict ", "文件名冲突 ")));
        if (f.yanked) cell.prepend(el("strong",tr("Yanked ","已撤回 ")));
        row.append(el("td",f.uploaded ? moment(f.uploaded).slice(0,19) : "—"),cell,el("td",f.requires_python || "—"));
        rows.append(row);
      }
      empty.hidden = !!rows.childElementCount;
      table.hidden = !rows.childElementCount;
    }
    const empty = el("p",tr("No files found. Try a shorter filename.","未找到文件，请缩短关键词再搜索。"),"empty");
    filter.oninput = show;
    body.append(filter,table,empty);
    show();
  }

  function drawMethod() {
    const body = $("method");
    const sentences = [
      tr("The slider follows distinct recorded upload events. A check time between uploads gets its own stop. The table and original result stay fixed.",
         "滑块按有记录的上传事件排列。两个事件之间的检查时刻会单独占一格。文件清单与原始判定保持不变。"),
      tr("The first matching wheel is the earliest file whose tags and Requires-Python allow the target. It may differ from an installer’s preferred file. A minor version uses patch zero.",
         "首个匹配文件按上传时间确定，须同时满足标签和 Requires-Python。安装器可能优先选择另一个文件。只写主次版本时，补丁号按 0 计算。"),
      tr("Snapshot yank flags apply at every point. Deleted files, older yank states, mirror lag and user installations cannot be inferred. Dependencies and binary contents are outside scope.",
         "所有时刻均沿用快照的撤回标记。无法推断已删除的文件、过去的撤回状态、镜像延迟或实际安装情况。未验证依赖与二进制内容。"),
    ];
    if (report.unrepresented.length) sentences.push(tr(
      `${report.unrepresented.length} reference wheels fall outside these targets. This sample cannot establish full release coverage.`,
      `有 ${report.unrepresented.length} 个参考 wheel 未被当前环境覆盖。结果仅适用于选定环境。`));
    if (report.preview) sentences.push(tr("Browser preview uses a fixed grid and a subset of Requires-Python. Confirm with the CLI before publishing.",
       "浏览器预览采用固定平台组合，支持部分 Requires-Python 语法。发布前请使用命令行复核。"));
    else sentences.push(tr("Gate policy","检查策略") + "  " + report.policy);
    body.replaceChildren(...sentences.map(s => el("p",s)));
    if (report.base && report.base.origin === "pypi") {
      body.append(link(urlFor(report.base),tr("Baseline metadata","基线版本元数据")));
    }
  }
  function drawInstructions() {
    const body = $("instructions");
    body.replaceChildren(el("p",tr(
      "Use Python 3.10 or later. The CLI reads metadata without installing the package under review.",
      "需要 Python 3.10 或以上版本。工具读取元数据，不安装被检查的包。")));
    function command(title, text) {
      const box = el("div",undefined,"command");
      const button = el("button");
      button.append(icon("copy"));
      button.setAttribute("aria-label", tr("Copy command","复制命令"));
      button.onclick = () => copy(text);
      box.append(el("code",text), button);
      body.append(el("h3",title),box);
    }
    const repo = "https://github.com/a842869143-source/wheelwindow";
    command(tr("Install from GitHub","从 GitHub 安装"),
      "python -m pip install " + repo + "/releases/download/v0.5.0/wheelwindow-0.5.0-py3-none-any.whl");
    if (Object.hasOwn(labels,report.example)) {
      command(tr("Replay offline","离线回放"),"wheelwindow demo " + report.example + " --html replay.html");
    }
    if (hasTime() && /^[A-Za-z0-9._-]+$/.test(report.release.project) && /^[a-zA-Z0-9.]+$/.test(report.release.version)) {
      const previous = report.base && /^[a-zA-Z0-9.]+$/.test(report.base.version) ?
        " --base pypi:" + report.release.project + "==" + report.base.version : "";
      command(tr("Check the current public files","检查当前公开文件"),
        "wheelwindow check pypi:" + report.release.project + "==" + report.release.version + previous + " --html report.html");
    }
    command(tr("Save your build receipt","保存本次构建清单"), "wheelwindow snapshot dist/ -o built.json");
    body.append(el("p",tr("Recheck the published version with --built built.json. Open a --json report here or share the standalone --html file.",
        "发布后用 --built built.json 核对。可在这里打开 --json 报告，或分享 --html 生成的独立网页。")),
        link(repo + (zh ? "/blob/main/README.zh-CN.md" : "#readme"),tr("Read the workflow guide","查看使用说明")));
  }

  // Imported reports are treated as data. No HTML, external URLs or code are taken from them.
  function validate(value) {
    const str = x => typeof x === "string" && x.length <= 1024;
    const validTime = x => x === null || (str(x) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/.test(x) && Number.isSafeInteger(stamp(x)));
    const release = r => r && str(r.project) && str(r.version) && Array.isArray(r.files) && r.files.length &&
        r.files.length <= 4096 && ["dist","pypi"].includes(r.origin) && r.files.every(f => f && str(f.filename) &&
        str(f.sha256) && validTime(f.uploaded) && (r.origin === "pypi") === !!f.uploaded);
    const match = m => m && Object.hasOwn(statuses,m.status) && validTime(m.uploaded);
    if (!(value && value.schema === "wheelwindow.report/v1" && release(value.release) &&
        (!value.base || release(value.base)) && (!value.built || release(value.built)) &&
        validTime(value.cutoff) && Array.isArray(value.rows) && value.rows.length && value.rows.length <= 256 &&
        value.rows.every(row => row && str(row.target) && row.target.includes("@") &&
          match(row.release) && (!row.base || match(row.base)) && (!row.built || match(row.built))) &&
        value.engine && value.summary && Array.isArray(value.summary.failures) &&
        value.summary.failures.every(k => Object.hasOwn(failures,k)) && Array.isArray(value.summary.sdists) &&
        Array.isArray(value.unrepresented) && Array.isArray(value.differences) &&
        value.differences.every(d => Array.isArray(d.issues) && str(d.filename)))) throw Error("invalid report");
    delete value.example;
    return value;
  }

  async function openFile(file) {
    if (!file) return;
    const previous = report;
    try {
      if (file.size > 24 * 1024 * 1024) throw Error("oversized");
      const obj = validate(JSON.parse(await file.text()));
      selectReport(obj);
      toast(tr("Opened locally","已在本地打开"));
    } catch {
      if (previous !== report) selectReport(previous);
      error(tr("Choose a WheelWindow --json report (up to 24 MiB). A build snapshot or raw PyPI JSON is not a report.",
               "请选择 --json 生成的 WheelWindow 报告（最大 24 MiB）。不支持直接导入构建清单或原始 PyPI JSON。"));
    }
  }

  $("jump").onclick = () => {
    $("inspectorTitle").focus({preventScroll:true});
    $("detail").scrollIntoView({block:"nearest"});
  };
  $("openBtn").onclick = () => {stop(); $("file").click();};
  $("file").onchange = () => {
    openFile($("file").files[0]);
    $("file").value = "";
  };
  document.addEventListener("dragover",event => event.preventDefault());
  document.addEventListener("drop",event => {
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  });
  $("export").onclick = () => {
    const blob = new Blob([JSON.stringify(report,null,2) + "\n"],{type:"application/json"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "wheelwindow-report.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),1500);
  };
  $("lang").onclick = () => {
    zh = !zh;
    if (location.protocol.startsWith("http")) {
      const url = new URL(location.href);
      url.searchParams.set("lang",zh ? "zh" : "en");
      history.replaceState(null,"",url);
    }
    draw();
  };
  $("guide").onclick = () => {stop(); $("how").showModal();};
  $("liveBtn").addEventListener("click",stop);
  $("copyEvidence").addEventListener("click",stop);
  $("scrub").addEventListener("pointerdown",stop);
  document.querySelectorAll("[data-close]").forEach(button => button.onclick = () => button.closest("dialog").close());
  $("scrub").oninput = () => seek(Number($("scrub").value));
  $("prev").onclick = () => seek(Math.max(0,index - 1));
  $("nextBtn").onclick = () => seek(Math.min(times.length - 1,index + 1));
  $("reset").onclick = () => seek(initial);
  $("end").onclick = () => seek(times.length - 1);
  $("back").onclick = () => {page--; focus = shown[page * pageSize]; drawLanes();};
  $("more").onclick = () => {page++; focus = shown[page * pageSize]; drawLanes();};
  $("casePicker").onchange = () => {
    const selected = reports.find(r => r.example === $("casePicker").value);
    if (selected) {
      if (location.protocol.startsWith("http")) history.replaceState(null,"","#" + selected.example);
      selectReport(selected);
    }
  };
  function filterRows() {
    const term = $("targetSearch").value.toLowerCase().trim();
    const group = $("group").value;
    shown = report.rows.map((_,i)=>i).filter(i=>{
      const r = report.rows[i];
      const name = r.target + " " + shortLabel(r.target).join(" ");
      return name.toLowerCase().includes(term) && (
        group === "all" || (group === "missing" ? r.release.status !== "ready" : r.change === group)
      );
    });
    page = 0;
    focus = shown[0] ?? 0;
    drawLanes();
  }
  $("targetSearch").oninput = filterRows;
  $("group").onchange = filterRows;
  window.addEventListener("hashchange",() => {
    const selected = reports.find(r=>r.example && r.example === location.hash.slice(1));
    if (selected || !location.hash) selectReport(selected || reports[0]);
  });

  /*LIVE*/
  selectReport(report);
})();
