// A stack is a set of explicit public pins. Do not resolve dependencies, follow
// index links, accept installer options, or send local file contents.
function stackIndex(catalog, read) {
  "use strict";
  const history = historyIndex(catalog);
  const preview = wheelPreview(catalog);
  const schema = "wheelwindow.stack-bundle/v1";
  function require(ok, reason="format", line) {
    if (!ok) throw Object.assign(new Error(reason), {line});
  }
  function parsePins(text) {
    require(typeof text==="string" && new TextEncoder().encode(text).length <= 65536,"pinsSize");
    const projects = new Map();
    text.replace(/^\uFEFF/,"").replaceAll("\r\n","\n").split("\n").forEach((raw, i)=>{
      const space = ch=>ch===" " || ch==="\t";
      let start = 0, end = raw.length;
      while (start < end && space(raw[start])) start++;
      while (end > start && space(raw[end-1])) end--;
      const line = raw.slice(start,end);
      require(!line.endsWith("\\") && !line.includes("\r"),"pin",i+1);
      if (!line || line.startsWith("#")) return;
      const marker = line.indexOf("#");
      let cutoff = marker < 0 ? line.length : marker;
      if (marker >= 0) require(space(line[marker-1]),"pin",i+1);
      while (cutoff && space(line[cutoff-1])) cutoff--;
      const m = line.slice(0,cutoff).match(/^([a-zA-Z0-9_.-]{1,100})[ \t]*==[ \t]*([a-zA-Z0-9_.!-]{1,100})$/);
      const version = m && history.version(m[2]);
      require(version && /^[a-z0-9]([a-z0-9_.-]*[a-z0-9])?$/i.test(m[1]), "pin", i+1);
      const project = history.normalize(m[1]);
      if (projects.has(project)) require(projects.get(project).key === version.key,"conflict",i+1);
      else projects.set(project,version);
      require(projects.size <= 24,"pinsCount",i+1);
    });
    require(projects.size > 0,"emptyPins");
    return [...projects].map(([project,v])=>({project,version:v.value}));
  }
  function normalize(raw,pin) {
    const {project,version} = pin;
    const key = history.version(version)?.key;
    require(key && history.version(raw?.info?.version)?.key === key);
    const release = preview.unpack(raw,project);
    release.version = version;
    const sizes = new Map(raw.urls.map(f=>[f.filename,f.size]));
    for (const file of release.files) {
      require(history.identify(file.filename,project,true)?.key === key);
      const spec = file.requires_python;
      require(spec === null || typeof spec==="string" && /^[\x20-\x7e]{0,512}$/.test(spec));
      const size = sizes.get(file.filename);
      if (size != null) {
        require(Number.isSafeInteger(size) && size > 0);
        file.size = size;
      }
    }
    return release;
  }
  function prepare(input) {
    // Rebuild only documented fields. Unrecognized keys and local annotations
    // cannot leak into HTML, CSV, subsequent lookups or exported snapshots.
    if (input?.schema === "wheelwindow.snapshot/v1") input = {schema,releases:[input]};
    require(input?.schema === schema && Array.isArray(input.releases) &&
      input.releases.length >= 1 && input.releases.length <= 24,"bundle");
    let files = 0;
    const seen = new Set();
    const releases = input.releases.map(item=>{
      require(item?.schema === "wheelwindow.snapshot/v1" && item.origin === "pypi" && Array.isArray(item.files),"bundle");
      files += item.files.length;
      require(files <= 4096,"files");
      const project = history.normalize(item.project);
      const version = history.version(item.version)?.value;
      require(version && !seen.has(project),"bundle");
      seen.add(project);
      const urls = item.files.map(f=>({
        filename:f.filename, digests:{sha256:f.sha256}, requires_python:f.requires_python, yanked:f.yanked,
        size:f.size, upload_time_iso_8601:f.uploaded, packagetype:f.filename.endsWith(".whl")?"bdist_wheel":"sdist",
      }));
      return normalize({info:{name:project,version},urls},{project,version});
    });
    return {schema,releases};
  }
  function evaluate(bundle,labels) {
    const probe = preview.probes(labels);
    const packages = bundle.releases.map(release=>{
      const byName = new Map(release.files.map(f=>[f.filename,f]));
      const cells = probe(release).map(row=>{
        const file = byName.get(row.filename);
        return {...row,size:file?.size ?? null,sha256:file?.sha256 ?? null};
      });
      const sdist = release.files.some(f=>!f.filename.endsWith(".whl") && !f.yanked);
      return {project:release.project,version:release.version,sdist,cells};
    });
    const targets = labels.map((target,i)=>{
      const blocked = packages.filter(pkg=>pkg.cells[i].status !== "ready").map(pkg=>pkg.project);
      const sizes = packages.map(pkg=>pkg.cells[i].size);
      const sum = sizes.reduce((a,b)=>a+b,0);
      const size = blocked.length || sizes.includes(null) || !Number.isSafeInteger(sum) ? null : sum;
      return {target,ready:packages.length-blocked.length,blocked,size};
    });
    const gaps = targets.flatMap(row=>row.blocked);
    const summary = {
      passed:gaps.length===0, complete:targets.filter(row=>!row.blocked.length).length,
      blocked:new Set(gaps).size, missing:gaps.length,
    };
    return {schema:"wheelwindow.stack/v1",targets,packages,summary};
  }
  function targets(text,pins=[]) {
    require(typeof text === "string" && text.length <= 65536, "targets");
    return history.targets(text, pins.length === 1 ? pins[0].project : undefined);
  }
  async function lookup(text, targetText, signal, progress) {
    // Validate both complete lists before initiating the first request.
    const pins = parsePins(text), labels = targets(targetText,pins);
    const releases = [];
    let count = 0;
    for (const pin of pins) {
      progress?.(pin,releases.length,pins.length);
      const path = pin.project + "/" + encodeURIComponent(pin.version);
      try {
        const raw = await read("https://pypi.org/pypi/"+path+"/json", signal);
        const release = normalize(raw.data,pin);
        count += release.files.length;
        require(count <= 4096,"files");
        releases.push(release);
      } catch (error) {
        throw Object.assign(new Error(error.message), {project:pin.project});
      }
    }
    const bundle = {schema,releases};
    return {bundle,report:evaluate(bundle, labels)};
  }
  return {parsePins, prepare, targets, evaluate, lookup};
}
