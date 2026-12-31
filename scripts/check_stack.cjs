// Run with Node and the project's Python interpreter. The browser adapter gets
// a local reader with no network access. Compare whole reports, including file evidence.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
const sample = JSON.parse(read("src/wheelwindow/samples/tools/stack.json"));
const pins = read("examples/stack/requirements.txt");
const targetText = read("examples/stack/targets.txt");
const code = ["preview.js", "history_index.js", "stack_index.js"]
  .map((name) => read("scripts/" + name)).join("\n");
const stackIndex = vm.runInNewContext(code + "\n;stackIndex", { TextEncoder });

// Mutate copies of the two pure Python releases, leaving their real file names,
// tags and timestamps intact. These cases isolate byte totals from platform gaps.
const universal = {
  schema: sample.schema,
  releases: sample.releases.filter((r) => ["joblib", "threadpoolctl"].includes(r.project)),
};
assert.equal(universal.releases.length, 2);
const wheel = (r) => r.files.find((f) => f.filename.endsWith(".whl"));
const cases = { sample, universal };
function variant(name, edit) {
  const copy = structuredClone(universal);
  edit(copy.releases[0], wheel(copy.releases[0]));
  cases[name] = copy;
}
variant("unknown", (_, f) => { delete f.size; });
variant("overflow", (_, f) => { f.size = Number.MAX_SAFE_INTEGER; });
variant("withdrawn", (_, f) => { f.yanked = true; });
variant("sourceOnly", (r) => { r.files = r.files.filter((f) => !f.filename.endsWith(".whl")); });
variant("replacement", (r, f) => {
  f.yanked = true;
  r.files.unshift({
    ...f, yanked: false, filename: f.filename.replace("-py3-", "-1-py3-"),
    sha256: "b".repeat(64), uploaded: "2026-01-01T00:00:00.000001Z", size: 123,
  });
});
const expected = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-B", "-c", [
  "import json, sys",
  "sys.path[:0] = ['src', 'scripts']",
  "from build_site import catalog",
  "from wheelwindow.stack import MAX_TARGETS, evaluate, parse_pins",
  "from wheelwindow.targets import targets",
  "data = json.load(sys.stdin)",
  "cases, models = data['cases'], catalog()",
  "selected = targets(data['targets'].split(), [])",
  "examples = {name: evaluate(bundle, selected) for name, bundle in cases.items()}",
  "labels = [f'{py}@{os}' for py in models['pythons'] for os in models['platforms']]",
  "reports = [evaluate(cases['sample'], targets(labels[i:i+MAX_TARGETS], []))",
  "           for i in range(0, len(labels), MAX_TARGETS)]",
  "print(json.dumps(dict(catalog=models, reports=reports, examples=examples, pins=parse_pins(data['pins']))))",
].join("\n")], {
  cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  input: JSON.stringify({ cases, targets: targetText, pins }),
}));

function asPyPI(r) {
  return {
    info: { name: r.project, version: r.version },
    urls: r.files.map((f) => ({
      filename: f.filename, packagetype: f.filename.endsWith(".whl") ? "bdist_wheel" : "sdist",
      requires_python: f.requires_python, yanked: f.yanked, size: f.size,
      digests: { sha256: f.sha256 }, upload_time_iso_8601: f.uploaded,
      url: "https://invalid.example/no-file-access",
    })).reverse(),
  };
}

async function run() {
  const calls = [], signal = new AbortController().signal;
  const endpoint = (r) => "https://pypi.org/pypi/" + r.project + "/" + encodeURIComponent(r.version) + "/json";
  const adapter = stackIndex(expected.catalog, async (url, received) => {
    calls.push(url);
    assert.equal(received, signal);
    const release = sample.releases.find((r) => endpoint(r) === url);
    assert(release, "only an explicit public pin may be requested");
    return { data: asPyPI(release) };
  });
  const labels = adapter.targets(targetText);
  const bundle = adapter.prepare(sample);
  assert.deepEqual(plain(bundle), sample);
  assert.deepEqual(plain(adapter.prepare(sample.releases[0]).releases), [sample.releases[0]]);
  assert.deepEqual(plain(adapter.parsePins(pins)).map((p) => p.project + "==" + p.version), expected.pins);
  let cells = 0;
  for (const report of expected.reports) {
    const selected = adapter.targets(report.targets.map((row) => row.target).join("\n"));
    assert.deepEqual(plain(adapter.evaluate(bundle, selected)), report);
    cells += selected.length * bundle.releases.length;
  }
  for (const [name, data] of Object.entries(cases)) {
    assert.deepEqual(plain(adapter.evaluate(adapter.prepare(data), labels)), expected.examples[name], name);
  }
  const { universal, unknown, overflow, withdrawn, sourceOnly, replacement } = expected.examples;
  assert(universal.targets.every((t) => !t.blocked.length && t.size > 0));
  for (const report of [unknown, overflow]) assert(report.targets.every((t) => !t.blocked.length && t.size === null));
  for (const report of [withdrawn, sourceOnly]) assert(report.targets.every((t) => t.blocked.length === 1 && t.size === null));
  assert(withdrawn.packages[0].cells.every((c) => c.status === "yanked"));
  assert(replacement.packages[0].cells.every((c) => c.status === "ready" && c.size === 123));

  const copy = structuredClone(sample);
  copy.local = copy.releases[0].note = copy.releases[0].files[0].url = "ignore-me";
  assert.deepEqual(plain(adapter.prepare(copy)), sample, "strip unrecognized fields");
  for (const bad of [
    null, {}, { ...sample, schema: "other" }, { ...sample, releases: [] },
    { ...sample, releases: [sample.releases[0], sample.releases[0]] },
    { ...sample, releases: Array(25).fill(sample.releases[0]) },
  ]) assert.throws(() => adapter.prepare(bad), /bundle/);
  for (const edit of [
    (r) => { r.origin = "dist"; }, (r) => { r.project = "different"; },
    (r) => { r.version = "9.0"; }, (r) => { r.files = []; },
    (r) => { r.files.push(r.files[0]); }, (r) => { r.files = Array(4097).fill(r.files[0]); },
  ]) {
    const release = structuredClone(sample.releases[0]);
    edit(release);
    assert.throws(() => adapter.prepare(release));
  }
  for (const change of [
    { filename: "../model.whl" }, { filename: "other-1-py3-none-any.whl" },
    { filename: "hdbscan-9.99.tar.gz" }, { sha256: "unverified" },
    { yanked: "false" }, { requires_python: 3 }, { uploaded: "2026-02-31T00:00:00Z" },
    { size: 0 }, { size: -1 }, { size: true }, { size: 2.5 }, { size: 2 ** 53 },
  ]) {
    const release = structuredClone(sample.releases[0]);
    Object.assign(release.files[0], change);
    assert.throws(() => adapter.prepare(release));
  }
  // Invalid lines, even after valid pins, must fail before the first read.
  for (const text of [
    "", "# only comments", "x".repeat(65537), pins + "\nscikit_learn==1",
    Array.from({ length: 25 }, (_, n) => "p" + n + "==1").join("\n"),
    ...["private", "private>=1", "private==1+local", "private==1 ; python_version<'3.13'",
      "-r private.txt", "private @ https://invalid.example", "private==1 --hash=sha256:123",
      "private[extra]==1", "private==1\\", "private==1#fragment"].map((s) => pins + "\n" + s),
  ]) await assert.rejects(adapter.lookup(text, targetText, signal), (e) =>
    ["pin", "pinsSize", "pinsCount", "conflict", "emptyPins"].includes(e.message) && !e.message.includes("private")
  );
  for (const invalid of ["", targetText + "\n3.9@bogus", targetText + "\n" + targetText, "3.9@constructor"]) {
    await assert.rejects(adapter.lookup(pins, invalid, signal), /target/);
  }
  assert.equal(calls.length, 0);

  const progress = [];
  const result = await adapter.lookup("\uFEFF" + pins + "\nScikit_Learn == v1.6.1.0  # alias", targetText, signal,
    (pin, done, total) => progress.push([pin.project, done, total]));
  assert.deepEqual(calls, sample.releases.map(endpoint));
  assert.deepEqual(progress, sample.releases.map((r, i, list) => [r.project, i, list.length]));
  assert.deepEqual(plain(result.bundle), sample);
  assert.deepEqual(plain(result.report), expected.examples.sample);
  for (const edit of [
    (x) => { x.info.name = "other"; }, (x) => { x.info.version = "9"; },
    (x) => { x.urls[0].filename = "other-1.0.zip"; }, (x) => { x.urls[0].size = -1; },
  ]) {
    let reads = 0;
    const wrong = stackIndex(expected.catalog, async () => {
      reads++;
      const data = asPyPI(sample.releases[0]);
      edit(data);
      return { data };
    });
    await assert.rejects(wrong.lookup(pins, targetText, signal), (e) => e.project === sample.releases[0].project);
    assert.equal(reads, 1, "stop at first invalid response");
  }
  console.log(cells + " stack cells match Python. Sizes, yanks, pin validation and offline lookups passed.");
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
