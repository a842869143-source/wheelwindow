// Mirror channels.py for public assets. Never follow URLs supplied by a response.
function filesIndex(read = readMetadata) {
  const index = historyIndex({}), preview = wheelPreview({});
  const require = (value, code = "format") => { if (!value) throw Error(code); };
  const validID = id => Number.isSafeInteger(id) && id > 0;

  function validate({name, version, repo, tag}) {
    const project = index.normalize(name);
    const release = index.version(version);
    require(release, "version");
    require(/^[a-z0-9][a-z0-9-]{0,38}\/[\w.-]{1,100}$/i.test(repo) &&
      ![".",".."].includes(repo.split("/")[1]), "repo");
    require(/^[a-z0-9@][a-z0-9@!._+/-]{0,239}$/i.test(tag) && !tag.includes("..") &&
      tag.split("/").every(p=>p && !p.startsWith(".") && !p.endsWith(".")), "tag");
    return {project, release, repo, tag};
  }
  function inventory(assets) {
    require(Array.isArray(assets) && assets.length <= 4096);
    const byId = new Map(), names = new Set();
    for (const row of assets) {
      const {name, id, state, size, digest} = row;
      require(typeof name === "string" && name.length && name.length <= 512 &&
        !/[\/\\\p{C}\p{Z}]/u.test(name.replaceAll(" ","")));
      require(validID(id) && !byId.has(id) && !names.has(name));
      require(state === "uploaded", "incomplete");
      require(Number.isSafeInteger(size) && size >= 0);
      require(digest == null || (typeof digest === "string" && /^sha256:[a-f0-9]{64}$/.test(digest)));
      byId.set(id,{name,size,sha256:digest?.slice(7) ?? null});
      names.add(name);
    }
    return byId;
  }
  async function github(reference, signal) {
    const {repo,tag} = reference;
    const endpoint = "https://api.github.com/repos/" + repo + "/releases";
    const options = {accept:"application/vnd.github+json", missing:"release", github:true};
    const {data} = await read(endpoint + "/tags/" + encodeURIComponent(tag), signal, options);
    require(validID(data?.id) && data.tag_name === tag && data.draft === false &&
      typeof data.url === "string" && /^[\x20-\x7e]+$/.test(data.url) &&
      data.url.toLowerCase() === (endpoint + "/" + data.id).toLowerCase(), "release");
    const remaining = inventory(data.assets);
    const assets = [];
    for (let page = 1; ; page++) {
      require(page <= 41, "large");
      const url = endpoint + "/" + data.id + "/assets?per_page=100&page=" + page;
      const {data: rows, more} = await read(url,signal,options);
      require(Array.isArray(rows) && rows.length <= 100);
      for (const [id,{name,size,sha256}] of inventory(rows)) {
        const original = remaining.get(id);
        require(original && original.name === name && original.size === size &&
          original.sha256 === sha256, "incomplete");
        remaining.delete(id);
        assets.push({name,sha256});
      }
      if (rows.length < 100 && !more) break;
    }
    require(!remaining.size,"incomplete");
    assets.sort((a,b)=>a.name < b.name ? -1 : 1);
    return {schema:"wheelwindow.github/v1",repository:repo,tag,release_id:data.id,assets};
  }
  async function pypi(reference,signal) {
    const {project, release} = reference;
    const url = "https://pypi.org/pypi/" + project + "/" + encodeURIComponent(release.value) + "/json";
    const {data} = await read(url,signal);
    const snapshot = preview.unpack(data,project);
    require(index.version(snapshot.version)?.key === release.key, "version");
    snapshot.version = release.value;
    for (const file of snapshot.files) {
      require(index.identify(file.filename,project,true)?.key === release.key);
      require(file.requires_python === null || (typeof file.requires_python === "string" &&
        /^[\x20-\x7e]{0,512}$/.test(file.requires_python)));
    }
    return snapshot;
  }
  function compare(pypi, github) {
    const {project, version} = pypi;
    const {repository,tag,release_id} = github;
    const selected = new Map(), ignored = [];
    for (const {name,sha256} of github.assets) {
      const identity = index.identify(name, null, true);
      if (identity?.project !== project) {
        ignored.push(name);
        continue;
      }
      require(identity.key === index.version(version).key,"wrongVersion");
      selected.set(name,sha256);
    }
    require(selected.size, "empty");
    const listed = new Map(pypi.files.map(f=>[f.filename,f]));
    const all = [...new Set([...selected.keys(),...listed.keys()])].sort();
    const summary = {passed:false,matched:0,github_only:0,pypi_only:0,mismatch:0,
      unverified:0,yanked:0,allowed:0,ignored:ignored.length};
    const rows = all.map(filename=>{
      const hash = selected.get(filename), file = listed.get(filename);
      const kind = !selected.has(filename) ? "pypi_only" : !file ? "github_only" :
        hash === null ? "unverified" : hash !== file.sha256 ? "mismatch" : "matched";
      summary[kind]++;
      if (file?.yanked) summary.yanked++;
      return {filename,kind,github_sha256:hash ?? null,pypi_sha256:file?.sha256 ?? null,
        yanked:file?.yanked ?? false,allowed:false};
    });
    summary.passed = summary.matched === rows.length && !summary.yanked;
    return {schema:"wheelwindow.reconcile/v1",project,version,repository,tag,release_id,
      github_files:selected.size,pypi_files:listed.size,summary,rows,ignored:ignored.sort()};
  }
  async function check(settings,signal) {
    const ref = validate(settings);
    const [release,assets] = await Promise.all([pypi(ref,signal),github(ref,signal)]);
    return {checked:new Date().toISOString(), github:assets, pypi:release, result:compare(release,assets)};
  }
  return {validate,compare,check};
}
