// Split near the median weight on the longer axis. Every rectangle, including
// the small-file aggregate, gets its proportional share of the unrounded area.
function partitionMap(items,width,height) {
  const result = [];
  function place(nodes,x,y,w,h,weight) {
    if (nodes.length === 1) {
      result.push({...nodes[0],x,y,w,h});
      return;
    }
    let amount = nodes[0].weight, middle = 1;
    while (middle < nodes.length-1 && amount + nodes[middle].weight/2 < weight/2) {
      amount += nodes[middle++].weight;
    }
    const fraction = amount/weight;
    const dx = w >= h ? w*fraction : w;
    const dy = w >= h ? h : h*fraction;
    place(nodes.slice(0,middle),x,y,dx,dy,amount);
    if (w>=h) place(nodes.slice(middle),x+dx,y,w-dx,h,weight-amount);
    else place(nodes.slice(middle),x,y+dy,w,h-dy,weight-amount);
  }
  if (items.length) place(items,0,0,width,height,items.reduce((sum,item)=>sum+item.weight,0));
  return result;
}

workbench(ctx => {
  "use strict";
  const { $, data, state, t, el, icon, label, btn, num, size, digest, copy } = ctx;
  const pageSize = 12;
  let mode="all", delta=false, offset=0, sort="size", ascending=false, selected, rows, duplicates, scope;
  const chart = $("treemap");
  const sign = value => value>0 ? "increase" : value<0 ? "decrease" : "";
  const exact = bytes => bytes==null ? "—" : num(bytes)+" B";
  const bytes = row => row.size ?? row.base_size;
  const lastPart = path => path.split("/").at(-1);
  const mark = (r,changes=false) => {
    if (changes) {
      if (r.change === "added" || r.change === "removed") return r.change;
      return r.delta > 0 ? "larger" : "smaller";
    }
    if (r.kind==="data" && /\.(?:[cm]?js|css|html?|jsx|tsx?|wasm)$/i.test(r.path)) return "ui";
    return r.kind;
  };
  function kind(key) {
    return {
      python:"Python", native:t("Native","原生库"), ui:t("Web assets","网页资源"), data:t("Data","数据"),
      metadata:t("Metadata","元数据"), others:t("Other files","其他文件"), larger:t("Grew","增大"),
      smaller:t("Shrank","减小"), added:t("Added","新增"), changed:t("Modified","修改"),
      unchanged:t("Unchanged","未变"), removed:t("Removed","删除"), present:t("Present","当前文件"),
    }[key];
  }
  function archive() {
    const {candidate:c, base, project, summary:s} = state.report;
    $("workTitle").textContent = t("Wheel size","体积分析");
    $("workNote").textContent = project+"  "+(base ? base.version+" → " : "")+c.version+" · "+c.files+t(" files"," 个文件");
    const [value,unit] = size(c.size).split(" ");
    $("archiveBytes").replaceChildren(value,el("span",unit));
    $("archiveBytes").title = exact(c.size);
    $("growth").replaceChildren();
    if (base) {
      const growth = s.growth;
      const percent = (100*growth/base.size).toFixed(1);
      $("growth").append(el("span",size(growth,true)+"  ("+(growth>0?"+":"")+percent+"%)",sign(growth)));
    } else {
      $("growth").textContent = t("Compressed wheel","wheel 压缩包");
    }
    $("bars").replaceChildren();
    for (const item of [base,c].filter(Boolean)) {
      const entry = el("div",null,"archive-bar");
      const caption = el("div");
      const name = base && base.version === c.version ? (item===base?t("Base","旧包"):t("Current","当前")) : item.version;
      caption.append(el("code",name),el("strong",size(item.size)));
      const bar = el("i");
      bar.style.setProperty("--amount",(100*item.size/Math.max(c.size,base?.size || 0))+"%");
      entry.title = item.filename+" · "+exact(item.size);
      entry.append(caption,bar);
      $("bars").append(entry);
    }
    $("budgetBtn").hidden = !data.hosted;
    const budget = $("budgetResult");
    const hasBudget = s.limit != null || s.max_growth != null;
    budget.replaceChildren();
    budget.classList.toggle("failed",!s.passed);
    if (hasBudget) {
      const result = el("strong");
      result.append(icon(s.passed?"check":"gap"),s.passed?t("Within budget","符合预算"):t("Over budget","超过预算"));
      budget.append(result);
      const check = (key,value,cap)=>{
        if (cap==null) return;
        const extra = value>cap ? t(" · over by "," · 超出 ")+size(value-cap) : "";
        const stat = el("span",key+" "+size(cap)+extra);
        stat.title = exact(cap)+(value>cap ? " · +"+exact(value-cap) : "");
        budget.append(stat);
      };
      check(t("Size limit","体积上限"),c.size,s.limit);
      check(t("Growth limit","增量上限"),s.growth,s.max_growth);
    }
    $("budgetBtn").querySelector("span").textContent = hasBudget?t("Edit budget","调整预算"):t("Set budget","设置预算");
    $("mapOptions").hidden = !base;
  }
  function shapeItems() {
    const items = state.report.rows.map(row=>({
      row, weight:delta ? Math.abs(row.delta) : row.size, type:mark(row,delta),
    })).filter(item=>item.weight>0).sort((a,b)=>b.weight-a.weight);
    const total = items.reduce((sum,item)=>sum+item.weight,0);
    const area = chart.clientWidth*chart.clientHeight;
    const cap = Math.max(9, Math.min(90, Math.floor(area/4300)));
    const visible = items.slice(0,cap).filter((item,i)=>i<5 || item.weight/total*area>1600);
    const tail = items.slice(visible.length);
    if (tail.length > 1) {
      visible.push({tail,weight:tail.reduce((sum,item)=>sum+item.weight,0),type:"others"});
    } else if (tail.length) visible.push(...tail);
    return visible;
  }
  function drawMap() {
    const {candidate,summary} = state.report;
    $("bySize").setAttribute("aria-pressed",String(!delta));
    $("byDelta").setAttribute("aria-pressed",String(delta));
    $("mapTitle").textContent = delta ? t("Size changes","文件体积变化") : t("Unpacked files","展开后的文件");
    $("mapLabel").textContent = delta ?
      size(summary.unpacked_growth,true)+t(" net · area shows absolute change"," 净变化 · 面积按变动绝对值计算") :
      size(candidate.unpacked)+t(" total"," 合计");
    $("mapLabel").title = exact(delta?summary.unpacked_growth:candidate.unpacked);
    const items = shapeItems();
    chart.replaceChildren();
    $("mapInfo").hidden = true;
    $("mapLegend").replaceChildren();
    if (!items.length) {
      chart.append(el("p",t("No file size change. Content changes still appear below.","文件大小未变。下表仍会显示内容变动。"),"work-empty"));
      return;
    }
    const groups = new Set();
    const rects = partitionMap(items,chart.clientWidth,chart.clientHeight);
    for (const {row,tail,weight,type,x,y,w,h} of rects) {
      const name = tail ? tail.length+t(" more files"," 个其他文件") : lastPart(row.path);
      const quantity = size(delta && row ? row.delta : weight,!!row && delta);
      const node = btn(null,null,()=>tail ? showSubset(type,tail.map(r=>r.row)) : locate(row),"tile type-"+type);
      Object.assign(node.style,{left:x+"px",top:y+"px",width:w+"px",height:h+"px"});
      label(node,(tail?name:row.path)+" · "+quantity);
      node.tabIndex = -1;
      node.classList.toggle("large",w>=176 && h>=72);
      if (w>67 && h>29) {
        const short = name.replace(/\.(?:js|css|json|py|html)$/i,"");
        const fits = str=>str.length*6.45+12<=w || (w>=176 && h>=72);
        if (fits(name) || fits(short) || tail) {
          const caption = fits(name) || tail ? name : short;
          if (caption.length*7.4+20>w) node.classList.add("mini");
          node.append(el("strong",caption));
        }
      }
      if (w>89 && h>=55) node.append(el("span",quantity));
      node.onfocus = node.onpointerenter = ()=>{
        $("mapInfo").textContent = node.title;
        $("mapInfo").hidden = false;
      };
      node.onblur = node.onpointerleave = ()=>{ $("mapInfo").hidden = true; };
      const active = row ? selected===row : tail.some(item=>item.row===selected);
      node.setAttribute("aria-pressed",String(active));
      chart.append(node);
      groups.add(type);
    }
    (chart.querySelector('[aria-pressed=true]') || chart.firstChild).tabIndex = 0;
    for (const type of groups) {
      const item = btn(null,null,()=>{
        const subset = type==="others" ? items.find(x=>x.tail).tail.map(x=>x.row) :
          state.report.rows.filter(r=>mark(r,delta)===type && (delta?Math.abs(r.delta):r.size)>0);
        showSubset(type,subset);
      },"quiet");
      item.append(el("i",null,"swatch type-"+type),kind(type));
      item.setAttribute("aria-pressed",String(scope?.type===type));
      $("mapLegend").append(item);
    }
  }
  chart.onkeydown = event=>{
    const step = {ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1}[event.key];
    if (!step || !event.target.matches(".tile")) return;
    event.preventDefault();
    const i = [...chart.children].indexOf(event.target);
    event.target.tabIndex = -1;
    const next = chart.children[(i+step+chart.childElementCount)%chart.childElementCount];
    next.tabIndex = 0;
    next.focus();
  };
  new ResizeObserver(drawMap).observe(chart);
  function setMetric(changes) {
    delta=changes;
    scope=undefined;
    ctx.render(false);
  }
  $("bySize").onclick = () => setMetric(false);
  $("byDelta").onclick = () => setMetric(true);
  function manifest() {
    const {candidate,base,groups} = state.report;
    $("manifest").replaceChildren(digest(candidate.sha256,candidate.filename));
    if (base) $("manifest").append(digest(base.sha256,base.filename));
    const table = el("table"), header = table.createTHead().insertRow(), body = table.createTBody();
    for (const text of [t("Directory","目录"),t("Files","文件数"),t("Unpacked","展开体积"),...(base?[t("Change","变动")]:[])]) header.append(el("th",text));
    for (const group of groups) {
      const tr = body.insertRow();
      tr.append(el("th",group.name),el("td",group.files),el("td",size(group.size)));
      if (base) tr.append(el("td",size(group.delta,true)));
    }
    $("manifest").append(table);
  }
  function note(r) {
    const {candidate,base} = state.report;
    return [candidate.filename,r.path,kind(r.change),
      t("Unpacked","展开")+" · "+exact(r.size)+(base?" ("+size(r.delta,true)+")":""),
      "SHA-256 "+(r.sha256||r.base_sha256)].join("\n");
  }
  function details() {
    const body = $("fileEvidence"), row = selected;
    $("copyFile").disabled = !row;
    body.replaceChildren();
    if (!row) {
      body.append(el("p",t("Select a file to inspect its size and digest.","请选择一个文件查看大小和摘要。")));
      return;
    }
    const marker = el("p",null,"type");
    marker.append(el("i",null,"swatch type-"+mark(row)),kind(mark(row))+" · "+kind(row.change));
    body.append(el("code",row.path),marker);
    const facts = el("dl");
    const fact = (text,bytes,diff=false)=>{
      const value = el("dd",size(bytes,diff));
      value.title = exact(bytes);
      facts.append(el("dt",text),value);
    };
    if (row.base_size!=null) fact(t("Previous","旧版展开"),row.base_size);
    if (row.size!=null) {
      fact(t("Unpacked","当前展开"),row.size);
      fact(t("Compressed member","成员压缩后"),row.packed);
    }
    if (row.delta!=null) fact(t("Change","体积变动"),row.delta,true);
    body.append(facts);
    if (row.change==="changed" && !row.delta) {
      body.append(el("p",t("Same byte count, different contents.","大小相同，文件内容已变。")));
    }
    if (row.base_path && row.base_path!==row.path) body.append(el("p",t("Previous path","旧版路径")),el("code",row.base_path));
    if (row.sha256) body.append(digest(row.sha256));
    if (row.base_sha256 && row.base_sha256!==row.sha256) body.append(digest(row.base_sha256,t("Previous SHA-256","旧版 SHA-256")));
    const copies = duplicates.get(row.path);
    if (copies) {
      body.append(el("p",t("Identical content in ","相同内容共 ")+copies.length+t(" files"," 个文件")));
      for (const copy of copies.filter(r=>r!==row).slice(0,6)) {
        body.append(btn(copy.path,null,()=>locate(copy),"quiet related"));
      }
    }
    $("copyFile").onclick = () => copy(note(row));
  }
  function setSelected(row) {
    selected = row;
    for (const [i, button] of Array.from($("paths").children).entries()) {
      button.setAttribute("aria-pressed",String(row === rows[offset+i]));
    }
    details();
    drawMap();
  }
  function drawRows() {
    const view = rows.slice(offset,offset+pageSize);
    const paths = $("paths");
    paths.replaceChildren();
    for (const row of view) {
      const button = btn(null,null,()=>{
        setSelected(row);
        if (matchMedia("(max-width:940px)").matches) {
          $("fileDetail").focus({preventScroll:true});
          $("fileDetail").scrollIntoView({block:"nearest"});
        }
      },"path-grid file-row");
      const title = el("div",null,row.change === "removed" ? "old" : "");
      const path = el("code");
      const name = el("bdi",row.path);
      name.dir = "ltr";
      path.append(name);
      title.append(el("i",null,"swatch type-"+mark(row)),path);
      button.append(title, el("b",size(row.size)));
      if (row.delta!=null) {
        const value = row.change==="unchanged" ? "—" : size(row.delta,true);
        button.append(el("small",value,sign(row.delta)));
      }
      label(button,[row.path, kind(row.change), exact(bytes(row)),row.delta==null ? "" : size(row.delta,true)].join(" · "));
      paths.append(button);
    }
    if (!view.includes(selected)) selected = view[0];
    setSelected(selected);
    $("blank").hidden = !!view.length;
    $("blank").querySelector("p").textContent = mode==="duplicates" && !duplicates.size ?
      t("No repeated, non-empty file contents.","未发现内容重复的非空文件。") : t("No files match this filter.","没有符合条件的文件。");
    $("pagination").hidden = !view.length;
    $("previous").disabled = offset===0;
    $("next").disabled = offset+pageSize>=rows.length;
    $("range").textContent = (offset+1)+"–"+(offset+view.length)+" / "+rows.length+
      (mode==="duplicates" ? " · "+size(state.report.summary.duplicate_bytes)+t(" repeated"," 重复字节") : "");
  }
  function updateList(keep) {
    const q = $("filter").value.trim().toLowerCase();
    $("scopeStrip").hidden = !scope;
    if (scope) $("scopeText").textContent = kind(scope.type)+" · "+scope.rows.size+t(" files"," 个文件");
    rows = state.report.rows.filter(r=>{
      if (scope && !scope.rows.has(r)) return false;
      if (mode==="diff" && r.change==="unchanged") return false;
      if (mode==="duplicates" && !duplicates.has(r.path)) return false;
      return !q || r.path.toLowerCase().includes(q) || r.base_path?.toLowerCase().includes(q);
    });
    rows.sort((a,b)=>{
      let value = 0;
      if (sort==="path") value = a.path.localeCompare(b.path,"en");
      if (sort==="size") value = (a.size ?? -1) - (b.size ?? -1);
      if (sort==="delta") value = a.delta - b.delta;
      return (ascending ? value : -value) || a.path.localeCompare(b.path,"en");
    });
    if (!keep) selected = null;
    offset = Math.floor(Math.max(0,rows.indexOf(selected))/pageSize)*pageSize;
    for (const [name,id] of [["all","allFiles"],["diff","diffFiles"],["duplicates","repeated"]]) {
      $(id).setAttribute("aria-pressed", String(mode===name));
    }
    for (const [name,id] of [["size","sizeSort"],["delta","changeSort"],["path","pathSort"]]) {
      const button = $(id);
      button.querySelector("svg")?.remove();
      button.classList.toggle("ascending",ascending);
      button.classList.toggle("chosen",sort===name);
      if (sort===name) button.append(icon("arrowDown"));
      const desc = sort===name ? ascending : name!=="path";
      label(button,button.textContent+" · "+(desc?t("Sort descending","降序排列"):t("Sort ascending","升序排列")));
    }
    drawRows();
  }
  function showSubset(type,items) {
    if (scope?.type === type) { $("removeScope").click(); return; }
    scope = {type,rows:new Set(items)};
    mode = "all";
    $("filter").value = "";
    updateList(false);
    $("removeScope").focus({preventScroll:true});
    $("fileSheet").scrollIntoView({block:"start"});
  }
  $("removeScope").onclick = ()=>{
    scope=undefined;
    updateList(true);
    $("filter").focus({preventScroll:true});
  };
  function locate(row) {
    selected = row;
    if (!rows.includes(row)) { $("filter").value=""; mode="all"; scope=undefined; }
    updateList(true);
    const focus = $("paths").querySelector('[aria-pressed=true]');
    if (!focus) return;
    const detail = $("fileDetail");
    if (matchMedia("(max-width:940px)").matches) {
      detail.focus({preventScroll:true});
      detail.scrollIntoView({block:"nearest"});
    } else {
      focus.focus({preventScroll:true});
      focus.scrollIntoView({block:"nearest"});
    }
  }
  function filter(next) {
    mode = next;
    updateList(false);
  }
  $("allFiles").onclick = ()=>filter("all");
  $("diffFiles").onclick = ()=>filter("diff");
  $("repeated").onclick = ()=>filter("duplicates");
  $("clearFilters").onclick = ()=>{ $("filter").value=""; scope=undefined; filter("all"); $("filter").focus(); };
  $("filter").oninput = ()=>updateList(false);
  function sortOn(key) {
    ascending = sort===key ? !ascending : key==="path";
    sort = key;
    updateList(false);
  }
  $("pathSort").onclick = ()=>sortOn("path");
  $("sizeSort").onclick = ()=>sortOn("size");
  $("changeSort").onclick = ()=>sortOn("delta");
  function page(step) {
    offset += step*pageSize;
    drawRows();
    $("paths").firstChild.focus({preventScroll:true});
    $("fileSheet").scrollIntoView({block:"start"});
  }
  $("previous").onclick = ()=>page(-1);
  $("next").onclick = ()=>page(1);
  function render(reset) {
    const r = state.report;
    if (reset) {
      mode = "all";
      scope = undefined;
      offset = 0;
      selected = undefined;
      sort = "size";
      ascending = delta = false;
      $("filter").value = "";
      $("archiveDetails").open = false;
    }
    const paths = new Map(r.rows.map(row=>[row.path,row]));
    duplicates = new Map();
    for (const group of r.duplicates) {
      const entries = group.paths.map(p=>paths.get(p));
      for (const row of entries) duplicates.set(row.path,entries);
    }
    $("filter").placeholder = t("Filter paths","筛选路径");
    $("filter").setAttribute("aria-label",$("filter").placeholder);
    $("fileSheet").classList.toggle("has-base",!!r.base);
    $("changeSort").hidden = $("diffFiles").hidden = !r.base;
    $("allFiles").querySelector("span").textContent = r.rows.length;
    $("diffFiles").querySelector("span").textContent = r.rows.length - r.summary.unchanged;
    $("repeated").querySelector("span").textContent = duplicates.size;
    archive();
    manifest();
    updateList(true);
    ctx.sync?.();
  }
  function table() {
    const columns = ["path","kind","change","size","packed","delta","sha256","base_path","base_size","base_packed","base_sha256"];
    return [columns,...state.report.rows.map(r=>columns.map(col=>r[col]))];
  }
  function commands() {
    const {summary:s,base} = state.report;
    const lines = [];
    if (state.source==="sample") {
      lines.push([t("Replay the published example locally.","离线重放发布包示例。"),"wheelwindow demo footprint --html size.html"]);
    }
    // Use placeholders in shell commands. Never interpolate untrusted filenames.
    const budget = (s.limit!=null?" --limit "+s.limit:"")+(s.max_growth!=null?" --max-growth "+s.max_growth:"");
    lines.push([t("Replace the wheel paths with your actual filenames. Keep the full names and tags.",
      "请用实际的 wheel 路径替换占位文件名，保留完整的文件名和兼容标签。"),
      "wheelwindow footprint CURRENT.whl"+(base?" --base PREVIOUS.whl":"")+budget+" --html size.html"]);
    lines.push([t("In GitHub Actions, replace the paths below and start with a warning.",
      "在 GitHub Actions 中替换以下路径，先用警告模式检查。"),
      "- uses: a842869143-source/wheelwindow@v"+data.version+"\n  with:\n    command: footprint\n    source: dist/CURRENT.whl"+
        (base?"\n    base: previous/PREVIOUS.whl":"")+
        (s.limit!=null?"\n    file-limit: "+s.limit:"")+
        (s.max_growth!=null?"\n    max-growth: "+s.max_growth:"")+"\n    mode: warn"]);
    return lines;
  }
  function summary() {
    const {candidate:c,base,summary:s} = state.report;
    const lines = ["### WheelWindow · "+c.filename,"",t("Archive","压缩包")+" · "+exact(c.size),
      t("Unpacked","展开")+" · "+exact(c.unpacked)+" · "+c.files+t(" files"," 个文件")];
    if (base) lines.push(t("Compared with ","相比 ")+base.filename+" · "+size(s.growth,true),
      s.added+t(" added"," 新增")+" · "+s.changed+t(" modified"," 修改")+" · "+s.removed+t(" removed"," 删除"));
    if (s.limit!=null || s.max_growth!=null) lines.push($("budgetResult").innerText);
    lines.push("","SHA-256 `"+c.sha256+"`");
    return lines.join("\n");
  }
  const linkParams = () => state.report !== data.report ? null : delta ? {view:"change"} : {};
  function startup(params) {
    if (params.get("view")==="change" && state.report.base) setMetric(true);
  }
  return {render, table, commands, summary, linkParams, startup,
    exportNote:()=>t("Reports include file paths, sizes and digests. Review paths before sharing. No file contents are embedded.",
      "报告包含文件路径、体积和摘要，不含文件内容。分享前请核对路径信息。")};
});
