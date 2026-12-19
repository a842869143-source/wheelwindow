const vm = require("node:vm");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {catalog, releases} = JSON.parse(fs.readFileSync(0, "utf8"));
const preview = vm.runInNewContext(fs.readFileSync(__dirname + "/preview.js", "utf8") + "\nwheelPreview")(catalog);

for (const [spec, accepted] of [
  [">=3.9,!=3.11.*",true],["~=3.10",true],["~=3.10.2",false],
  ["==3.12.*",true],["<3.12.0",false],["!=3.12",false],[">=3.12.1",false],
  ["!=3.13.*,<=3.12.0",true],["==3.*",true],[">3.11",true],["==3.12",true],
]) assert.equal(preview.allows(spec,"3.12"), accepted, spec);

for (const bad of ["!!",">=3.10rc1",">=3,<=2!4","===3.12",">=3.10.*","~="])
  assert.throws(()=>preview.allows(bad,"3.12"));

const answer = {};
for (const [key,r] of Object.entries(releases)) {
  const obj = {info:{name:r.project,version:r.version},urls:r.files.map(f=>({
    filename:f.filename,requires_python:f.requires_python,yanked:f.yanked,
    upload_time_iso_8601:f.uploaded, digests:{sha256:f.sha256},
    packagetype:f.filename.endsWith(".whl") ? "bdist_wheel" : "sdist"
  })).reverse()};
  const data = preview.unpack(obj,r.project);
  assert.deepEqual(JSON.parse(JSON.stringify(data)),r);
  const base = key.startsWith("rapidfuzz") ? releases["rapidfuzz-3.14.3"] : null;
  answer[key] = {};
  for (const py of Object.keys(catalog.pythons)) {
    const {summary,rows,unrepresented} = preview.build(data,base,py);
    answer[key][py] = {summary,rows,unrepresented};
  }
}
process.stdout.write(JSON.stringify(answer));
