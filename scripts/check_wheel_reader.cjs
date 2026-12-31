// Compare the browser's complete local-wheel reports to the Python implementation.
const assert = require("node:assert/strict");
const { File, Blob } = require("node:buffer");
const { execFileSync } = require("node:child_process");
const { webcrypto } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { DecompressionStream } = require("node:stream/web");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const sample = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-B", "-c", [
  "import json, sys",
  "sys.path[:0] = ['src', 'tests']",
  "from test_footprint import browser_fixtures",
  "print(json.dumps(browser_fixtures()))",
].join("\n")], { cwd: root, encoding: "utf8" }));
const code = ["preview.js", "history_index.js", "wheel_reader.js"]
  .map(file => fs.readFileSync(path.join(__dirname, file), "utf8")).join("\n");
const reader = vm.runInNewContext(code + "\n;globalThis.WheelReader", {
  Blob, DecompressionStream, TextDecoder, crypto: webcrypto,
});
const file = ([name, content]) => new File([Buffer.from(content, "base64")], name);
const plain = x => JSON.parse(JSON.stringify(x));

async function run() {
  const candidate = file(sample.candidate), base = file(sample.base);
  const single = await reader.analyze(candidate);
  assert.deepEqual(plain(single), sample.single);
  assert.deepEqual(plain(await reader.analyze(file(sample.unicode))), sample.unicode_report);
  const streamed = Buffer.from(sample.unicode[1], "base64");
  streamed[streamed.indexOf("PK\x07\x08") + 4] ^= 1;
  await assert.rejects(reader.analyze(new File([streamed], sample.unicode[0])), { code: "invalid" });
  const pair = await reader.analyze(candidate, base, { limit: "1KiB", max_growth: 0 });
  assert.deepEqual(plain(pair), sample.pair);
  const revised = reader.applyBudgets(pair, { limit: pair.candidate.size, max_growth: pair.summary.growth });
  assert.equal(revised.summary.passed, true);
  assert.deepEqual(plain(pair), sample.pair, "Changing budgets must not overwrite the original report");
  assert.deepEqual(plain(reader.applyBudgets(pair).summary.failures), []);
  assert.equal(reader.parseSize("2MiB"), 2097152);
  assert.equal(reader.parseSize("2MB"), 2000000);
  assert.equal(reader.parseSize(""), null);
  for (const size of ["1.5MiB", "20kb", "9999999999GiB", "-1", NaN]) {
    assert.throws(() => reader.parseSize(size), { code: "size" });
  }
  assert.throws(() => reader.applyBudgets(single, { max_growth: "0" }), { code: "base" });
  assert.throws(() => reader.applyBudgets(single, { limit: "0" }), { code: "size" });
  await assert.rejects(reader.analyze(candidate, file(sample.different)), { code: "project" });
  await assert.rejects(reader.analyze(candidate, file(sample.tags)), { code: "tags" });
  for (const invalid of sample.invalid) {
    await assert.rejects(reader.analyze(file(invalid)), { code: "invalid" });
  }
  for (const zip64 of sample.zip64) {
    await assert.rejects(reader.analyze(file(zip64)), { code: "zip64" });
  }
  const large = { name: candidate.name, size: 128 * 2 ** 20 + 1 };
  await assert.rejects(reader.analyze(large), { code: "bounds" });
  const raw = Buffer.from(sample.base[1], "base64");
  const mutate = (at, value) => {
    const damaged = Buffer.from(raw);
    damaged[at] = value;
    return new File([damaged], base.name);
  };
  const directory = raw.indexOf("PK\x01\x02");
  await assert.rejects(reader.analyze(mutate(directory + 8, 1)), { code: "unsupported" });
  await assert.rejects(reader.analyze(mutate(directory + 10, 12)), { code: "unsupported" });
  await assert.rejects(reader.analyze(mutate(raw.indexOf("plumless"), 0)), { code: "invalid" });
  await assert.rejects(reader.analyze(mutate(8, 8)), { code: "invalid" });
  await assert.rejects(reader.analyze(new File([raw.subarray(0, -1)], base.name)), { code: "invalid" });
  console.log("Wheel reader matched three complete Python reports and rejected invalid inputs.");
}
module.exports = { sample };
if (require.main === module) run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
