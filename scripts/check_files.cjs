// Exercise the same paginated API code that runs on Pages, without sending requests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname,"..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");
const plain = value => JSON.parse(JSON.stringify(value));

function fixture(key) {
  const {github:g,pypi:p} = JSON.parse(read("src/wheelwindow/samples/channels/" + key + ".json"));
  const settings = {name:p.project,version:p.version,repo:g.repository,tag:g.tag};
  const api = "https://api.github.com/repos/" + g.repository + "/releases";
  const url = api + "/" + g.release_id;
  const pypi = "https://pypi.org/pypi/" + p.project + "/" + p.version + "/json";
  const tag = api + "/tags/" + encodeURIComponent(g.tag);
  const data = {
    info:{name:p.project, version:p.version},
    urls:p.files.map(f=>({
      filename:f.filename,requires_python:f.requires_python,upload_time_iso_8601:f.uploaded,
      digests:{sha256:f.sha256},yanked:f.yanked,packagetype:f.filename.endsWith(".whl") ? "bdist_wheel" : "sdist"
    }))
  };
  const assets = g.assets.map(({name,sha256},i)=>({
    id:1000+i, size:50+i, name, digest:sha256 && "sha256:" + sha256, state:"uploaded"
  }));
  const release = {id:g.release_id, url, draft:false, tag_name:g.tag, assets};
  const calls = [];
  const result = async address => {
    calls.push(address);
    if (address === pypi) return {data};
    if (address === tag) return {data:release};
    for (let offset=0;offset<=assets.length;offset+=100) {
      if (address === url + "/assets?per_page=100&page=" + (offset/100+1)) {
        return {data:plain(assets.slice(offset,offset+100)), more:offset+100<assets.length};
      }
    }
    throw Error("Unexpected request " + address);
  };
  return {p,g,data,release,calls,settings,result};
}

function scripts(file) {
  const html = read("docs/" + file + ".html");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size,"Duplicate HTML ID in " + file);
  const js = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  new vm.Script(js, {filename:file + ".html"});
  const digest = require("node:crypto").createHash("sha256").update(js).digest("base64");
  assert(html.includes("script-src 'sha256-" + digest + "'"));
  return html;
}
async function run() {
  const files = scripts("files");
  for (const other of ["trials","index"]) scripts(other);
  const payload = JSON.parse(files.match(/id="payload">(.+?)<\/script>/)[1]);
  const source = ["preview","history_index","files_index"].map(x=>read("scripts/"+x+".js")).join("\n");
  const adapter = vm.runInNewContext(source + "\n; filesIndex");
  for (const [key,{result}] of Object.entries(payload.cases)) {
    const f = fixture(key);
    const actual = await adapter(f.result).check(f.settings);
    assert.deepEqual(plain(actual.result),result);
    assert.deepEqual(plain(actual.github),f.g);
    assert.deepEqual(plain(actual.pypi),f.p);
    assert.equal(f.calls.length,3 + Math.floor(f.g.assets.length/100));
  }
  const key = "spacy-3.8.14";
  for (const mutate of [
    f=>f.release.draft = true,
    f=>f.release.tag_name += ".old",
    f=>f.release.url += "/different",
    f=>f.release.assets.push({...f.release.assets[0]}),
    f=>f.release.assets[0].name = "bad.whl",
    f=>f.release.assets[0].state = "starter",
    f=>f.release.assets[0].digest = "sha256:short",
    f=>f.release.assets[0].name = "spacy-9.0.0.tar.gz",
    f=>f.release.assets.length = 0,
    f=>f.data.info.name = "another",
    f=>f.data.info.version = "3.8.9",
    f=>f.data.urls[0].filename = "wrong-3.8.14-py3-none-any.whl"
  ]) {
    const f = fixture(key);
    mutate(f);
    await assert.rejects(adapter(f.result).check(f.settings));
  }
  for (const input of [{repo:"../demo"},{repo:"demo/.."},{tag:"a/../b"},{name:"pypi:pkg"},{version:"latest"}]) {
    const f = fixture(key);
    await assert.rejects(adapter(f.result).check({...f.settings,...input}));
    assert.equal(f.calls.length,0);
  }
  for (const mutate of [a=>a.pop(), a=>a[0].size++, a=>a[0].id = 1000]) {
    const f = fixture("lxml-6.2.1");
    const changed = async url => {
      const response = await f.result(url);
      if (url.endsWith("page=2")) mutate(response.data);
      return response;
    };
    await assert.rejects(adapter(changed).check(f.settings), /incomplete/);
  }
  const f = fixture("spacy-3.8.16");
  f.release.assets[0].digest = null;
  f.release.assets.pop();
  f.release.assets.push({id:8,size:12,name:"notes.txt",state:"uploaded"});
  f.data.urls[0].yanked = true;
  const {result} = await adapter(f.result).check(f.settings);
  assert.deepEqual(plain(result.summary),{passed:false,matched:38,github_only:0,pypi_only:1,
    unverified:1,mismatch:0,ignored:1,yanked:1,allowed:0});
  const request = vm.runInNewContext(read("scripts/metadata.js") + "\n;readMetadata",
    {TextDecoder, fetch:async()=>new Response('{"ok":true}',{status:206,headers:{"content-type":"application/json"}})});
  await assert.rejects(request("https://pypi.org/"), /network/);
  console.log("Three Pages scripts, 244 release files, snapshot parity, pagination and input errors passed.");
}
if (require.main === module) run().catch(error=>{console.error(error);process.exitCode=1;});
module.exports = {fixture};
