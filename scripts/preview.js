// Website only. The catalog comes from packaging.tags in build_site.py.
// Unknown specifiers and unsupported index formats must stop a preview.
function wheelPreview(catalog) {
  function assert(ok, reason) {
    if (!ok) throw new Error(reason);
  }
  function parts(text) {
    const values = text.split(".").map(Number);
    assert(values.every(Number.isSafeInteger),"spec");
    return values;
  }
  function allows(spec, python) {
    if (spec === null || spec === "") return true;
    assert(typeof spec === "string" && spec.length <= 512,"spec");
    const now = parts(python.replace(/t$/,"") + ".0");
    const results = spec.split(",").map(clause => {
      const m = clause.trim().match(/^(>=|<=|==|!=|~=|>|<)\s*(\d+(?:\.\d+){0,2})(\.\*)?$/);
      assert(m, "spec");
      const op = m[1], want = parts(m[2]);
      if (m[3]) {
        assert(op === "==" || op === "!=", "spec");
        const same = want.every((v,i) => now[i] === v);
        return op === "==" ? same : !same;
      }
      const delta = now.map((v,i)=>v-(want[i] || 0)).find(v=>v!==0) || 0;
      if (op === "~=") {
        assert(want.length > 1, "spec");
        return delta >= 0 && want.slice(0,-1).every((v,i) => v === now[i]);
      }
      return {"==":delta===0, "!=":delta!==0, ">=":delta>=0, ">":delta>0,
              "<=":delta<=0, "<":delta<0}[op];
    });
    return results.every(Boolean);
  }
  function expand(file) {
    if (!file.filename.endsWith(".whl")) return [];
    const sections = file.filename.slice(0,-4).toLowerCase().split("-");
    assert([5,6].includes(sections.length), "format");
    const [p,a,s] = sections.slice(-3).map(x => x.split("."));
    assert([...p,...a,...s].every(x => /^\w+$/.test(x)) && p.length*a.length*s.length <= 512, "format");
    return p.flatMap(interpreter => a.flatMap(abi => s.map(os => [interpreter+"-"+abi,os])));
  }
  function normalize(name) {
    assert(typeof name==="string" && name.length<=100 && /^[a-z0-9]([a-z0-9_.-]*[a-z0-9])?$/i.test(name),"name");
    return name.toLowerCase().replace(/[-_.]+/g,"-");
  }
  function unpack(obj, project) {
    assert(obj?.info && normalize(obj.info.name) === project && typeof obj.info.version === "string","format");
    assert(Array.isArray(obj.urls) && obj.urls.length > 0 && obj.urls.length <= 4096, "format");
    const seen = new Set();
    const files = obj.urls.map(raw => {
      const {filename,requires_python,yanked} = raw;
      assert(typeof filename === "string" && /^[a-z0-9][a-z0-9_.!+-]{0,510}$/i.test(filename)
        && !seen.has(filename) && typeof yanked === "boolean" &&
        ((raw.packagetype === "bdist_wheel" && filename.endsWith(".whl"))
        || (raw.packagetype === "sdist" && /\.(tar\.gz|zip)$/.test(filename))),"format");
      seen.add(filename);
      const ts = raw.upload_time_iso_8601;
      assert(typeof ts === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/.test(ts)
        && Number.isFinite(Date.parse(ts)) && new Date(ts).toISOString().slice(0,19)===ts.slice(0,19)
        && typeof raw.digests?.sha256==="string" && /^[a-f0-9]{64}$/.test(raw.digests.sha256),"format");
      const micros = ((ts.match(/\.(\d+)Z$/) || [])[1] || "").padEnd(6,"0");
      const uploaded = ts.slice(0,19) + (micros === "000000" ? "" : "." + micros) + "Z";
      return {filename, sha256:raw.digests.sha256,requires_python,uploaded,yanked};
    });
    const key = f => f.uploaded.slice(0,19) + (f.uploaded.slice(19) === "Z" ? ".000000Z" : f.uploaded.slice(19));
    files.sort((a,b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : (a.filename < b.filename ? -1 : 1));
    return {schema:"wheelwindow.snapshot/v1",project,version:obj.info.version,origin:"pypi",files};
  }
  function model(py,os) {
    const {specific,universal} = catalog.pythons[py];
    const platforms = catalog.platforms[os];
    const order = new Map();
    for (const pair of specific) {
      for (const platform of platforms) {
        order.set(pair+"-"+platform,order.size);
      }
    }
    for (const pair of universal) order.set(pair+"-any",order.size);
    return {order, pairs:new Set([...specific,...universal]), higher:catalog.higher[os]};
  }
  function test(release, py, systems) {
    const records = release.files.filter(f=>f.filename.endsWith(".whl"))
      .map(f=>({file:f,tags:expand(f),permitted:allows(f.requires_python,py),covered:false}));
    const evidence = (status,file,tag=null) => ({
      status,filename:file?.filename ?? null,tag,requires_python:file?.requires_python ?? null,
      uploaded:file?.uploaded ?? null,yanked:file?.yanked ?? false,
    });
    const result = systems.map(system => {
      const blocked = new Map();
      let first, alternate;
      for (const r of records) {
        let best = null, pairOK = false;
        for (const [pair,os] of r.tags) {
          if (system.pairs.has(pair)) pairOK = true;
          if (system.pairs.has(pair) && r.permitted && !r.file.yanked && Object.hasOwn(system.higher, os)) {
            const [rank,level] = system.higher[os];
            if (!alternate || rank < alternate.rank) alternate = {rank,level,file:r.file};
          }
          const t = pair+"-"+os;
          if (system.order.has(t) && (best === null || system.order.get(t) < system.order.get(best))) best = t;
        }
        const failure = !best ? (pairOK ? "platform" : "abi") :
          !r.permitted ? "requires-python" : r.file.yanked ? "yanked" : null;
        if (failure) {
          if (!blocked.has(failure)) blocked.set(failure, r.file);
        } else {
          r.covered = true;
          if (!first) first = evidence("ready",r.file,best);
        }
      }
      if (first) return first;
      for (const status of ["yanked","requires-python","platform","abi"]) {
        if (status === "platform" && alternate)
          return {...evidence(status,alternate.file),higher_target:py+"@"+alternate.level};
        if (blocked.has(status)) return evidence(status,blocked.get(status));
      }
      return evidence("no-wheel",null);
    });
    return {result, unrepresented:records.filter(r=>!r.file.yanked && !r.covered).map(r=>r.file.filename)};
  }
  // Reuse these models across releases. Keep the caller's target order.
  function probes(targets) {
    const groups = new Map();
    targets.forEach((target, index) => {
      const [py, os] = target.split("@");
      assert(Object.hasOwn(catalog.pythons, py) && Object.hasOwn(catalog.platforms, os), "target");
      if (!groups.has(py)) groups.set(py, []);
      groups.get(py).push({index, system:model(py,os)});
    });
    return release => {
      const matches = [];
      for (const [py, rows] of groups) {
        const {result} = test(release, py, rows.map(row=>row.system));
        rows.forEach((row,i)=>{ matches[row.index] = result[i]; });
      }
      return matches;
    };
  }
  function build(release,base,py,extra="") {
    assert(Object.hasOwn(catalog.pythons,py),"spec");
    const platforms = [...catalog.defaults];
    if (extra && !platforms.includes(extra)) {
      assert(Object.hasOwn(catalog.platforms, extra), "target");
      platforms.push(extra);
    }
    const systems = platforms.map(os => model(py,os));
    const current = test(release,py,systems);
    const previous = base && test(base,py,systems);
    const rows = current.result.map((m,i) => {
      const prev = previous ? previous.result[i] : null;
      const ready = m.status === "ready";
      const change = !prev ? (ready ? "covered" : "missing") :
          prev.status === "ready" ? (ready ? "kept" : "lost") : (ready ? "gained" : "gap");
      return {target:py+"@"+platforms[i],python:py.replace(/t$/,"")+".0",required:true,source:"explicit",
        base:prev,built:null,release:m,change,
        inspect:({"ready":"ok","requires-python":"python","yanked":"yank"})[m.status] || "coverage"};
    });
    const missing = rows.filter(row=>row.release.status!=="ready").map(row=>row.target);
    return {
      schema:"wheelwindow.report/v1",preview:true,engine:catalog.engine,policy:"require",
      include_yanked:false,require_sdist:false,unrepresented:(previous || current).unrepresented,
      cutoff:null,release,base,built:null,
      summary:{passed:!missing.length,failures:missing.length?["required-targets"]:[],missing_targets:missing,
        observed:release.files.length,
        sdists:release.files.filter(f=>!f.yanked && !f.filename.endsWith(".whl")).map(f=>f.filename),
        covered:rows.length - missing.length,lost:rows.filter(r=>r.change==="lost").length,
        gained:rows.filter(r=>r.change==="gained").length,later:0},
      rows,differences:[],
    };
  }
  return {normalize,unpack,build,allows,probes};
}
