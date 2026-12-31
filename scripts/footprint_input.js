// Both files are handled by the local reader. No fetch, worker or extraction.
(()=>{
  const input = $("wheelInput"), budget = $("budgetInput"), reader = globalThis.WheelReader;
  let files = [null,null], job, running = false;
  function errorText(code) {
    return ({
      size:t("Use a whole number and an optional unit. The archive limit must be positive.","请输入整数和可选单位。压缩包上限必须大于 0。"),
      base:t("Choose a previous wheel to limit growth.","请先选择旧版本，再限制增量。"),
      project:t("Compare two wheels from the same project.","请选择同一项目的两个 wheel。"),
      tags:t("Choose wheels with the same interpreter, ABI and platform tags.","请选择解释器、ABI 和平台标签相同的包。"),
      bounds:t("This archive exceeds the browser limits. Use the local CLI.","文件超出网页处理上限。请改用本地命令行。"),
      zip64:t("ZIP64 archives are not supported. Use a standard ZIP32 wheel.","不支持 ZIP64，请使用标准 ZIP32 格式的 wheel。"),
      unsupported:t("The browser or compression format is unsupported. Use the CLI.","当前浏览器或压缩格式不受支持，请使用命令行。"),
    })[code] || t("Cannot read this wheel. Check its name, metadata and contents.","无法读取这个 wheel，请检查名称、元数据和内容。");
  }
  function displayFiles() {
    ["candidateName","baseName"].forEach((name,i)=>{
      $(name).textContent = files[i]?.name || t("Choose or drop a .whl","选择或拖入 .whl 文件");
      $(name).parentElement.classList.toggle("over",!!files[i]);
    });
    $("inspectWheel").disabled = !files[0] || running;
    $("reverse").disabled = !files[0] && !files[1] || running;
    $("clearWheels").disabled = running;
    $("candidateFile").disabled = $("baseFile").disabled = running;
    $("wheelProgress").textContent = running ? t("Checking contents…","正在核对内容…") : "";
  }
  function change() {
    $("wheelError").hidden = true;
    displayFiles();
  }
  function clear() {
    files = [null,null];
    $("candidateFile").value = $("baseFile").value = "";
    change();
  }
  $("reverse").onclick = () => { files.reverse(); change(); };
  $("clearWheels").onclick = clear;
  $("newStudy").onclick = () => {
    change();
    input.showModal();
  };
  $("cancelWheels").onclick = () => input.close();
  input.addEventListener("close",()=>{
    job = undefined;
    clear();
  });
  ["candidateFile","baseFile"].forEach((key,i)=>{
    $(key).onchange = e=>{
      const file = e.target.files[0];
      if (file) files[i] = file;
      e.target.value = "";
      change();
    };
  });
  $("wheelForm").onsubmit = async event=>{
    event.preventDefault();
    if (running || !files[0]) return;
    const token = job = {};
    running = true;
    change();
    try {
      const report = await reader.analyze(...files);
      if (job !== token) return;
      setCase(report,"wheel");
      input.close();
      window.scrollTo(0,0);
    } catch(e) {
      if (job !== token) return;
      $("wheelError").textContent = errorText(e.code);
      $("wheelError").hidden = false;
    } finally {
      running = false;
      displayFiles();
    }
  };
  $("budgetBtn").onclick = () => {
    const {candidate,base,summary} = state.report;
    $("limitBytes").value = summary.limit ?? "";
    $("growthBytes").value = summary.max_growth ?? "";
    $("growthControl").hidden = !base;
    $("budgetHint").textContent = t("Current archive","当前压缩包")+" · "+num(candidate.size)+" B"+
      (base?" · "+(summary.growth>0?"+":"")+num(summary.growth)+" B":"");
    $("budgetError").hidden = true;
    budget.showModal();
    $("limitBytes").focus();
  };
  function apply(options) {
    try {
      state.report = reader.applyBudgets(state.report,options);
      const {limit,max_growth} = state.report.summary;
      if (state.source === "sample" && limit==null && max_growth==null) state.report = data.report;
      render(false);
      budget.close();
    } catch(e) {
      $("budgetError").textContent = errorText(e.code);
      $("budgetError").hidden = false;
    }
  }
  $("budgetForm").onsubmit = event => {
    event.preventDefault();
    apply({limit:$("limitBytes").value.trim(),max_growth:$("growthBytes").value.trim()});
  };
  $("removeBudget").onclick = ()=>apply({});
  ctx.sync = ()=>{
    $("resetCase").hidden = state.report === data.report;
  };
})();
