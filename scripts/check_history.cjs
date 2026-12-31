// Feed normalized snapshots through the same Index API adapter used on Pages.
// The Python driver compares every cell and wait milestone with the CLI.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { catalog, cases } = JSON.parse(fs.readFileSync(0, "utf8"));
const code = ["preview.js", "history_index.js", "../src/wheelwindow/assets/readiness.js"]
  .map((file) => fs.readFileSync(__dirname + "/" + file, "utf8"))
  .join("\n");
const { historyIndex, releaseReadiness, versionChoice } = vm.runInNewContext(
  code + "\n;({historyIndex,releaseReadiness,versionChoice})"
);
const adapter = historyIndex(catalog);
const plain = (x) => JSON.parse(JSON.stringify(x));
const times = [0, 300, 2702, 2703, 3600];
const result = {};
for (const [key, sample] of Object.entries(cases)) {
  const { releases, targets, sdist } = sample;
  const name = releases[0].project;
  const files = releases
    .flatMap((r) =>
      r.files.map((f) => ({
        filename: f.filename,
        hashes: { sha256: f.sha256 },
        yanked: f.yanked ? "" : false,
        "requires-python": f.requires_python,
        "upload-time": f.uploaded,
      }))
    )
    .reverse();
  const index = adapter.group({ name, files }, name);
  const projection = adapter.measure(
    index,
    adapter.selection(releases.map((r) => r.version).join(" "), 0),
    adapter.targets(targets.join("\n"), name),
    sdist
  );
  result[key] = {
    cells: projection.versions.map((v) => projection.releases[v].cells),
    matches: projection.versions.map((v) => projection.releases[v].matches),
    windows: times.map((t) => releaseReadiness(projection, t)),
    choices: times.map((t) => versionChoice(projection, t)),
  };
  for (const release of releases) {
    const actual = plain(projection.releases[release.version].snapshot);
    assert.deepEqual(actual, release);
    const version = adapter.version(release.version);
    for (const { filename } of release.files) {
      const identity = adapter.identify(filename, null, true);
      assert.equal(identity.project, release.project, filename);
      assert.equal(identity.key, version.key, filename);
    }
    assert.equal(adapter.compareSnapshots(release, actual).rows.length, 0);
    const updated = structuredClone(release);
    updated.files[0].yanked = !updated.files[0].yanked;
    const delta = adapter.compareSnapshots(release, updated);
    assert.deepEqual(plain(delta.rows[0].fields), ["yanked"]);
  }
}

function file(v, extra = {}) {
  return {
    filename: "model-" + v + "-py3-none-any.whl",
    hashes: { sha256: "a".repeat(64) },
    yanked: false,
    "requires-python": null,
    "upload-time": "2026-12-01T00:00:00Z",
    ...extra,
  };
}
const sample = {
  name: "model",
  files: ["1.10", "1.9", "1.10.post1", "1.11rc1", "2.dev1", "3+abc", "1!0.1"]
    .map((v) => file(v))
    .concat(file("2.0", { yanked: "" }), { filename: "legacy.egg" }),
};
const group = (data) => adapter.group(data, "model");
const choose = (data, text = "") =>
  adapter.measure(group(data), adapter.selection(text, text ? 0 : 3), ["3.12@win_amd64"], false);
const matrix = choose(sample);
assert.deepEqual(plain(matrix.versions), ["1.10.post1", "2.0", "1!0.1"]);
assert.equal(matrix.skipped, 1);
assert.equal(matrix.releases["2.0"].cells[0][1], "yanked");
assert.equal(releaseReadiness(matrix, "all").yanked, 1);
assert.equal(versionChoice(matrix, "all").common.latest, "1!0.1");
for (const versions of [
  ["1.dev0", "1.0.dev456", "1.0a1", "1.0a2.dev456", "1.0a12.dev456", "1.0a12", "1b1", "1rc1", "1.0"],
  ["1", "1+abc", "1+abc.2", "1+abc.10", "1+b", "1+5", "1.post0.dev4", "1.post0", "1.post122"],
  ["1b2.post345.dev456", "1b2.post345", "1rc1.dev456", "1rc1", "1", "1.post1", "1.0.1", "1.1.dev1"],
  ["1.9", "1.10", "1.9007199254740992", "1.9007199254740993", "1!0.1"],
]) {
  const input = versions.slice().reverse();
  const explicit = choose({ name: "model", files: input.map((v) => file(v)) }, input.join(","));
  assert.deepEqual(plain(explicit.versions), input);
  assert.deepEqual(plain(explicit.version_order), versions);
  assert.equal(versionChoice(explicit, "all").common.latest, versions.at(-1));
}
assert.deepEqual(plain(choose(sample, "1.11rc1, v1.10.0, 2.dev1").versions), ["1.11rc1", "1.10.0", "2.dev1"]);
assert.throws(() => choose(sample, "1 1.0"), /versions/);
assert.throws(() => choose(sample, "9.1"), /absent/);
assert.throws(() => choose({ ...sample, name: "other" }), /format/);
assert.throws(() => choose({ name: "model", files: [file("1"), file("1")] }), /format/);
for (const [filename, old] of [
  ["model-2.0.6-1.tar.gz", "2.0.6"],
  ["model-0.8.4-2.zip", "0.8.4-2"],
  ["model-1.4.2-1.zip", "1.4.2"],
  ["Model-1.14.19.post-2.tar.gz", "1.14.19"],
  ["model-2013-02-16.tar.gz", "2013-02-16"],
  ["model-2.0-dev-9138.tar.gz", "2.0-dev-9138"],
]) {
  const data = {
    name: "model",
    versions: [old, "4", "5", "6"],
    files: [file("4"), { filename }, file("5"), file("6")],
  };
  const clean = choose(data);
  assert.deepEqual(plain(clean.versions), ["4", "5", "6"]);
  assert.equal(clean.skipped, 1);
  assert.throws(() => adapter.identify(filename, "model"), /format/);
  if (adapter.version(old)) {
    assert.throws(() => choose(data, old), /legacy/);
    // A wheel doesn't make the missing source or the first upload observable.
    data.files.unshift(file(adapter.version(old).value));
    assert.throws(() => choose(data, old), /legacy/);
  }
}
const oldSource = { name: "model", files: [file("1"), { filename: "model-1.1-2.zip" }] };
assert.throws(() => choose(oldSource), /format/);
assert.throws(() => choose({ ...oldSource, versions: ["1", "1.1"] }), /legacy/);
for (const versions of [null, "1.1", [null]]) {
  assert.throws(() => choose({ ...oldSource, versions }), /format/);
}
const numeric = adapter.group(
  { name: "Suite-1.2", versions: ["1"], files: [{ filename: "Suite-1.2-1.tar.gz" }] },
  "suite-1-2"
);
assert.equal(numeric.groups.get("1").files.length, 1);
assert.equal(numeric.skipped, 0);
// A release can contain other packages and non-distribution attachments. Only
// an explicit null project accepts other names, and a bad wheel must stop it.
const asset = (filename) => adapter.identify(filename, null, true);
for (const filename of [
  "Suite_Lib-01.0-12abc-py3.py2-none-any.whl",
  "suite.lib-1.0-cp315-abi3.abi3t-win_arm64.whl",
  "Suite-Lib-1.tar.gz",
  "suite_lib-1.zip",
]) {
  const v = asset(filename);
  assert.equal(v.project, "suite-lib");
  assert.equal(v.key, "1");
  assert.throws(() => adapter.identify(filename, "model", true), /format/);
}
for (const other of ["manual.zip", "release-notes.tar.gz", "readme.md", "../model-1.zip"]) {
  assert.equal(asset(other), null);
}
const axis = (n) => Array(n).fill("a").join(".");
assert.equal(asset("m-1-" + [axis(8), axis(8), axis(8)].join("-") + ".whl").key, "1");
for (const bad of [
  "bad.whl",
  "m__x-1-py3-none-any.whl",
  "m-1-x1-py3-none-any.whl",
  "m-bad-py3-none-any.whl",
  "m-1-py3.3-none-any.whl",
  "m-1-py3..py2-none-any.whl",
  "m-1-py3-none-.whl",
  "m-1-py3-no+ne-any.whl",
  "m-1-py3-none-any!.whl",
  "m-1-" + [axis(9), axis(8), axis(8)].join("-") + ".whl",
  "../m-1-py3-none-any.whl",
]) assert.throws(() => asset(bad), /format/);
assert.equal(adapter.identify("bad.whl", "model"), null);
for (const filename of ["model-1.2-2.zip", "model-1.1-dev-2.zip", "model-extra-1.1-2.tar.gz"]) {
  const data = { name: "model", versions: ["1.1", "4"], files: [file("4"), { filename }] };
  assert.throws(() => choose(data, "4"), /format/);
}
for (const fields of [
  { yanked: null },
  { "upload-time": null },
  { "requires-python": "===odd" },
  { filename: "else-1-py3-none-any.whl" },
  { hashes: {} },
]) {
  assert.throws(() => choose({ name: "model", files: [file("1", fields)] }));
}
assert.throws(() => adapter.targets("3.12@win_amd64\n3.12@win_amd64", "model"), /targets/);
assert.throws(() => adapter.targets("3.14@bogus", "model"), /target/);
assert.throws(() => adapter.targets("# wheelwindow-project: other\n3.12@win32", "model"), /binding/);
assert.deepEqual(plain(adapter.targets("# wheelwindow-project: Model\n3.12@win32 # note", "model")), [
  "3.12@win32",
]);
process.stdout.write(JSON.stringify(result));
