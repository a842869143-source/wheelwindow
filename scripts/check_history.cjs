// Feed normalized snapshots through the same Index API adapter used on Pages.
// The Python driver compares every cell and wait milestone with the CLI.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { catalog, cases } = JSON.parse(fs.readFileSync(0, "utf8"));
const code = ["preview.js", "history_index.js", "../src/wheelwindow/assets/readiness.js"]
  .map((file) => fs.readFileSync(__dirname + "/" + file, "utf8"))
  .join("\n");
const { historyIndex, releaseReadiness } = vm.runInNewContext(code + "\n;({historyIndex,releaseReadiness})");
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
    windows: times.map((t) => releaseReadiness(projection, t)),
  };
  for (const release of releases) {
    const actual = plain(projection.releases[release.version].snapshot);
    assert.deepEqual(actual, release);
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
assert.deepEqual(plain(choose(sample, "1.11rc1, v1.10.0, 2.dev1").versions), ["1.11rc1", "1.10.0", "2.dev1"]);
assert.throws(() => choose(sample, "1 1.0"), /versions/);
assert.throws(() => choose(sample, "9.1"), /absent/);
assert.throws(() => choose({ ...sample, name: "other" }), /format/);
assert.throws(() => choose({ name: "model", files: [file("1"), file("1")] }), /format/);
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
