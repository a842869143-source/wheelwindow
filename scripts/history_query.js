// Inserted only on GitHub Pages, after the frozen example has rendered.
// Settings and hash links never initiate a request. At most one project's
// public index is kept in memory to support edits without another round trip.
{
  const catalog = /*CATALOG*/;
  const index = historyIndex(catalog);
  const dialog = $("lookup"),
    form = $("historyQuery");
  const common = [
    "manylinux_2_28_x86_64",
    "manylinux_2_28_aarch64",
    "win_amd64",
    "macosx_12_0_arm64",
    "macosx_12_0_x86_64",
  ];
  const systems = [
    ["Linux", "glibc 2.28", "manylinux_2_28_x86_64", "manylinux_2_28_aarch64"],
    ["Linux", "glibc 2.17", "manylinux_2_17_x86_64", "manylinux_2_17_aarch64"],
    ["Linux", "musl 1.2", "musllinux_1_2_x86_64", "musllinux_1_2_aarch64"],
    ["macOS", "12.0", "macosx_12_0_x86_64", "macosx_12_0_arm64"],
    ["Windows", "", "win_amd64", "win_arm64"],
  ];
  const profile = $("pythonTag"),
    listPython = $("listPython"),
    listPlatform = $("listPlatform");
  for (const py of Object.keys(catalog.pythons)) {
    profile.add(new Option(py, py));
    listPython.add(new Option(py, py));
  }
  const platformNames = Object.keys(catalog.platforms).sort(new Intl.Collator("en", { numeric: true }).compare);
  for (const [prefix, family] of [
    ["manylinux", "Linux · glibc"],
    ["musllinux", "Linux · musl"],
    ["macosx", "macOS"],
    ["win", "Windows"],
  ]) {
    const group = el("optgroup");
    group.label = family;
    for (const os of platformNames) {
      if (!os.startsWith(prefix)) continue;
      const option = new Option(label("3.12@" + os, true)[0], os);
      option.title = os;
      group.append(option);
    }
    listPlatform.append(group);
  }
  const checks = [];
  for (const [os, floor, x64, arm] of systems) {
    const line = el("div", null, "system-row"),
      caption = el("span", os);
    if (floor) caption.append(el("small", floor));
    line.append(caption);
    for (const platform of [x64, arm]) {
      const item = el("label"),
        box = el("input");
      box.type = "checkbox";
      box.value = platform;
      item.title = platform;
      box.setAttribute(
        "aria-label",
        [os, floor, platform === x64 ? "x64" : "ARM64"].filter(Boolean).join(" ")
      );
      item.append(box);
      line.append(item);
      checks.push(box);
    }
    $("systems").append(line);
  }
  const pick = (values) =>
    checks.forEach((b) => {
      b.checked = values.includes(b.value);
    });
  const picked = () => checks.filter((b) => b.checked).map((b) => profile.value + "@" + b.value);
  function mode(advanced) {
    $("quickTargets").hidden = advanced;
    $("advancedTargets").hidden = !advanced;
    $("quickMode").setAttribute("aria-pressed", String(!advanced));
    $("listMode").setAttribute("aria-pressed", String(advanced));
    if (advanced) describeList();
  }
  $("common").onclick = () => pick(common);
  $("pickAll").onclick = () => pick(checks.map((b) => b.value));
  $("quickMode").onclick = () => mode(false);
  const list = $("labels");
  let edited = false;
  const selectedTarget = () => listPlatform.value && listPython.value + "@" + listPlatform.value;
  const separator = () => (list.value && !list.value.endsWith("\n") ? "\n" : "");
  function describeList(added = false) {
    const rows = list.value.split("\n").map((line) => line.split("#", 1)[0].trim()).filter(Boolean);
    const target = selectedTarget();
    let message = target || t("Combine Python versions and platforms.", "可组合不同的 Python 版本和平台。");
    let warn = false;
    if (added) {
      message = t("Added ", "已添加 ") + target;
    } else if (rows.length > 48) {
      message = t("Remove targets to stay within 48.", "请删减到 48 个环境以内。");
      warn = true;
    } else if (new Set(rows).size !== rows.length) {
      message = t("Remove duplicate targets before comparing.", "请先删除清单中的重复环境。");
      warn = true;
    } else if (rows.includes(target)) {
      message = t("Already on the list.", "清单中已有这个环境。");
      warn = true;
    } else if (rows.length === 48) {
      message = t("List full. Remove a target to add another.", "已满 48 个环境，请先删除一项。");
      warn = true;
    } else if (target && list.value.length + separator().length + target.length > list.maxLength) {
      message = t("Shorten comments before adding a target.", "请缩短注释再添加环境。");
      warn = true;
    }
    $("addTarget").disabled = !target || warn || added;
    const feedback = $("targetFeedback"), count = rows.length + " / 48";
    // Avoid announcing the same status on each keystroke in the textarea.
    if (feedback.textContent !== message) feedback.textContent = message;
    feedback.className = warn ? "warning" : added ? "added" : "";
    if ($("targetCount").textContent !== count) $("targetCount").textContent = count;
  }
  listPython.onchange = listPlatform.onchange = () => describeList();
  list.oninput = () => {
    edited = true;
    describeList();
  };
  $("addTarget").onclick = () => {
    // Preserve comments, project bindings and the user's ordering.
    list.value += separator() + selectedTarget();
    list.scrollTop = list.scrollHeight;
    edited = true;
    describeList(true);
    listPlatform.focus({ preventScroll: true });
  };
  $("listMode").onclick = () => {
    if (!edited && $("advancedTargets").hidden) {
      list.value = picked().join("\n");
      listPython.value = profile.value;
    }
    mode(true);
  };

  let cache, pending, focus, refresh;
  function validName() {
    try {
      return index.normalize($("packageName").value.trim());
    } catch {
      return "";
    }
  }
  function canReuse() {
    return cache && !refresh && validName() === cache.project;
  }
  function explain() {
    const exact = $("recent").value === "0";
    $("exactField").hidden = !exact;
    $("requested").required = exact;
    const reuse = canReuse();
    $("disclosure").textContent = reuse
      ? t("Uses the index already in this tab. No new request.", "使用本页刚才读取的索引，无需再次联网。")
      : t(
          "Only the package name goes to PyPI. Files stay on PyPI. Target lists stay in this tab.",
          "只向 PyPI 发送公开包名。不会下载发行文件，环境清单只在本页处理。"
        );
    $("compareNow").textContent = reuse ? t("Apply changes", "应用修改") : t("Compare releases", "开始对比");
    $("single").href = "index.html?lang=" + t("en", "zh") + "&check=1";
  }
  $("recent").onchange = explain;
  $("packageName").oninput = explain;
  function show(options = {}) {
    if (pending || dialog.open) return;
    form.reset();
    $("packageName").value = options.name ?? "pandas";
    $("recent").value = options.versions ? "0" : "6";
    $("requested").value = options.versions || "";
    $("sourceCheck").checked = !!options.sdist;
    profile.value = "3.12";
    pick(common);
    const targets = options.targets || [];
    const py = targets[0]?.split("@")[0];
    const simple =
      targets.length &&
      Object.hasOwn(catalog.pythons, py) &&
      targets.every((x) => checks.some((b) => x === py + "@" + b.value));
    if (simple) {
      profile.value = py;
      pick(targets.map((x) => x.split("@")[1]));
    }
    const advanced = targets.length > 0 && (!simple || picked().join() !== targets.join());
    edited = advanced;
    list.value = targets.join("\n");
    listPython.value = Object.hasOwn(catalog.pythons, py) ? py : profile.value;
    mode(advanced);
    focus = options;
    refresh = !!options.refresh;
    $("queryError").hidden = true;
    const close = t("Close", "关闭");
    $("closeLookup").setAttribute("aria-label", close);
    $("closeLookup").title = close;
    explain();
    dialog.showModal();
    dialog.scrollTop = 0;
    $("packageName").select();
  }
  function settings() {
    return {
      name,
      versions: example.versions.join(", "),
      targets: example.targets.filter((x) => x !== "sdist"),
      sdist: example.sdist,
      v: example.versions[col],
      target: example.targets[row],
      base: example.versions[pair?.base],
      head: example.versions[pair?.head],
      changed: $("only").checked,
    };
  }
  $("query").hidden = false;
  $("query").onclick = () => show();
  $("editQuery").onclick = () => show(settings());
  $("recheck").hidden = false;
  $("recheck").onclick = () => show({ ...settings(), refresh: true });
  $("closeLookup").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    pending?.abort();
    if (location.protocol.startsWith("http")) history.replaceState(null, "", link());
  });
  const last = el("button", null, "last-query");
  last.id = "liveProject";
  last.hidden = true;
  last.onclick = () => open(liveKey);
  $("library").querySelector(".rail-content").prepend(last);

  async function read(project, signal) {
    const {data: obj} = await readMetadata("https://pypi.org/simple/" + project + "/", signal, {
      accept: "application/vnd.pypi.simple.v1+json",
    });
    const grouped = index.group(obj, project);
    grouped.readAt = new Date().toISOString().slice(0, 19).replace("T", " ");
    return grouped;
  }
  function errorMessage(reason) {
    const messages = {
      name: t("Use a public PyPI name, for example pandas.", "请填写公开 PyPI 包名，例如 pandas。"),
      versions: t(
        "Enter 1–12 distinct versions separated by commas, for example 2.2.2, 2.2.3.",
        "请填写 1 到 12 个不重复的版本号，用逗号分隔，例如 2.2.2, 2.2.3。"
      ),
      targets: t("Choose 1–48 different environments.", "请选择 1 到 48 个不同的环境。"),
      target: t(
        "A target is outside the web catalog. Choose a preset or use the CLI for other platforms.",
        "清单中有网页不支持的目标，请改用勾选，或在命令行指定其他平台。"
      ),
      binding: t(
        "This list belongs to a different project. Review the package and the list header.",
        "环境清单属于另一个项目，请核对包名和清单头部。"
      ),
      unknown: t(
        "No such public package on PyPI. Check the project name.",
        "PyPI 没有这个公开包，请核对包名。"
      ),
      empty: t(
        "No stable release with recognized files. Try exact versions or the CLI.",
        "没有找到包含可识别文件的稳定版，请指定版本或使用命令行。"
      ),
      absent: t(
        "At least one version has no recognized files. Check the list or use recent releases.",
        "有版本没有可识别的发行文件，请核对版本号或选择最近的稳定版。"
      ),
      legacy: t(
        "An old source filename is ambiguous. Check the file list on PyPI or select other versions.",
        "所选版本含有无法确认归属的旧源码包，请到 PyPI 核对文件清单，或选择其他版本。"
      ),
      spec: t(
        "The Python requirement needs the full CLI. No partial results are shown.",
        "Python 版本约束超出了网页支持范围，请使用命令行。"
      ),
      large: t(
        "This index or selection is too large for the preview. Use exact PyPI release snapshots in the CLI.",
        "索引或所选范围过大，请用命令行逐版获取 PyPI 快照。"
      ),
      format: t(
        "Unsupported PyPI metadata. Use the CLI to inspect the release.",
        "该包的元数据格式超出预览支持范围，请用命令行检查。"
      ),
    };
    return (
      (Object.hasOwn(messages, reason) && messages[reason]) ||
      t("Could not reach PyPI. Retry or explore a saved example.", "连接 PyPI 失败。请重试，或查看内置案例。")
    );
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    const timer = setTimeout(() => controller.abort(), 25000);
    const error = $("queryError");
    error.hidden = true;
    try {
      const project = index.normalize($("packageName").value.trim());
      const selected = index.selection($("requested").value, Number($("recent").value));
      const labels = index.targets(
        $("advancedTargets").hidden ? picked().join("\n") : $("labels").value,
        project
      );
      $("criteria").disabled = true;
      $("compareNow").disabled = true;
      $("compareNow").textContent = canReuse()
        ? t("Comparing…", "对比中…")
        : t("Reading PyPI…", "正在读取 PyPI…");
      const data = canReuse() ? cache : await read(project, controller.signal);
      if (controller.signal.aborted || !dialog.open) return;
      const result = index.measure(data, selected, labels, $("sourceCheck").checked);
      cache = data;
      result.readAt = data.readAt;
      latest = result;
      last.replaceChildren(icon("cube"), el("span", project));
      last.hidden = false;
      const picker = $("project");
      if (picker.options[0].value === liveKey) picker.remove(0);
      picker.add(new Option(project + " · PyPI", liveKey), 0);
      dialog.close();
      open(liveKey, focus.v, focus.target, focus);
      $("content").focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } catch (e) {
      controller.abort();
      if (dialog.open) {
        error.textContent = errorMessage(e.message);
        error.hidden = false;
        error.scrollIntoView({ block: "nearest" });
      }
    } finally {
      clearTimeout(timer);
      pending = null;
      $("criteria").disabled = false;
      $("compareNow").disabled = false;
      explain();
    }
  };
  const inventory = $("inventory");
  let ticket = 0,
    selectedSnapshot;
  function resetChanges() {
    $("copyDelta").hidden = true;
    $("inventoryError").hidden = true;
    $("inventorySummary").hidden = true;
    $("inventoryList").replaceChildren();
    $("copyDelta").onclick = null;
    ticket++;
  }
  $("compareSnapshot").onclick = () => {
    dismissExport();
    selectedSnapshot = cell(row, col).release.snapshot;
    resetChanges();
    $("inventoryName").textContent = name + " " + selectedSnapshot.version + " · " + example.readAt + " UTC";
    $("closeInventory").setAttribute("aria-label", t("Close", "关闭"));
    inventory.showModal();
  };
  $("closeInventory").onclick = () => inventory.close();
  inventory.addEventListener("close", resetChanges);
  $("chooseSnapshot").onclick = () => $("snapshotInput").click();
  function showChanges(data) {
    const info = $("inventorySummary");
    const n = data.before_files + " → " + data.after_files;
    const summary = t(
      n +
        " files · " +
        data.added +
        " added · " +
        data.removed +
        " no longer listed · " +
        data.changed +
        " changed",
      n + " 个文件 · 新增 " + data.added + " · 不再列出 " + data.removed + " · 变更 " + data.changed
    );
    info.textContent = summary;
    info.hidden = false;
    const labels = {
      added: t("Added", "新增"),
      removed: t("No longer listed", "不再列出"),
      changed: t("Changed", "变更"),
    };
    const keys = {
      sha256: "SHA-256",
      requires_python: "Requires-Python",
      uploaded: t("Uploaded", "上传时间"),
      yanked: t("Yanked", "撤回标记"),
    };
    const lines = ["### WheelWindow · " + data.project + " " + data.version, "", summary, ""];
    for (const r of data.rows) {
      const entry = el("details"),
        title = el("summary");
      title.append(el("span", labels[r.kind], r.kind), el("code", r.filename));
      entry.append(title);
      const fields = r.fields.length ? r.fields : ["uploaded", "sha256", "yanked"];
      const notes = [];
      for (const field of fields) {
        const values = [r.before, r.after].filter(Boolean).map((f) => String(f[field] ?? "—"));
        const line = keys[field] + " · " + values.join(" → ");
        entry.append(el("code", line));
        if (field === "yanked" || field === "uploaded") notes.push(line);
        else if (r.fields.length) notes.push(keys[field]);
      }
      $("inventoryList").append(entry);
      lines.push("- " + labels[r.kind] + " · `" + r.filename + "` · " + notes.join(" · "));
    }
    if (!data.rows.length)
      $("inventoryList").append(el("p", t("The two file lists agree.", "两份清单一致。")));
    lines.push("", t("Only the two supplied inventories were compared.", "仅比较两份清单中的文件记录。"));
    const button = $("copyDelta"),
      caption = button.querySelector("span");
    caption.textContent = t("Copy changes", "复制变更");
    button.hidden = false;
    button.onclick = async () => {
      const message = lines.join("\n");
      try {
        await navigator.clipboard.writeText(message);
        caption.textContent = t("Copied", "已复制");
      } catch {
        $("text").value = message;
        $("fallback").showModal();
        $("text").select();
      }
    };
  }
  $("snapshotInput").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    resetChanges();
    const request = ticket;
    try {
      if (file.size > 24 * 1024 * 1024) throw Error("snapshot");
      const raw = await file.text();
      if (request !== ticket || !inventory.open) return;
      showChanges(index.compareSnapshots(JSON.parse(raw), selectedSnapshot));
    } catch (e) {
      if (request !== ticket || !inventory.open) return;
      $("inventoryError").textContent =
        e.message === "identity"
          ? t("Select the same package and version on both sides.", "请选择同一项目、同一版本的快照。")
          : t(
              "Choose a WheelWindow PyPI snapshot JSON up to 24 MiB. Reports and build receipts cannot be used here.",
              "请选择不超过 24 MiB 的 WheelWindow PyPI 快照 JSON。此处不能使用检查报告或构建清单。"
            );
      $("inventoryError").hidden = false;
    }
  };
  function prefill(hash) {
    if (!hash.startsWith("#pypi?")) return;
    const q = new URLSearchParams(hash.slice(6));
    show({
      name: (q.get("name") || "").slice(0, 100),
      versions: (q.get("versions") || "").slice(0, 1020),
      targets: (q.get("targets") || "").split(",").filter(Boolean).slice(0, 49),
      sdist: q.get("source") === "1",
      v: q.get("v"),
      target: q.get("target"),
      base: q.get("base"),
      head: q.get("head"),
      changed: q.get("changed") === "1",
      wait: query.get("wait") === "1",
      problems: query.get("problems") === "1",
    });
  }
  if (firstHash.startsWith("#pypi?")) prefill(firstHash);
  else if (query.get("compare") === "1") show();
  window.addEventListener("hashchange", (e) => prefill(new URL(e.newURL).hash));
}
