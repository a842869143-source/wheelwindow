(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { projects, version, local, after } = JSON.parse($("payload").textContent);
  const names = Object.keys(projects);
  const query = new URLSearchParams(location.search),
    firstHash = location.hash;
  let preloading = !local && (query.get("compare") === "1" || firstHash.startsWith("#pypi?"));
  const lang = query.get("lang");
  let zh = lang ? lang === "zh" : navigator.language.startsWith("zh");
  const t = (en, cn) => (zh ? cn : en);
  const num = (n) => String(n).padStart(2, "0");
  const anchor = () => (names.includes(location.hash.slice(1)) ? location.hash.slice(1) : names[0]);
  let name = anchor(),
    example,
    row,
    col,
    timer,
    latest,
    live = false;
  const liveKey = "@current";
  let problemsOnly = false;
  let pair = null,
    choices,
    rows = [],
    columns = [];
  const validTime = (s) => s === "all" || (/^(0|[1-9]\d{0,9})$/.test(s) && Number(s) <= 3155760000);
  let cutoff = !local && validTime(query.get("after")) ? query.get("after") : String(after);
  let kind = "cli";
  const glyph = { ok: "check", late: "wait", gap: "gap", yanked: "yank" };
  const ui = toolsForPage(t, icon);
  const stateText = (state) =>
    ({
      ok: t("Matched", "已匹配"),
      late: t("Arrived later", "稍后上传"),
      gap: t("No match", "未匹配"),
      yanked: t("Yanked", "已撤回"),
    })[state];
  function el(type, value, style) {
    const node = document.createElement(type);
    if (value != null) node.textContent = value;
    if (style) node.className = style;
    return node;
  }
  function icon(id) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#" + id);
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
  }
  function label(target, showFloor = false) {
    if (target === "sdist") return [t("Source archive", "源码包"), "sdist"];
    const [py, platform] = target.split("@");
    if (py.startsWith("host-")) return [platform, py.slice(5)];
    const windows = { win_amd64: "Windows x64", win32: "Windows x86", win_arm64: "Windows ARM64" };
    const family = platform.startsWith("macosx") ? "macOS" : platform.startsWith("musl") ? "musl" : "Linux";
    const cpu = platform.replace(/^\w+?_\d+_\d+_/, "");
    const display = {
      x86_64: "x64",
      arm64: "ARM64",
      aarch64: "ARM64",
      armv7l: "ARMv7",
      riscv64: "RISC-V",
      i686: "x86",
    };
    const floor = (showFloor || local || live) && platform.match(/_(\d+)_(\d+)_/);
    const os = family === "Linux" && floor ? "glibc" : family;
    const system = floor ? os + " " + floor[1] + "." + floor[2] : os;
    return [windows[platform] || system + " " + (display[cpu] || cpu), py];
  }
  function duration(us, full = false) {
    const s = Math.floor(us / 1000000);
    if (full) return "+" + [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(num).join(":");
    if (s >= 360000) return Math.floor(s / 86400) + "d";
    if (s >= 3600) return Math.floor(s / 3600) + "h";
    if (s >= 60) return Math.floor(s / 60) + "m";
    return us && !s ? "<1s" : s + "s";
  }
  function exactDuration(us) {
    const fraction = String(us % 1e6).padStart(6, "0").replace(/0+$/, "");
    return duration(us, true) + (fraction ? "." + fraction : "");
  }
  function cell(i, j, data = example) {
    return releaseMatch(data, data.versions[j], i, cutoff);
  }
  function filterLibrary() {
    const term = $("filter").value.trim().toLowerCase();
    let count = 0;
    for (const b of $("projects").children) {
      b.hidden = ![b.value, projects[b.value].label].some((x) => x.toLowerCase().includes(term));
      if (!b.hidden) count++;
    }
    $("noResults").hidden = count !== 0;
    $("projectCount").textContent = term ? count + "/" + names.length : names.length;
  }
  function updateLibrary() {
    if (local) return;
    // Each column is the fraction of that project's targets met at the chosen cutoff.
    for (const b of $("projects").children) {
      const sample = projects[b.value];
      b.setAttribute("aria-pressed", String(!live && b.value === name));
      const chart = b.lastElementChild;
      const values = sample.versions.map(
        (_, j) => sample.targets.filter((_, i) => cell(i, j, sample).state === "ok").length
      );
      chart.replaceChildren(
        ...values.map((total) => {
          const bar = el("i");
          bar.style.height = (100 * total) / sample.targets.length + "%";
          bar.className = !total ? "zero" : total === sample.targets.length ? "full" : "partial";
          return bar;
        })
      );
      b.title =
        sample.label +
        " · " +
        t("Matches per release", "各版匹配数") +
        "  " +
        values.join(", ") +
        " / " +
        sample.targets.length;
    }
    filterLibrary();
  }
  function link() {
    const url = new URL(
      location.protocol.startsWith("http")
        ? location.href
        : "https://a842869143-source.github.io/wheelwindow/trials.html"
    );
    url.search = "";
    url.searchParams.set("lang", t("en", "zh"));
    if (cutoff !== "300") url.searchParams.set("after", cutoff);
    if (!pair && problemsOnly) url.searchParams.set("problems","1");
    if (!pair && $("versionFinder").open) url.searchParams.set("finder", "1");
    if (!$("analysis").hidden) url.searchParams.set("wait", "1");
    const addPair = (params) => {
      if (!pair) return;
      params.set("base", example.versions[pair.base]);
      params.set("head", example.versions[pair.head]);
      if ($("only").checked) params.set("changed", "1");
    };
    if (live) {
      const recipe = new URLSearchParams({
        name,
        versions: example.versions.join(","),
        targets: example.targets.filter((t) => t !== "sdist").join(","),
        source: example.sdist ? "1" : "0",
        v: example.versions[col],
        target: example.targets[row],
      });
      addPair(recipe);
      url.hash = "pypi?" + recipe;
      return url.href;
    }
    addPair(url.searchParams);
    url.searchParams.set("v", example.versions[col]);
    url.searchParams.set("target", example.targets[row]);
    url.hash = name;
    return url.href;
  }
  function showDetails() {
    showChoice();
    const { v, release, file, value, elapsed, state } = cell(row, col);
    const target = example.targets[row],
      [platform, py] = label(target);
    const flag = el("span", null, "flag " + state);
    flag.append(icon(glyph[state]), stateText(state) + (file ? "  " + exactDuration(elapsed) : ""));
    const summary = el("div", null, "selection"),
      detail = el("dl");
    summary.append(
      el("h3", platform + (target === "sdist" ? "" : " · " + py)),
      el("code", target, "target"),
      flag
    );
    if (state === "late") {
      const seconds = Math.ceil(elapsed / 1e6);
      const time = duration(seconds * 1e6, true);
      const controls = el("div", null, "neighbors");
      const check = el("button", t("Recheck at " + time, "按 " + time + " 复查"));
      check.id = "fileCutoff";
      check.title = t(
        "Use the earliest whole second that includes this file",
        "将等待时间设为能匹配该文件的最小整数秒"
      );
      check.append(icon("right"));
      check.onclick = () => {
        setTime(seconds);
        const active = $("matrix").querySelector('[aria-pressed="true"]');
        (active || $("showAll")).focus();
      };
      controls.append(check);
      summary.append(controls);
    }
    const states = example.targets.map((_, i) => cell(i, col).state);
    const count = states.filter((s) => s === "ok").length;
    const total = example.targets.length;
    const timing =
      cutoff === "all"
        ? t("in the full snapshot", "完整快照")
        : cutoff === "300"
          ? t("at +5 min", "上传 5 分钟后")
          : cutoff === "3600"
            ? t("at +1 hr", "上传 1 小时后")
            : t("at +" + cutoff + "s", "上传 " + cutoff + " 秒后");
    const report = t(
      v + " passes " + count + " of " + total + " checks " + timing + ".",
      v + " · " + timing + "，" + count + " / " + total + " 项匹配。"
    );
    const coverage = el("div", null, "coverage"),
      meta = el("div", null, "meta");
    const breakdown = [];
    for (const status of ["late", "gap", "yanked"]) {
      const n = states.filter((s) => s === status).length;
      if (n) {
        const caption = {
          late: t(n + " late", n + " 项稍后上传"),
          gap: t(n + " missing", n + " 项未匹配"),
          yanked: t(n + " yanked", n + " 项已撤回"),
        };
        breakdown.push(caption[status]);
      }
    }
    meta.append(
      el("strong", t("Release ", "版本 ") + v),
      el("span", timing),
      el("span", breakdown.length ? breakdown.join(t(", ", "，")) : t("All targets matched", "已全部匹配"))
    );
    coverage.append(ui.wheel(states, row, report), meta);
    const jump = $("jump");
    jump.querySelector("span").textContent = [
      v,
      platform,
      py === "sdist" ? "" : py,
      file ? stateText(state) + " " + duration(elapsed, true) : stateText(state),
    ]
      .filter(Boolean)
      .join(" · ");
    jump.hidden = false;
    function field(title, text, style) {
      detail.append(el("dt", title), el("dd", text, style));
    }
    if (file) {
      field(t("First matching file", "首次匹配的文件"), file, "filename");
      field(t("Uploaded · UTC", "上传时间 · UTC"), value.replace("T", " ").replace("Z", ""), "target");
    } else {
      const reasons = {
        platform: t(
          "No eligible wheel matches this platform and Python pair.",
          "没有符合该平台与 Python 组合的可用 wheel。"
        ),
        "requires-python": t("Requires-Python excludes this target.", "Requires-Python 限制不允许此版本。"),
        abi: t("The interpreter or ABI tags do not match.", "解释器或 ABI 标签不匹配。"),
        "missing-sdist": t("No eligible source archive is listed.", "未列出可用的源码包。"),
      };
      summary.append(
        el(
          "p",
          state === "yanked"
            ? t("The listed files are yanked for this check.", "此项检查排除了已撤回的文件。")
            : reasons[value] || t("No eligible wheel in the snapshot.", "快照中没有可用 wheel。")
        )
      );
      const other = (step) => {
        for (let j = col + step; j >= 0 && j < example.versions.length; j += step) {
          const data = cell(row, j);
          if (data.file) return data.v;
        }
        return null;
      };
      const nearby = [other(-1), other(1)].filter(Boolean);
      if (!pair && nearby.length) {
        const matches = el("dd", null, "neighbors");
        for (const neighbor of nearby) {
          const button = el("button", neighbor);
          button.append(icon("right"));
          button.onclick = () => choose(row, example.versions.indexOf(neighbor), true);
          matches.append(button);
        }
        detail.append(el("dt", t("Nearby matches", "相邻的匹配版本")), matches);
      }
    }
    if (pair) {
      const otherCol = col === pair.base ? pair.head : pair.base;
      const other = cell(row, otherCol),
        otherDetail = el("dd", null, "neighbors");
      const b = el("button", other.v + " · " + stateText(other.state));
      b.append(icon("right"));
      b.onclick = () => choose(row, otherCol, true);
      otherDetail.append(b);
      detail.append(el("dt", t("Other release", "另一版本")), otherDetail);
    }
    field(
      t("Full inventory", "完整清单"),
      t(release.files + " files", release.files + " 个文件") +
        (release.yanked ? t(" · " + release.yanked + " yanked", " · " + release.yanked + " 个已撤回") : "") +
        (release.equivalent
          ? t(
              " · " + release.equivalent + " equivalent tag groups",
              " · " + release.equivalent + " 组等价标签"
            )
          : "")
    );
    const match = release.matches?.[row];
    if (match?.higher_target)
      field(t("Match at a higher OS minimum", "更高的系统版本有匹配"), match.higher_target, "target");
    if (match?.requires_python && value === "requires-python")
      field("Requires-Python", match.requires_python, "target");
    $("evidence").replaceChildren(coverage, summary, detail);
    if (match?.tag) {
      const tags = el("details"),
        facts = el("dl");
      facts.append(el("dt", t("Matching tag", "匹配标签")), el("dd", match.tag, "target"));
      if (match.requires_python)
        facts.append(el("dt", "Requires-Python"), el("dd", match.requires_python, "target"));
      tags.append(el("summary", t("Why this wheel?", "为什么匹配这个 wheel？")), facts);
      $("evidence").append(tags);
    }
    $("pypi").href = "https://pypi.org/project/" + name + "/" + encodeURIComponent(v) + "/#files";
    $("saveSnapshot").hidden = !live;
    $("compareSnapshot").hidden = !live;
    $("exports").querySelector("summary span").textContent = live
      ? t("Files & export", "文件与导出")
      : t("Export", "导出");
    if (!local) {
      let replay = "delay";
      if (name === "cargo-xwin") replay = "repeat";
      if (name === "rapidfuzz") replay = v === "3.14.5" ? "recovery" : "partial";
      const playback = new URLSearchParams({ name, version: v, py: py === "sdist" ? "3.12" : py });
      if (target !== "sdist") playback.set("os", target.split("@")[1]);
      $("replay").href =
        "index.html?lang=" + t("en", "zh") + (live ? "&check=1#pypi?" + playback : "#" + replay);
      $("history").href = link();
      ui.linkFiles(live ? {project:name, version:v} : null);
      if (!preloading && location.protocol.startsWith("http")) history.replaceState(null, "", link());
    }
  }
  function choose(i, j, focus = false) {
    row = i;
    col = j;
    const table = $("matrix");
    const xIndex = columns.indexOf(col),
      yIndex = rows.indexOf(row);
    for (const [r, tr] of Array.from(table.rows).entries()) {
      if (r === 0) {
        Array.from(tr.cells).forEach((th, c) => th.classList.toggle("focused", c === xIndex + 1));
        continue;
      }
      tr.cells[0].classList.toggle("focused", r === yIndex + 1);
      for (const [c, button] of tr.querySelectorAll("button").entries()) {
        const on = r === yIndex + 1 && c === xIndex;
        button.tabIndex = on ? 0 : -1;
        button.setAttribute("aria-pressed", String(on));
      }
    }
    const active = table.querySelector('[aria-pressed="true"]');
    if (!active) return;
    const scroll = table.parentElement,
      sticky = table.rows[0].cells[0].offsetWidth;
    const x = active.getBoundingClientRect().left - scroll.getBoundingClientRect().left;
    if (x < sticky || x + active.offsetWidth > scroll.clientWidth) {
      scroll.scrollLeft += x - sticky - (scroll.clientWidth - sticky - active.offsetWidth) / 2;
    }
    const y = active.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
    if (y < table.tHead.offsetHeight || y + active.offsetHeight > scroll.clientHeight) {
      scroll.scrollTop += y - scroll.clientHeight / 2;
    }
    if (focus) {
      active.focus({ preventScroll: true });
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    showDetails();
  }
  function scrollHint() {
    const area = $("matrix").parentElement;
    $("hint").hidden = area.scrollWidth <= area.clientWidth + 1;
  }
  const finder = $("versionFinder");
  finder.open = query.get("finder") === "1";
  finder.ontoggle = () => {
    if (local || pair || preloading || document.querySelector("dialog[open]")) return;
    $("history").href = link();
    if (location.protocol.startsWith("http")) history.replaceState(null, "", link());
  };
  finder.onkeydown = (event) => {
    if (event.key !== "Escape" || event.target.tagName === "SELECT") return;
    finder.open = false;
    finder.querySelector("summary").focus();
  };
  function inspectChoice(i, j, focus = true) {
    if (rows.includes(i)) return choose(i, j, focus);
    // A user can select a clean row while the matrix shows problems only.
    problemsOnly = false;
    row = i;
    col = j;
    drawGrid();
    if (focus) choose(i, j, true);
  }
  $("finderTarget").onchange = (event) => inspectChoice(Number(event.target.value), col, false);

  function showChoice() {
    finder.hidden = !!pair || !rows.length;
    if (finder.hidden) return;
    const target = example.targets[row], item = choices.targets[target], common = choices.common;
    const none = t("None", "无");
    const [platform, py] = label(target, true);
    $("finderLabel").textContent = platform + (target === "sdist" ? "" : " · Py " + py);
    $("finderLatest").textContent = item.latest || none;
    $("finderCommon").textContent = common.latest || none;
    finder.classList.toggle("single-target", example.targets.length === 1);
    $("finderTarget").value = String(row);
    $("finderTotal").textContent = t("All " + example.targets.length + " targets", "全部 " + example.targets.length + " 项");
    const timing = item.latest === item.latest_all_uploads && common.latest === common.latest_all_uploads;
    $("finderCutoff").textContent = cutoff === "all"
      ? t("All uploads", "全部上传")
      : t("By +" + cutoff + "s", "等待 " + cutoff + " 秒");
    $("finderFull").textContent = timing ? t("Matched after", "匹配耗时") : t("All uploads", "全部上传");
    finder.classList.toggle("show-time", timing);

    function jump(v, context, i = row) {
      const j = example.versions.indexOf(v);
      const state = cell(i, j).state;
      const b = el("button", null, state);
      b.append(icon(glyph[state]), el("span", v));
      b.title = [context, v, example.targets[i], stateText(state)].join(" · ");
      b.setAttribute("aria-label", b.title);
      b.onclick = () => inspectChoice(i, j);
      return b;
    }
    // For a common match, show the row whose upload completed that version.
    function latest(id, v, all, time) {
      if (time) time.textContent = "—";
      if (!v) return $(id).replaceChildren(none);
      const j = example.versions.indexOf(v);
      let i = row;
      if (all) {
        const elapsed = example.targets.map((_, k) => cell(k, j).elapsed);
        i = elapsed.indexOf(Math.max(...elapsed));
      }
      const context = all ? t("Last target to match", "最后匹配的目标") : t("Latest match", "最新匹配");
      const limit = time ? $("finderCutoff").textContent : $("finderFull").textContent;
      $(id).replaceChildren(jump(v, context + " · " + limit, i));
      if (time) {
        const [whole, fraction] = exactDuration(cell(i, j).elapsed).split(".");
        time.textContent = whole;
        if (fraction) time.append(el("wbr"), el("span", "." + fraction));
      }
    }
    latest("targetBy", item.latest, false, $("targetTime"));
    latest("commonBy", common.latest, true, $("commonTime"));
    if (!timing) {
      latest("targetFull", item.latest_all_uploads, false);
      latest("commonFull", common.latest_all_uploads, true);
    }

    const gaps = $("finderGaps"), gap = item.last_gap;
    gaps.replaceChildren();
    if (gap) {
      const rail = el("div", null, "finder-rail");
      const step = (v, caption, kind) => {
        if (!v) return;
        const stop = el("div", null, kind);
        stop.append(el("span", caption), jump(v, caption));
        rail.append(stop);
      };
      step(gap.previous_match, t("Previous match", "此前匹配"), "previous");
      step(gap.first, gap.count > 1 ? t("First gap", "缺口起点") : t("No match", "未匹配"), "first-gap");
      if (gap.count > 1) step(gap.last, t("Last gap", "缺口末版"), "last-gap");
      step(gap.recovered_at, gap.previous_match ? t("Returned", "恢复匹配") : t("First match", "首次匹配"), "return");
      const message = gap.count === choices.versions.length
        ? t("No match in any selected version", "所选版本均未匹配")
        : t("Most recent gap · " + gap.count + (gap.count === 1 ? " release" : " releases"), "最近一次缺口涉及 " + gap.count + " 个所选版本");
      gaps.append(el("h3", message), rail);
    } else if (!item.yanked.length) {
      gaps.append(el("p", t("A matching file appears in every selected version.", "每个所选版本均有匹配文件。")));
    }
    const exceptions = $("finderExceptions");
    exceptions.replaceChildren();
    for (const kind of ["late", "yanked"]) {
      if (!item[kind].length) continue;
      const line = el("div"), caption = stateText(kind);
      line.append(el("span", caption), ...item[kind].map((v) => jump(v, caption)));
      exceptions.append(line);
    }
  }
  function difference(i) {
    const a = cell(i, pair.base),
      b = cell(i, pair.head);
    if (!!a.file !== !!b.file) return b.file ? "gained" : "lost";
    if (a.file) return a.state === b.state ? "same" : b.state === "ok" ? "early" : "late";
    return a.value === b.value && a.state === b.state ? "same" : "reason";
  }
  const deltaText = (key) =>
    ({
      gained: t("Gained", "新增匹配"),
      lost: t("Lost", "失去匹配"),
      early: t("Now on time", "提前到达"),
      late: t("Now late", "较晚到达"),
      same: t("Unchanged", "状态相同"),
      reason: t("New reason", "原因变化"),
    })[key];
  function suggestedBase(head) {
    for (let j = head - 1; j >= 0; j--) {
      if (example.releases[example.versions[j]].cells.every(([file]) => file)) return j;
    }
    return Math.max(0, head - 1);
  }
  function changePair(base, head) {
    pair = { base, head };
    col = head;
    const first = example.targets.findIndex((_, i) => difference(i) !== "same");
    if (first >= 0) row = first;
    drawGrid();
  }
  function drawPair() {
    $("pair").hidden = $("pairNote").hidden = !pair;
    $("overview").setAttribute("aria-pressed", String(!pair));
    $("changes").setAttribute("aria-pressed", String(!!pair));
    $("changes").hidden = example.versions.length < 2;
    $("matrix").classList.toggle("pair", !!pair);
    $("boardTitle").classList.toggle("paired", !!pair);
    const indexes = example.targets.map((_, i) => i);
    const all = example.versions.map((_, j) => j);
    $("problemRows").hidden = !!pair;
    if (!pair) {
      const incomplete = indexes.filter((i) => all.some((j) => cell(i,j).state !== "ok"));
      const filter = $("problemRows");
      filter.setAttribute("aria-pressed",String(problemsOnly));
      filter.disabled = !incomplete.length && !problemsOnly;
      filter.querySelector("span").textContent = problemsOnly ?
        t("Show all " + indexes.length + " rows","显示全部 " + indexes.length + " 行") :
        t("Gaps & delays (" + incomplete.length + ")","缺口和延迟（" + incomplete.length + "）");
      filter.title = t("Show rows with a late, missing or yanked file at this cutoff. Totals and exports include every target.",
        "只显示当前等待时间内有延迟、缺失或撤回的行。统计和导出仍包含全部环境。");
      rows = problemsOnly ? incomplete : indexes;
      columns = all;
      if (rows.length && !rows.includes(row)) {
        row = rows[0];
        col = columns.find(j => cell(row,j).state !== "ok") ?? col;
      }
      return;
    }
    columns = [pair.base, pair.head];
    const changed = indexes.filter((i) => difference(i) !== "same");
    rows = $("only").checked ? changed : indexes;
    if (!rows.includes(row) && rows.length) row = rows[0];
    if (!columns.includes(col)) col = pair.head;
    for (const [id, selected] of [
      ["beforeVersion", pair.base],
      ["afterVersion", pair.head],
    ]) {
      $(id).replaceChildren(...example.versions.map((v, i) => new Option(v, String(i))));
      $(id).value = String(selected);
    }
    $("swapVersions").title = t("Swap versions", "交换版本");
    $("swapVersions").setAttribute("aria-label", $("swapVersions").title);
    const tally = { gained: 0, lost: 0, late: 0, early: 0, reason: 0 };
    for (const i of changed) tally[difference(i)]++;
    const verdict = $("verdict");
    verdict.replaceChildren();
    const entry = (kind, caption) => {
      const mark = el("span", null, kind);
      mark.append(icon(glyph[kind]), caption);
      verdict.append(mark);
    };
    if (tally.lost) entry("gap", t(tally.lost + " lost", "失去 " + tally.lost + " 项"));
    if (tally.gained) entry("ok", t(tally.gained + " gained", "新增 " + tally.gained + " 项"));
    const timing = tally.early + tally.late;
    if (timing) entry("late", t(timing + " timing", "时间变化 " + timing + " 项"));
    if (tally.reason) entry("yanked", t(tally.reason + " new reasons", "原因变化 " + tally.reason + " 项"));
    if (changed.length < indexes.length) {
      const n = indexes.length - changed.length;
      verdict.append(el("span", t(n + " unchanged", n + " 项状态相同"), "same"));
    }
    $("insights").title = t("Set a custom wait in seconds", "自定义等待秒数");
    $("nextTime").hidden = true;
  }
  function changeFilter() {
    drawGrid();
    if (!rows.length) $("showAll").focus({ preventScroll: true });
  }
  $("only").onchange = changeFilter;
  $("problemRows").onclick = () => {
    problemsOnly = !problemsOnly;
    if (problemsOnly && cell(row,col).state === "ok") {
      const first = example.targets.findIndex((_,i) => cell(i,col).state !== "ok");
      if (first >= 0) row = first;
      else col = example.versions.findIndex((_,j) => cell(row,j).state !== "ok");
      if (col < 0) col = 0;
    }
    changeFilter();
  };
  $("showAll").onclick = () => {
    $("only").checked = false;
    if (!pair) problemsOnly = false;
    changeFilter();
    $(pair ? "only" : "problemRows").focus({ preventScroll: true });
  };
  $("overview").onclick = () => {
    if (!pair) return;
    pair = null;
    toggleAnalysis(false);
    drawGrid();
  };
  $("changes").onclick = () => {
    if (pair || example.versions.length < 2) return;
    toggleAnalysis(false);
    const head = Math.max(1, col);
    $("only").checked = false;
    changePair(suggestedBase(head), head);
  };
  $("swapVersions").onclick = () => changePair(pair.head, pair.base);
  $("beforeVersion").onchange = () => {
    const base = Number($("beforeVersion").value);
    changePair(base, base === pair.head ? pair.base : pair.head);
  };
  $("afterVersion").onchange = () => {
    const head = Number($("afterVersion").value);
    changePair(head === pair.base ? pair.head : pair.base, head);
  };
  function setTime(value, version) {
    cutoff = String(value);
    if (version) {
      col = example.versions.indexOf(version);
      const cells = example.targets.map((_, i) => cell(i, col));
      const last = Math.max(...cells.map((x) => x.elapsed));
      row = cells.findIndex((c) => c.elapsed === last);
    }
    drawGrid();
    snippets();
  }
  function toggleAnalysis(expand, edit = false) {
    $("analysis").hidden = !expand;
    for (const id of ["custom", "insights"]) $(id).setAttribute("aria-expanded", String(expand));
    if (expand && edit) {
      $("afterInput").focus();
      $("afterInput").select();
    }
  }
  function drawReadiness() {
    const stats = releaseReadiness(example, cutoff),
      total = example.versions.length;
    const next = cutoff !== "all" && stats.milestones.find((s) => s.after > Number(cutoff));
    const custom = $("custom"),
      input = $("afterInput");
    const manual = !document.querySelector('[data-time="' + cutoff + '"]');
    input.value = cutoff === "all" ? (stats.milestones.at(-1)?.after ?? after) : cutoff;
    input.setAttribute("aria-label", t("Seconds after first upload", "距首个文件上传的秒数"));
    custom.querySelector("span").hidden = !manual;
    custom.querySelector("span").textContent = manual ? "+" + cutoff + "s" : "";
    custom.setAttribute("aria-pressed", String(manual));
    custom.title = t("Set a custom wait in seconds", "自定义等待秒数");
    custom.setAttribute("aria-label", custom.title + (manual ? " +" + cutoff + "s" : ""));
    const verdict = $("verdict");
    verdict.replaceChildren();
    function mark(kind, text) {
      const entry = el("span", null, kind);
      entry.append(icon(glyph[kind]), text);
      verdict.append(entry);
    }
    const done = stats.ready + "/" + total;
    mark("ok", t(done + " ready", done + " 版已齐"));
    if (stats.late) mark("late", t(stats.late + " later", stats.late + " 版稍后补齐"));
    if (stats.gap) mark("gap", t(stats.gap + " incomplete", stats.gap + " 版有缺口"));
    if (stats.yanked) mark("yanked", t(stats.yanked + " yanked", stats.yanked + " 版已撤回"));
    $("insights").title = t("Inspect completion times and recurring gaps", "查看各版配齐时间与重复缺口");
    const shortcut = $("nextTime");
    shortcut.hidden = !next;
    if (next) {
      shortcut.replaceChildren(t("Next at ", "等到 ") + duration(next.after * 1e6, true), icon("right"));
      shortcut.title =
        t("Try +" + next.after + "s to include ", "尝试等待 " + next.after + " 秒，可配齐 ") +
        next.versions.join(", ");
      shortcut.onclick = () => {
        setTime(next.after, next.versions[0]);
        $("custom").focus({ preventScroll: true });
      };
    }
    const chart = $("milestones");
    chart.replaceChildren();
    let previous = 0;
    for (const step of stats.milestones) {
      const b = el("button"),
        plot = el("span", null, "bar-track");
      const reached = cutoff === "all" || step.after <= Number(cutoff);
      b.classList.toggle("reached", reached);
      const past = el("i"),
        more = el("b");
      past.style.width = (100 * previous) / total + "%";
      more.style.width = (100 * (step.complete - previous)) / total + "%";
      plot.append(past, more);
      plot.setAttribute("aria-hidden", "true");
      b.append(
        el("time", duration(step.after * 1e6, true)),
        plot,
        el("strong", step.complete + "/" + total),
        el("span", step.versions.join(", "), "step-versions")
      );
      b.title = t("Set cutoff at ", "将等待时间设为 ") + step.after + t(" seconds", " 秒");
      b.onclick = () => {
        setTime(step.after, step.versions[0]);
        $("milestones").children[stepIndex].focus({ preventScroll: true });
      };
      const stepIndex = chart.childElementCount;
      chart.append(b);
      previous = step.complete;
    }
    $("analysisNote").textContent = chart.childElementCount
      ? t(
          "Select a row to use the first whole second that covers those releases. The matrix shows elapsed times rounded down.",
          "点选一行，按新增版本配齐所需的最小整数秒检查。矩阵内的耗时向下取整。"
        )
      : t(
          "No release meets every requirement in this snapshot, even with all uploads.",
          "即使计入所有上传，本次快照中也没有版本能满足全部要求。"
        );
    const gaps = $("repeatGaps");
    gaps.replaceChildren();
    const repeated = Object.entries(stats.recurring_gaps);
    if (repeated.length) {
      gaps.append(el("h3", t("Recurring gaps", "重复缺失的环境")));
      const list = el("div", null, "gap-list");
      for (const [target, versions] of repeated) {
        const line = el("div"),
          items = el("span");
        for (const v of versions) {
          const b = el("button", v);
          b.title = target + " · " + v;
          b.onclick = () => choose(example.targets.indexOf(target), example.versions.indexOf(v), true);
          items.append(b);
        }
        line.append(el("code", target), items);
        list.append(line);
      }
      gaps.append(
        list,
        el(
          "p",
          t(
            "No match in at least two full releases. Yanked matches are excluded.",
            "完整快照中至少两次没有匹配，已排除撤回的匹配。"
          )
        )
      );
    }
  }
  function toggleWait(edit) {
    toggleAnalysis($("analysis").hidden, edit);
    if (!local && location.protocol.startsWith("http")) history.replaceState(null, "", link());
  }
  $("custom").onclick = () => toggleWait(true);
  $("insights").onclick = () => toggleWait(false);
  $("customForm").onsubmit = (event) => {
    event.preventDefault();
    if ($("afterInput").checkValidity()) setTime($("afterInput").valueAsNumber);
  };
  $("analysis").onkeydown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      toggleAnalysis(false);
      $("custom").focus();
    }
  };
  function drawGrid() {
    choices = versionChoice(example, cutoff);
    $("finderTarget").setAttribute("aria-label", t("Choose a target", "选择目标"));
    $("finderTarget").replaceChildren(...example.targets.map((key, i) => new Option(key, String(i))));
    drawReadiness();
    drawPair();
    $("analysisTitle").textContent = pair
      ? t("Custom wait", "自定义等待")
      : t("Time to full coverage", "等多久能配齐");
    for (const id of ["milestones", "analysisNote", "repeatGaps"]) $(id).hidden = !!pair;
    $("noChanges").hidden = !!rows.length;
    $("noChanges").querySelector("p").textContent = pair ?
      t("No status changes for these targets at this cutoff.","这些环境在当前时间点没有状态变化。") :
      t("Every target has a match by this time.","所有环境在此时均已匹配。");
    $("help").textContent = !pair && problemsOnly ?
      t(rows.length + " rows shown. Totals and exports include all targets.", "显示 " + rows.length + " 行，统计和导出包含全部环境。") :
      t("Select a cell for details","点选单元格查看依据");
    document.querySelector(".workspace").classList.toggle("empty", !rows.length);
    document
      .querySelectorAll("[data-time]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.time === cutoff)));
    updateLibrary();
    const table = $("matrix");
    table.replaceChildren();
    const versions = example.versions,
      targets = example.targets;
    table.style.setProperty("--cols", columns.length);
    table.classList.toggle("many", live || local);
    const groups = (live || local) && new Set(targets.map((x) => x.split("@")[0])).size > 1;
    table.classList.toggle("groups", groups);
    const head = table.createTHead().insertRow();
    const first = el("th"),
      labels = el("span", t("Platform", "平台"));
    labels.append(el("small", "Python"));
    first.append(labels);
    first.scope = "col";
    head.append(first);
    for (const j of columns) {
      const v = versions[j];
      const th = el("th", v);
      th.scope = "col";
      const states = targets.map((_, i) => cell(i, j).state);
      const parts = el("span", null, "mix");
      parts.setAttribute("aria-hidden", "true");
      const counts = [];
      for (const kind of ["ok", "late", "gap", "yanked"]) {
        const n = states.filter((s) => s === kind).length;
        if (!n) continue;
        counts.push(n + " " + stateText(kind));
        const slice = el("i", null, kind);
        slice.style.flexGrow = n;
        parts.append(slice);
      }
      th.title = counts.join(" · ");
      const count = states.filter((s) => s === "ok").length;
      th.append(el("small", count + " / " + targets.length), parts);
      head.append(th);
    }
    if (pair) {
      const delta = el("th", t("Change", "变化"), "delta");
      delta.scope = "col";
      head.append(delta);
    }
    const body = table.createTBody();
    let yanked = false;
    for (const [rIndex, i] of rows.entries()) {
      const target = targets[i];
      const tr = body.insertRow(),
        th = el("th");
      const [platform, py] = label(target);
      if (groups && rIndex > 0 && py !== label(targets[rows[rIndex - 1]])[1]) tr.classList.add("group");
      const text = el("span", platform);
      text.append(el("small", py));
      th.append(text);
      th.title = target;
      th.scope = "row";
      tr.append(th);
      for (const [cIndex, j] of columns.entries()) {
        const v = versions[j];
        const { state, file, elapsed } = cell(i, j);
        yanked ||= state === "yanked";
        const button = el("button", null, state);
        button.append(icon(glyph[state]));
        if (file) button.append(el("span", duration(elapsed)));
        button.title = [v, target, stateText(state), file && exactDuration(elapsed)]
          .filter(Boolean)
          .join(" · ");
        button.setAttribute("aria-label", button.title);
        button.onclick = () => choose(i, j);
        button.onkeydown = (event) => {
          const shift = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[
            event.key
          ];
          if (!shift) return;
          event.preventDefault();
          const r = rIndex + shift[0],
            c = cIndex + shift[1];
          if (r >= 0 && r < rows.length && c >= 0 && c < columns.length) choose(rows[r], columns[c], true);
        };
        tr.insertCell().append(button);
      }
      if (pair) {
        const key = difference(i),
          delta = tr.insertCell();
        delta.className = "delta " + key;
        delta.textContent = deltaText(key);
      }
    }
    $("yankKey").hidden = !yanked;
    if (rows.length) choose(row, col);
    else showDetails();
    scrollHint();
  }
  const home = "https://github.com/a842869143-source/wheelwindow";
  function snippets() {
    if (local) return;
    document
      .querySelectorAll("[data-kind]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
    const targets = example.targets.filter((s) => s !== "sdist");
    const filename = name + ".txt";
    const list =
      "# wheelwindow-project: " +
      name +
      (live
        ? "\n# Review these targets before enforcing them.\n" +
          (example.sdist ? "# Check source archives with --require-sdist.\n" : "")
        : "\n# Review these sample targets before enforcing them. This is not an upstream policy.\n" +
          (example.sdist ? "# The study also uses --require-sdist.\n" : "")) +
      targets.join("\n") +
      "\n";
    $("downloadList").download = filename;
    $("downloadList").href = "data:text/plain;charset=utf-8," + encodeURIComponent(list);
    $("downloadList").querySelector("span").textContent = filename;
    if (kind === "cli") {
      let after = cutoff;
      if (cutoff === "all") {
        const delays = example.versions.flatMap((_, j) =>
          example.targets.map((_, i) => cell(i, j).elapsed || 0)
        );
        after = String(Math.ceil(Math.max(...delays) / 1e6));
      }
      $("code").textContent =
        "wheelwindow history pypi:" +
        name +
        " --versions " +
        example.versions.join(" ") +
        " --targets " +
        filename +
        " --after " +
        after +
        (example.sdist ? " --require-sdist" : "") +
        " --html " +
        name +
        "-history.html";
      $("note").textContent =
        t(
          "Save " +
            filename +
            " in the working directory. The CLI builds a standalone comparison from live PyPI records, which may change. ",
          "请将 " +
            filename +
            " 保存到工作目录。命令行会根据实时 PyPI 数据生成独立对照页，结果可能随时间变化。"
        ) +
        (cutoff === "all"
          ? t(
              "The cutoff includes every matched upload shown here.",
              "命令中的截止时间已包含此处所有匹配的上传。"
            )
          : "");
      $("more").href = home + (zh ? "/blob/main/README.zh-CN.md" : "") + "#quickstart";
      $("more").querySelector("span").textContent = t("Install", "安装");
    } else {
      $("code").textContent =
        "- uses: a842869143-source/wheelwindow@v" +
        version +
        "\n  with:\n    mode: warn\n    source: dist/\n    targets-file: " +
        filename +
        (example.sdist ? "\n    require-sdist: 'true'" : "");
      $("note").textContent = t(
        "Save " +
          filename +
          " in the repository. Run after gathering a complete dist/ in a read-only job. Policy violations warn. Setup and input errors still fail.",
        "将 " +
          filename +
          " 保存到仓库。汇总完整的 dist/ 后，在只读任务里运行。检查不通过时给出警告，配置和输入错误仍会失败。"
      );
      $("more").href = home + "/blob/main/docs/action.md";
      $("more").querySelector("span").textContent = t("Action guide", "接入说明");
    }
  }
  function render() {
    const current = names.indexOf(name);
    document.documentElement.lang = t("en", "zh-CN");
    document.title = example.label + t(" · Release history", " · 版本对比") + " • WheelWindow";
    document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = t(...e.dataset.t.split("|"))));
    ui.update();
    $("filter").placeholder = t("Filter projects", "筛选项目");
    $("filter").setAttribute("aria-label", $("filter").placeholder);
    $("filter").setAttribute("aria-keyshortcuts", "/");
    $("text").setAttribute("aria-label", t("Text to copy", "待复制的内容"));
    $("extent").textContent =
      t(example.versions.length + " releases", example.versions.length + " 个版本") +
      "  ·  " +
      t(example.targets.length + " targets", example.targets.length + " 项检查");
    $("editQuery").hidden = !live;
    $("copySetup").hidden = local;
    $("copySetup").querySelector("span").textContent = t(
      live ? "Copy setup link" : "Copy link",
      live ? "复制配置链接" : "复制链接"
    );
    $("share")
      .querySelector("span")
      ?.replaceChildren(t(live ? "Copy setup" : "Copy link", live ? "复制配置链接" : "复制链接"));
    $("count").hidden = live;
    $("liveProject")?.setAttribute("aria-pressed", String(live));
    $("liveProject")?.setAttribute("title", t("Last PyPI comparison", "上次的 PyPI 对比"));
    $("issue").hidden = live;
    $("name").textContent = example.label;
    $("name").title = example.label;
    document.querySelector(".switcher").classList.toggle("long-name", example.label.length > 25);
    $("count").textContent = num(current + 1) + " / " + num(names.length);
    $("project").value = live ? liveKey : name;
    $("project").setAttribute("aria-label", t("Choose a project", "选择项目"));
    $("prev").setAttribute("aria-label", t("Previous project", "上一个项目"));
    $("next").setAttribute("aria-label", t("Next project", "下一个项目"));
    for (const id of ["next", "prev"]) $(id).title = $(id).getAttribute("aria-label");
    $("cutoffs").setAttribute("aria-label", t("Time since first file", "距首个文件上传的时间"));
    $("snippets").setAttribute("aria-label", t("Command format", "命令格式"));
    if (local) {
      $("headline").textContent = name;
      $("intro").textContent = t(
        "Compare " +
          example.targets.length +
          " requirements across " +
          example.versions.length +
          " releases. Select a cell to inspect the first eligible file or copy the finding.",
        "按同一份清单对比 " +
          example.versions.length +
          " 个版本的 " +
          example.targets.length +
          " 项要求。点选单元格可查看首次匹配的文件或复制检查结果。"
      );
      $("scope").textContent = t(
        "Each column starts at its first listed upload. Matrix times round down. Current yank flags apply. A match does not establish installability.",
        "每列从该版本首个现存文件起算，矩阵里的耗时向下取整，按快照中的撤回标记判断。匹配文件仍需实际安装测试。"
      );
      if (example.skipped)
        $("scope").textContent +=
          t(" Skipped " + example.skipped + " index filenames.", " 已跳过索引中的 " + example.skipped + " 个文件名。");
      $("share").replaceChildren(icon("copy"), t("Copy", "复制"));
    } else if (live) {
      $("intro").hidden = true;
      $("workflow").hidden = true;
      $("headline").textContent =
        t("PyPI · Checked ", "PyPI · 查询于 ") +
        example.readAt +
        t(" UTC · Edit the targets to compare again.", " UTC · 可修改环境并重新对比。");
      $("caseBody").textContent = t(
        "Keep the same target list when you check the next release.",
        "下次发版时仍可复用这份环境清单。"
      );
      $("why").textContent = t(
        "The setup link opens a prefilled form. New lookups can change as files arrive or are yanked. Save a snapshot to keep one version’s file evidence.",
        "配置链接会打开填好的表单。补传或撤回文件会改变查询结果，可导出所选版本的快照留存依据。"
      );
      $("scope").textContent = t(
        "Each release starts at its first listed file. Matrix times round down. Current yank flags apply. Installation and runtime behavior are untested.",
        "网页预览按各版本首个现存文件起算，矩阵里的耗时向下取整。按当前撤回标记判断，未做安装或运行测试。"
      );
      if (example.skipped)
        $("scope").textContent +=
          t(" Skipped " + example.skipped + " index filenames.", " 已跳过索引中的 " + example.skipped + " 个文件名。");
    } else {
      $("headline").textContent = t(...example.title);
      $("caseBody").textContent = t(...example.body);
      $("intro").hidden = true;
      $("why").textContent = t(...example.why);
      $("issue").href = example.issue;
      $("workflow").hidden = !example.workflow;
      if (example.workflow) $("workflow").href = example.workflow;
    }
    const total = Object.values(projects).reduce((n, e) => n + e.versions.length, 0);
    $("edition").textContent =
      "WheelWindow " +
      version +
      (local
        ? t(" · Offline history", " · 离线对照")
        : t(
            " · " + names.length + " projects · " + total + " releases",
            " · " + names.length + " 个项目 · " + total + " 个版本"
          ));
    drawGrid();
    snippets();
  }
  function open(key, v, target, settings = {}) {
    pair = null;
    problemsOnly = !!settings.problems;
    toggleAnalysis(false);
    $("only").checked = false;
    live = key === liveKey && !!latest;
    name = live ? latest.project : key;
    if ($("filter").value) {
      const destination = [...$("projects").children].find((b) => b.value === name);
      if (destination?.hidden) $("filter").value = "";
    }
    example = live ? latest : projects[key];
    col = example.versions.indexOf(v);
    if (col < 0) col = example.versions.indexOf(example.focus);
    row = example.targets.indexOf(target);
    const base = example.versions.indexOf(settings.base),
      head = example.versions.indexOf(settings.head);
    if (base >= 0 && head >= 0 && base !== head) {
      pair = { base, head };
      $("only").checked = !!settings.changed;
      if (v !== example.versions[base]) col = head;
      if (row < 0) row = example.targets.findIndex((_, i) => difference(i) !== "same");
    }
    if (row < 0)
      row = Math.max(
        0,
        example.targets.findIndex((_, i) => cell(i, col).state !== "ok")
      );
    if (settings.wait) toggleAnalysis(true);
    render();
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      $("toast").textContent = t("Copied", "已复制");
      $("toast").hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => ($("toast").hidden = true), 1800);
    } catch {
      $("text").value = text;
      $("fallback").showModal();
      $("text").select();
    }
  }
  function choiceMarkdown(point) {
    const none = t("None", "无"), common = choices.common;
    const lines = [
      "",
      t("#### Latest matches in selected versions", "#### 所选版本中的最新匹配"),
      "",
      t("| Target | By cutoff | All uploads | Last gap | Late | Yanked |", "| 目标 | 截止时 | 全部上传 | 最近一次缺口 | 晚到 | 撤回 |"),
      "|---|---|---|---|---|---|",
      "| " + [t("All targets", "全部目标"), common.latest || none, common.latest_all_uploads || none, "—", "—", "—"].join(" | ") + " |",
    ];
    for (const [key, entry] of Object.entries(choices.targets)) {
      const gap = entry.last_gap;
      let note = "—";
      if (gap?.count === choices.versions.length) note = t("Missing throughout", "全程缺失");
      else if (gap) {
        note = gap.first;
        if (gap.count > 1) note += " … " + gap.last + " (" + gap.count + ")";
        if (gap.previous_match) note = t("Matched ", "此前匹配 ") + gap.previous_match + " → " + note;
        if (gap.recovered_at)
          note += " → " + (gap.previous_match ? t("returned ", "恢复匹配 ") : t("first match ", "首次匹配 ")) + gap.recovered_at;
      }
      lines.push("| " + [
        "`" + key + "`", entry.latest || none, entry.latest_all_uploads || none, note,
        entry.late.join(", ") || "—", entry.yanked.join(", ") || "—",
      ].join(" | ") + " |");
    }
    lines.push("", point + t(
      " · PEP 440 order. Gaps use all uploads and exclude yanked matches. Unselected versions are unknown.",
      " · 按 PEP 440 排序。缺口按全部上传判断，排除撤回的匹配。未选版本不在结论范围内。"
    ));
    return lines;
  }
  function markdown() {
    const stats = releaseReadiness(example, cutoff);
    const point = cutoff === "all" ? t("all uploads", "全部上传") : "+" + cutoff + "s";
    const lines = ["### WheelWindow · " + name + " · " + point, ""];
    const n = stats.ready + "/" + example.versions.length;
    lines.push(
      t(
        n +
          " releases complete · " +
          stats.late +
          " later · " +
          stats.gap +
          " incomplete · " +
          stats.yanked +
          " fully yanked",
        n +
          " 版已配齐，" +
          stats.late +
          " 版稍后补齐，" +
          stats.gap +
          " 版有缺口，" +
          stats.yanked +
          " 版已撤回。"
      )
    );
    const next = cutoff !== "all" && stats.milestones.find((m) => m.after > Number(cutoff));
    if (next)
      lines.push(
        t("At ", "等到 ") +
          "+" +
          next.after +
          "s" +
          t(" the following also pass · ", "，还可配齐 ") +
          next.versions.join(", ") +
          t(".", "。")
      );
    lines.push(
      "",
      t(
        "| Version | Matched | Later | No match | Yanked |",
        "| 版本 | 已匹配 | 稍后上传 | 未匹配 | 已撤回 |"
      ),
      "|---|---:|---:|---:|---:|"
    );
    example.versions.forEach((v, j) => {
      const counts = { ok: 0, late: 0, gap: 0, yanked: 0 };
      example.targets.forEach((_, i) => counts[cell(i, j).state]++);
      lines.push(
        "| " +
          [v, counts.ok + "/" + example.targets.length, counts.late, counts.gap, counts.yanked].join(" | ") +
          " |"
      );
    });
    if (pair) {
      const { base, head } = pair;
      lines.push("", "#### " + example.versions[base] + " → " + example.versions[head], "");
      const changed = example.targets.map((_, i) => i).filter((i) => difference(i) !== "same");
      if (!changed.length) lines.push(t("No status changes.", "没有状态变化。"));
      for (const i of changed) {
        const states = columns.map((j) => stateText(cell(i, j).state));
        lines.push(
          "- `" + example.targets[i] + "` · " + states.join(" → ") + " · " + deltaText(difference(i))
        );
      }
    }
    lines.push(...choiceMarkdown(point));
    const repeats = Object.entries(stats.recurring_gaps);
    if (repeats.length) {
      lines.push("", t("Recurring gaps", "重复缺口"), "");
      for (const [key, vs] of repeats) lines.push("- `" + key + "` · " + vs.join(", "));
    }
    const selected = cell(row, col);
    if (rows.length)
      lines.push(
        "",
        t("Selected evidence", "所选证据"),
        "",
        "- " + selected.v + " · `" + example.targets[row] + "` · " + stateText(selected.state),
        "- " + t("First upload", "首个文件上传时间") + " `" + selected.release.first + "`",
        "- " + (selected.file ? "`" + selected.file + "` · " : "") + "`" + selected.value + "`",
        ""
      );
    if (local) lines.push(example.targets.map((key) => "`" + key + "`").join(", "), "");
    else
      lines.push(
        "[" +
          t(
            live ? "Recheck these settings on PyPI" : "Open this comparison",
            live ? "用这组条件复查 PyPI" : "打开版本对比"
          ) +
          "](" +
          link() +
          ")",
        ""
      );
    lines.push(
      "WheelWindow " +
        version +
        (live ? " · PyPI · " + example.readAt + " UTC" : "") +
        t(
          " · Relative to the first listed upload with current yank flags. No installation test.",
          " · 以各版首个现存文件为起点，按快照撤回标记判断，未做安装测试。"
        )
    );
    return lines.join("\n");
  }
  function csv() {
    const rows = [
      [
        "project",
        "version",
        "target",
        "cutoff_seconds",
        "status",
        "first_upload_utc",
        "first_match_utc",
        "elapsed_microseconds",
        "filename",
        "rejection",
        "files",
        "yanked_files",
      ],
    ];
    if (pair) rows[0].push("base_version", "compare_version", "change");
    example.versions.forEach((v, j) =>
      example.targets.forEach((target, i) => {
        const { state, release, file, value, elapsed } = cell(i, j);
        rows.push([
          name,
          v,
          target,
          cutoff,
          state,
          release.first,
          file ? value : "",
          elapsed ?? "",
          file || "",
          file ? "" : value,
          release.files,
          release.yanked,
        ]);
        if (pair) rows.at(-1).push(example.versions[pair.base], example.versions[pair.head], difference(i));
      })
    );
    return (
      rows
        .map((fields) => fields.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(","))
        .join("\r\n") + "\r\n"
    );
  }
  const menu = $("exports");
  function dismissExport() {
    menu.open = false;
    menu.querySelector("summary").focus({ preventScroll: true });
  }
  menu.onkeydown = (event) => {
    if (event.key === "Escape") dismissExport();
  };
  document.addEventListener("pointerdown", (e) => {
    if (!menu.contains(e.target)) menu.open = false;
  });
  document.addEventListener("focusin", (e) => {
    if (!menu.contains(e.target)) menu.open = false;
  });
  $("copyReport").onclick = () => {
    dismissExport();
    copy(markdown());
  };
  $("copySetup").onclick = () => {
    dismissExport();
    copy(link());
  };
  function save(id, file, content, type) {
    const a = $(id);
    if (a.href) URL.revokeObjectURL(a.href);
    a.download = file;
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.onclick = dismissExport;
  }
  menu.ontoggle = () => {
    if (!menu.open) return;
    save("saveCSV", name + "-history.csv", csv(), "text/csv;charset=utf-8");
    if (live) {
      const release = cell(row, col).release.snapshot;
      save(
        "saveSnapshot",
        name + "-" + release.version + ".json",
        JSON.stringify(release, null, 2) + "\n",
        "application/json"
      );
    }
  };
  $("closeFallback").onclick = () => $("fallback").close();
  for (const id of names) {
    $("project").add(new Option(projects[id].label, id));
    if (local) continue;
    const b = el("button");
    b.value = id;
    const plot = el("span", null, "mini");
    plot.setAttribute("aria-hidden", "true");
    b.append(el("span", projects[id].label), plot);
    b.onclick = () => open(id);
    $("projects").append(b);
  }
  $("filter").oninput = filterLibrary;
  $("filter").onkeydown = (event) => {
    if (event.key === "Enter") {
      const b = $("projects").querySelector("button:not([hidden])");
      if (b) {
        b.click();
        b.focus();
      }
    }
  };
  document.addEventListener("keydown", (event) => {
    if (
      event.key !== "/" ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) ||
      !$("filter").offsetWidth ||
      document.querySelector("dialog[open]")
    )
      return;
    event.preventDefault();
    $("filter").focus();
    $("filter").select();
  });
  $("jump").onclick = () => {
    $("details").focus({ preventScroll: true });
    $("detail").scrollIntoView({ block: "nearest" });
  };
  $("matrix").onpointerover = (event) => {
    if (event.pointerType !== "mouse") return;
    const slot = event.target.closest("td");
    for (const th of $("matrix").tHead.rows[0].cells) {
      th.classList.toggle("hovered", th.cellIndex === slot?.cellIndex);
    }
  };
  $("matrix").onpointerleave = () => $("matrix").querySelector(".hovered")?.classList.remove("hovered");
  $("project").onchange = () => open($("project").value);
  $("prev").onclick = () => open(live ? names.at(-1) : names.at(names.indexOf(name) - 1));
  $("next").onclick = () => open(live ? names[0] : names[(names.indexOf(name) + 1) % names.length]);
  $("lang").onclick = () => {
    zh = !zh;
    render();
  };
  $("share").onclick = () => {
    if (!local) return copy(link());
    const item = cell(row, col);
    copy(
      [
        name + " " + item.v,
        example.targets[row],
        stateText(item.state),
        t("First upload", "首个文件上传时间") + " " + item.release.first,
        t("Cutoff", "截止时间") +
          " " +
          (cutoff === "all" ? t("All uploads", "全部上传") : "+" + cutoff + "s"),
        item.file,
        item.value,
        "WheelWindow " + version,
      ]
        .filter(Boolean)
        .join("\n")
    );
  };
  $("copyCode").onclick = () => copy($("code").textContent);
  document.querySelectorAll("[data-time]").forEach((b) => (b.onclick = () => setTime(b.dataset.time)));
  document.querySelectorAll("[data-kind]").forEach(
    (b) =>
      (b.onclick = () => {
        kind = b.dataset.kind;
        snippets();
      })
  );
  window.addEventListener("hashchange", () => open(anchor()));
  window.addEventListener("resize", scrollHint);
  if (local) {
    document.body.classList.add("offline", "no-rail");
    document.querySelector(".lead").prepend(document.querySelector(".actions"));
    document
      .querySelectorAll("nav,#library,#query,.switcher,.try,#note,footer a[data-t]")
      .forEach((node) => (node.hidden = true));
    if (after !== 300) {
      const button = document.querySelector('[data-time="300"]');
      if (after === 3600) button.hidden = true;
      else {
        button.dataset.time = String(after);
        button.dataset.t = "+" + after + "s|" + after + " 秒";
      }
    }
  }
  open(name, query.get("v"), query.get("target"), {
    base: query.get("base"),
    head: query.get("head"),
    changed: query.get("changed") === "1",
    problems: query.get("problems") === "1",
    wait: query.get("wait") === "1",
  });
  preloading = false;
  /*HOSTED_QUERY*/
})();
