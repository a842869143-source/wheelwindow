// This module is inserted only into the hosted page. A link never starts a lookup.
client = (() => {
  const adapter = filesIndex();
  const dialog = $("lookup");
  $("saveHTML").hidden = false;
  $("saveHTML").onclick = () => {
    // Only the selected comparison crosses the boundary. Keep raw inputs,
    // other cases, network code and browser state out of the offline page.
    const data = {version, live:false, locale:t("en","zh"), cases:{report:{checked:item.checked, result:report}}};
    const json = JSON.stringify(data).replaceAll("<","\\u003c").replaceAll(">","\\u003e").replaceAll("&","\\u0026");
    download(standalone[0] + json + standalone[1],"files.html","text/html;charset=utf-8");
  };
  let pending;
  const field = id => $(id).value.trim();
  function clearError() {
    $("formError").hidden = $("openSaved").hidden = true;
    $("openSaved").onclick = null;
  }
  $("lookupForm").addEventListener("input",clearError);
  function translate() {
    $("dismiss").setAttribute("aria-label",t("Close","关闭"));
  }
  function put({project,version,repository,tag}) {
    clearError();
    $("packageName").value = project || "";
    $("version").value = version || "";
    $("repository").value = repository || "";
    $("tag").value = tag || "";
  }
  function open(data) {
    put(data);
    dialog.showModal();
    (data.project && !data.repository ? $("repository") : $("packageName")).select();
  }
  function prefill(hash) {
    if (dialog.open) dialog.close();
    if (hash.startsWith("check?")) {
      const p = new URLSearchParams(hash.slice(6));
      open({project:p.get("name"),version:p.get("version"),repository:p.get("repo"),tag:p.get("tag")});
    } else if (new URLSearchParams(location.search).get("check") === "1") {
      open({});
    }
  }
  function split(input, target, pattern) {
    const match = input.value.trim().match(pattern);
    if (!match) return;
    try {
      const second = decodeURIComponent(match[2]);
      if (!second || /[\s\\]/.test(second)) return;
      input.value = match[1];
      target.value = second;
    } catch { /* Leave malformed text visible so the user can correct it. */ }
  }
  $("packageName").oninput = () => {
    split($("packageName"), $("version"), /^https:\/\/pypi\.org\/project\/([\w.-]+)\/([^/?#]+)\/?(?:#files)?$/i);
    split($("packageName"), $("version"), /^(?:pypi:)?([\w.-]+)==([\w.!+-]+)$/i);
  };
  $("repository").oninput = () => {
    split($("repository"), $("tag"), /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/releases\/tag\/([^?#]+?)\/?$/i);
  };
  const message = reason => ({
    name:t("Enter the PyPI package name, for example spacy.","请输入 PyPI 包名，例如 spacy。"),
    version:t("Enter an exact version such as 3.8.14.","请输入确切版本，例如 3.8.14。"),
    repo:t("Use owner/repository or paste the full GitHub release link.","请填写 owner/repository 或粘贴完整的 GitHub Release 链接。"),
    tag:t("Enter an exact release tag, including any prefix.","请填写完整发布标签，保留版本号前缀。"),
    release:t("No public release found. Check the repository and exact release tag.","找不到公开的 Release，请核对仓库和完整发布标签。"),
    unknown:t("No PyPI release found for this package and version.","PyPI 未找到该包的对应版本。"),
    incomplete:t("The GitHub asset lists are incomplete or changed. Retry after publishing finishes.","GitHub 清单不完整或仍在变化，请等待发布结束后重试。"),
    empty:t("No distributions for this package on GitHub. Check the tag or compare PyPI history instead.","GitHub 未列出这个包的发行文件。请核对标签，或切到版本对比查询 PyPI。"),
    wrongVersion:t("This release includes a different version of the same package. Check the tag.","此 Release 包含同一包的其他版本，请核对发布标签。"),
    format:t("The listings could not be verified. Inspect them with the CLI.","无法验证返回的文件清单，请用命令行核实。"),
    large:t("A listing exceeds the browser limit. Try a smaller release.","返回的清单超过网页限制，请选择文件较少的版本。"),
    rate:t("GitHub declined the public request. Try again later.","GitHub 拒绝了公开请求，请稍后再试。")
  })[reason] || t("Could not read both sites. Retry or explore a saved check.","无法读取两个站点的记录，请重试或查看已保存的示例。");
  function explain(error) {
    let text = message(error.message);
    if (error.message === "rate") {
      if (error.resume) {
        const when = new Intl.DateTimeFormat(t("en","zh-CN"),{
          month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"
        }).format(error.resume);
        text = t("GitHub limited this request. Try again after " + when + " (local time).",
          "GitHub 暂时限制了请求。请在当地时间 " + when + " 后重试。");
      }
      // Only offer a dated, explicit choice for this exact release. Tags are case-sensitive.
      const saved = entries.find(([, {result:r}]) =>
        r.project === field("packageName").toLowerCase() && r.version === field("version") &&
        r.repository.toLowerCase() === field("repository").toLowerCase() && r.tag === field("tag"));
      if (saved) {
        const [id, data] = saved;
        const button = $("openSaved");
        button.textContent = t("View saved example","查看已保存样例") + " · " + data.checked.slice(0,10);
        button.hidden = false;
        button.onclick = () => {
          dialog.close();
          show(id,data);
          $("content").focus({preventScroll:true});
        };
      }
    }
    $("formError").textContent = text;
    $("formError").hidden = false;
    $("formError").scrollIntoView({block:"nearest"});
  }
  $("start").onclick = $("newCheck").onclick = () => open({});
  $("again").onclick = () => open(report);
  $("fillExample").onclick = () => put(cases["spacy-3.8.14"].result);
  $("dismiss").onclick = $("cancel").onclick = () => dialog.close();
  dialog.addEventListener("close",() => pending?.abort());
  $("lookupForm").onsubmit = async event => {
    event.preventDefault();
    if (pending) return;
    const controller = new AbortController();
    pending = controller;
    const timer = setTimeout(() => controller.abort(),45000);
    clearError();
    $("fields").disabled = $("run").disabled = true;
    $("run").textContent = t("Checking…","正在核对…");
    try {
      const result = await adapter.check({
        name:field("packageName"),version:field("version"),repo:field("repository"),tag:field("tag")
      },controller.signal);
      if (!dialog.open || controller.signal.aborted) return;
      dialog.close();
      show("",result);
      $("content").focus({preventScroll:true});
    } catch (error) {
      controller.abort();
      if (dialog.open) explain(error);
    } finally {
      clearTimeout(timer);
      pending = null;
      $("fields").disabled = $("run").disabled = false;
      $("run").textContent = t("Compare files","开始核对");
    }
  };
  // Suggest a concrete browser target only for unambiguous CPython tags.
  const targets = /*TARGET_KEYS*/;
  function trace(row, report) {
    if (!row?.filename.endsWith(".whl")) return null;
    const [interpreter,abi,platform] = row.filename.slice(0,-4).split("-").slice(-3);
    const match = interpreter.match(/^cp3([0-9]+)$/);
    if (!match || !/^(cp3\d+t?|abi3t?|none)$/.test(abi)) return null;
    const py = "3." + match[1] + (abi.endsWith("t") ? "t" : "");
    const os = platform.split(".").find(x => targets.platforms.includes(x));
    if (!os || !targets.pythons.includes(py)) return null;
    const target = py + "@" + os;
    const name = report.project, version = report.version;
    const lang = t("en","zh");
    const replay = "index.html?lang=" + lang + "&check=1#pypi?" + new URLSearchParams({name,version,py,os});
    const query = new URLSearchParams({name, targets:target, v:version, target});
    if (name === "spacy" && ["3.8.14","3.8.16"].includes(version)) {
      query.set("versions","3.8.13,3.8.14,3.8.15,3.8.16");
    }
    const history = "trials.html?lang=" + lang + "#pypi?" + query;
    return {target,history,replay};
  }
  return {prefill,translate,trace};
})();
