const catalog = /*CATALOG*/;
const preview = wheelPreview(catalog);
$("liveBtn").hidden = false;
for (const key of Object.keys(catalog.pythons)) {
  const option = el("option","CPython " + key);
  option.value = key;
  option.selected = key === "3.12";
  $("python").append(option);
}
$("liveBtn").onclick = () => {
  $("liveError").hidden = true;
  $("lookup").showModal();
  $("project").select();
};
if (params.get("check") === "1") {
  $("liveBtn").click();
  if (location.protocol.startsWith("http")) {
    const clean = new URL(location.href);
    clean.searchParams.delete("check");
    history.replaceState(null,"",clean);
  }
}
let pending = null;
$("lookup").addEventListener("close",() => {if (pending) pending.abort();});
$("query").onsubmit = async event => {
  event.preventDefault();
  if (pending) return;
  $("submit").disabled = true;
  $("liveError").hidden = true;
  $("submit").textContent = tr("Reading PyPI…","正在读取 PyPI…");
  const controller = new AbortController();
  pending = controller;
  const timer = setTimeout(()=>controller.abort(),25000);
  try {
    const name = preview.normalize($("project").value.trim());
    const py = $("python").value;
    async function read(version) {
      if (!/^[a-zA-Z0-9][A-Za-z0-9._!+-]{0,79}$/.test(version)) throw Error("name");
      const response = await fetch(urlFor({project:name,version}),{
        credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal
      });
      if (!response.ok) throw Error(response.status===404 ? "absent" : "network");
      const data = await response.text();
      if (data.length > 24 * 1024 * 1024) throw Error("format");
      return preview.unpack(JSON.parse(data),name);
    }
    const before = $("compare").value.trim();
    const [candidate,base] = await Promise.all([read($("version").value.trim()),before ? read(before) : null]);
    const result = preview.build(candidate,base,py);
    if (controller.signal.aborted) return;
    selectReport(validate(result));
    $("lookup").close();
  } catch (e) {
    controller.abort();
    const errors = {
      spec:tr("The Python requirement needs the full CLI. This preview cannot decide safely.",
              "版本条件超出网页支持范围，请改用命令行核对。"),
      name:tr("Enter a public package name and an exact version, for example pandas and 2.2.3.",
              "请填写公开包名与准确版本，例如 pandas 和 2.2.3。"),
      format:tr("This release has unsupported file metadata. Inspect it with the CLI.",
                "该版本的文件信息超出预览支持范围，请用命令行检查。"),
      absent:tr("Version not found. Check the exact project and version on PyPI.",
                "未找到版本，请核对 PyPI 上的项目名和版本。"),
    };
    $("liveError").textContent = (Object.hasOwn(errors,e.message) && errors[e.message]) ||
      tr("Could not read PyPI. Check your connection or open a saved JSON report.",
         "读取 PyPI 失败。请检查网络，或使用已保存的 JSON 报告。");
    $("liveError").hidden = false;
  } finally {
    clearTimeout(timer);
    pending = null;
    $("submit").disabled = false;
    $("submit").textContent = tr("Fetch public metadata","获取公开元数据");
  }
};
