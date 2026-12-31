// Run against docs/stack.html with Playwright and local Chrome. Every HTTP(S)
// request is intercepted before navigation. Only explicit mock PyPI reads pass.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const site = pathToFileURL(path.join(root, "docs/stack.html")).href;
const fixture = "src/wheelwindow/samples/tools/stack.json";
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n");
const sample = JSON.parse(read(fixture));
const pins = read("examples/stack/requirements.txt");
const targets = read("examples/stack/targets.txt");
const payload = (html) => JSON.parse(html.match(/<script id="payload"[^>]*>(.*?)<\/script>/s)[1]);
const widths = [320, 360, 390, 515, 540, 690, 710, 820, 940, 960, 1024, 1100, 1140, 1280, 1440];

function cli(status, ...args) {
  const run = spawnSync(process.env.PYTHON || "python", ["-B", "-X", "utf8", "-m", "wheelwindow", ...args], {
    cwd: root, env: { ...process.env, PYTHONPATH: path.join(root, "src") }, encoding: "utf8",
  });
  if (run.error) throw run.error;
  assert.equal(run.status, status, run.stderr);
  return run.stdout.replaceAll("\r\n", "\n");
}
const demo = cli(0, "demo", "stack", "--html", "-");
// The actual command reports a coverage gap with exit status 1. Demo mode
// always succeeds. Both render the same evidence and script on Windows and Linux.
assert.equal(cli(1, "stack", fixture, "--offline", "--targets", "examples/stack/targets.txt", "--html", "-"), demo);
const expected = payload(demo).report;

function asPyPI(r) {
  return {
    info: { name: r.project, version: r.version },
    urls: r.files.map((f) => ({
      filename: f.filename, packagetype: f.filename.endsWith(".whl") ? "bdist_wheel" : "sdist",
      requires_python: f.requires_python, yanked: f.yanked, size: f.size,
      digests: { sha256: f.sha256 }, upload_time_iso_8601: f.uploaded,
      url: "https://invalid.example/never-download",
    })).reverse(),
  };
}

async function run(p) {
  const errors = [], calls = [], overflows = [];
  p.setDefaultTimeout(5500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(m.text());
  });
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (v) => { window.copied = v; } } });
  });
  let allowed = false, missing = "";
  const endpoint = (r) => "https://pypi.org/pypi/" + r.project + "/" + r.version + "/json";
  await p.context().route(/^https?:\/\//, async (route) => {
    const request = route.request(), url = request.url(), h = request.headers();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    const release = sample.releases.find((r) => endpoint(r) === url);
    if (!allowed || !release || h.cookie || h.referer || h.authorization) {
      errors.push("Unexpected remote request or credentials");
      return route.abort();
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.method() !== "GET" || h.accept !== "application/json") errors.push("Unexpected request format");
    calls.push(url);
    if (release.project === missing) return route.fulfill({ status: 404, headers, json: {} });
    return route.fulfill({ headers, json: asPyPI(release) });
  });
  const click = (id) => p.click("#" + id);
  const text = (id) => p.locator("#" + id).innerText();
  const count = (selector) => p.locator(selector).count();
  const selected = "#results [aria-pressed=true]";
  const copy = async (selector) => {
    await p.click(selector);
    return p.evaluate(() => window.copied);
  };
  const waitForResult = async () => {
    await click("runStack");
    await p.locator("#stackInput").waitFor({ state: "hidden" });
  };
  const fail = async (message) => {
    await click("runStack");
    await p.locator("#stackError").waitFor({ state: "visible" });
    assert.match(await text("stackError"), message);
    assert(await p.isEnabled("#runStack"));
  };
  const columns = () => p.locator("#platforms th[title]").evaluateAll((headers) => headers.map((h) => h.title));
  const download = async (item, filename) => {
    await click("exportBtn");
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      p.locator("#downloads button").filter({ hasText: item }).click(),
    ]);
    try {
      assert.equal(file.suggestedFilename(), filename);
      return fs.readFileSync(await file.path(), "utf8");
    } finally { await file.delete(); }
  };
  const report = async () => JSON.parse(await download(/Full report|完整报告/, "wheelwindow-stack.json"));
  const html = () => download(/Offline report|离线报告/, "wheelwindow-stack.html");
  const bundle = async () => JSON.parse(await download(/Reusable snapshots|可重算的快照包/, "bundle.json"));
  const size = (width) => p.setViewportSize({ width, height: 850 });
  let layouts = 0;
  async function checkLayout(description) {
    const bad = await p.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth) issues.push("document");
      // The matrix scrolls horizontally. Its cells and controls must still fit.
      for (const element of document.querySelectorAll([
        ".bar", "nav", ".work-head", ".work-actions", ".overview", ".work-tools", ".work-tabs",
        "#switchTargets", "#coverage", "#matrixKey", "#pinDetail", "#pinEvidence", "#pinLinks",
        "#pins th", "#pins td", "#pins button", ".digest", "dialog[open]", "dialog[open] button",
        ".mode-buttons", ".target-picker", ".form-actions", "#downloads", ".command-block", ".field-title label",
      ].join(","))) {
        if (element.clientWidth && element.scrollWidth > element.clientWidth + 2) {
          issues.push([element.id || element.className || element.tagName, element.clientWidth, element.scrollWidth]);
        }
      }
      return issues;
    });
    if (bad.length) overflows.push([description, ...bad]);
    layouts++;
  }
  for (const scheme of ["light", "dark"]) {
    await p.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const lang of ["en", "zh"]) {
      await p.goto(site + "?lang=" + lang);
      assert.equal(await p.locator("html").getAttribute("data-theme"), scheme);
      assert.equal(await text("outcome"), lang === "en" ? "3 of 4 targets covered" : "4 个目标中 3 个覆盖完整");
      for (const w of widths) {
        await size(w);
        await checkLayout([lang, scheme, w].join(" "));
      }
      for (const w of [320, 390, 1024]) {
        await size(w);
        await click("newStudy");
        await checkLayout("pins " + lang + " " + w);
        await click("bundleMode");
        await checkLayout("bundle " + lang + " " + w);
        await click("cancelStack");
      }
    }
  }
  await size(1440);
  await p.goto(site + "?lang=en");
  assert.equal(await count("#results .match"), 24);
  assert.equal(await count("#results .problem"), 1);
  assert.equal(await text("sourceLabel"), "Example");
  assert.deepEqual(await columns(), targets.trim().split("\n"));
  assert.match(await text("pinEvidence"), /hdbscan 0\.8\.42/);
  const first = expected.packages[0].cells[1];
  const note = await copy("#copyCell");
  assert(note.includes(first.filename) && note.includes(first.sha256));
  assert.match(await p.getAttribute("#pinLinks a:first-child", "href"), /finder=1#pypi\?name=hdbscan/);
  await p.locator(selected).press("ArrowRight");
  assert.match(await p.getAttribute(selected, "aria-label"), /3\.12@macosx_12_0_arm64/);
  await p.keyboard.press("ArrowDown");
  assert.match(await text("pinEvidence"), /scikit-learn/);
  assert(await p.locator(selected).evaluate((b) => document.activeElement === b));
  await p.keyboard.press("ArrowUp");
  await p.keyboard.press("ArrowLeft");
  assert(await p.locator(selected).evaluate((b) => b.classList.contains("problem")));
  await click("blockers");
  assert.equal(await count("#results tr"), 1);
  assert.equal(await p.getAttribute("#totals td", "title"), "71,856,388 B");
  assert.deepEqual(await report(), expected, "a filter must never trim an export");
  assert.deepEqual(await bundle(), sample);
  const csv = await download(/Spreadsheet/, "wheelwindow-stack.csv");
  assert.equal(csv.trim().split("\r\n").length, 25);
  assert(csv.includes(first.sha256) && csv.includes("threadpoolctl"));
  assert.equal(await download(/Exact pins/, "requirements.txt"), pins);
  assert.equal(await download(/Target list/, "targets.txt"), targets);
  await click("exportBtn");
  const summary = await copy("#downloads button:last-child");
  assert(summary.includes("Blocked by hdbscan") && summary.includes("threadpoolctl==3.6.0"));
  await p.keyboard.press("Escape");
  await p.keyboard.press("/");
  assert(await p.locator("#filter").evaluate((e) => document.activeElement === e));
  await p.fill("#filter", "NumPy");
  assert(await p.isVisible("#blank"));
  assert(await p.isDisabled("#copyCell"));
  await click("clearFilters");
  await p.fill("#filter", "NuMpY==2.2");
  assert.equal(await count("#results tr"), 1);
  assert.match(await text("pinEvidence"), /numpy 2\.2\.6/);
  await p.fill("#filter", "");
  await click("lang");
  assert.match(await text("pinEvidence"), /匹配的文件/);
  await click("theme");
  assert.equal(await p.getAttribute("html", "data-theme"), "light");
  await size(390);
  await p.locator("#results button.problem").click();
  assert(await p.locator("#pinDetail").evaluate((e) => document.activeElement === e));
  await click("lang");
  await p.keyboard.press("Control+k");
  await p.fill("#toolText", "requirements.txt");
  assert.equal(await count("#toolList [role=option]"), 1);
  await p.keyboard.press("Escape");
  await click("command");
  const commands = await p.locator("#commands code").allTextContents();
  assert(commands.includes("wheelwindow demo stack --html stack.html"));
  assert(commands.includes("wheelwindow stack bundle.json --offline --targets targets.txt --html stack.html"));
  assert(commands.some((line) => line.includes("--pypi") && line.includes("--save-bundle bundle.json")));
  await checkLayout("local commands");
  await p.keyboard.press("Escape");
  await p.selectOption("#quickPython", "3.14t");
  assert((await columns()).every((c) => c.startsWith("3.14t@")));
  assert(await p.isVisible("#resetCase"));
  await click("editTargets");
  assert.equal(await p.getAttribute("#reuseMode", "aria-pressed"), "true");
  await p.selectOption("#targetPython", "3.12");
  await click("preset");
  assert.equal(await p.inputValue("#targetText"), targets);
  await p.selectOption("#targetPython", "3.13");
  await p.selectOption("#targetOs", "win_amd64");
  await click("addTarget");
  await click("addTarget");
  assert(await p.isVisible("#stackError"), "duplicate target");
  assert.equal(await p.inputValue("#targetText"), targets + "3.13@win_amd64\n");
  await waitForResult();
  assert.equal(await p.inputValue("#quickPython"), "");
  assert.deepEqual(await columns(), [...targets.trim().split("\n"), "3.13@win_amd64"]);
  await p.selectOption("#quickPython", "3.12");
  assert.deepEqual(await columns(), targets.trim().split("\n"), "deduplicate the same platform");
  await click("resetCase");
  assert(await p.isHidden("#resetCase"));
  assert.deepEqual(await report(), expected);

  // Import a private local annotation and a file outside the matching evidence.
  // Both must be absent from the portable report. Only the reusable bundle is
  // expected to retain the full inventory, stripped of undocumented fields.
  const sentinel = "notes-never-exported";
  const local = { schema: sample.schema, releases: structuredClone(sample.releases.slice(-2)) };
  const firstLocal = local.releases[0];
  const source = firstLocal.files.find((f) => f.filename.endsWith(".tar.gz"));
  const input = structuredClone(local);
  input.note = input.releases[0].local = input.releases[0].files[0].url = sentinel;
  const upload = (obj) => p.setInputFiles("#bundleFile", {
    name: sentinel + ".json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(obj)),
  });
  await click("newStudy");
  await click("bundleMode");
  await upload(expected);
  await fail(/cannot be rechecked/);
  await upload(input);
  await waitForResult();
  assert.equal(await text("sourceLabel"), "Saved bundle");
  assert.equal(await text("outcome"), "All targets covered");
  assert(await p.isHidden("#pinLinks"));
  assert(!await p.locator("nav a").evaluateAll((links) => links.some((a) => /joblib|threadpoolctl/.test(a.href))));
  assert.deepEqual(await bundle(), local);
  await click("blockers");
  assert(await p.isVisible("#blank"));
  await click("lang");
  await size(320);
  await click("exportBtn");
  await checkLayout("mobile export");
  await p.keyboard.press("Escape");
  const localReport = await report(), portable = await html();
  assert.equal(localReport.packages.length, 2);
  assert.equal(localReport.summary.complete, 4);
  assert.equal(payload(portable).locale, "zh");
  assert.deepEqual(payload(portable).report, localReport);
  assert.deepEqual(Object.keys(payload(portable)).sort(), ["hosted", "locale", "report", "tool", "version"]);
  for (const excluded of [source.filename, source.sha256, sentinel, first.sha256, "fetch(", "@font-face", 'id="stackInput"']) {
    assert(!portable.includes(excluded), "unexpected report content: " + excluded);
  }
  assert(portable.includes("connect-src 'none'"));
  assert.equal(portable.match(/<script>(.*?)<\/script>/s)[1], demo.match(/<script>(.*?)<\/script>/s)[1]);
  await click("lang");
  await click("resetCase");
  assert.equal(await text("sourceLabel"), "Example");
  await click("newStudy");
  await click("bundleMode");
  await upload(firstLocal);
  await p.fill("#targetText", "# wheelwindow-project: joblib\n3.12@win_amd64");
  await waitForResult();
  assert.equal(await count("#results .match"), 1);
  assert(await p.isHidden("#pinLinks"));

  // The browser reads only explicit public pins after both lists validate.
  await size(1280);
  await click("newStudy");
  await click("useSample");
  assert.equal((await p.inputValue("#pinInput")).trim(), pins.trim());
  await p.fill("#pinInput", pins + "private @ https://invalid.example/");
  await fail(/one public name==version/);
  assert(!(await text("stackError")).includes("private"));
  const fileText = "joblib==1.4.2  # " + sentinel + "\nthreadpoolctl==3.6.0\n";
  await p.setInputFiles("#pinsFile", {
    name: "requirements.txt", mimeType: "text/plain", buffer: Buffer.from(fileText),
  });
  await p.waitForFunction((s) => document.querySelector("#pinInput").value === s, fileText);
  await p.fill("#targetText", "3.12@win_amd64\n3.12@bogus");
  await fail(/supported Python version/);
  await p.fill("#targetText", targets);
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, []);
  allowed = true;
  await waitForResult();
  allowed = false;
  assert.equal(await text("sourceLabel"), "PyPI check");
  assert.deepEqual(calls, local.releases.map(endpoint));
  assert.deepEqual(await report(), localReport);
  assert.deepEqual(await bundle(), local);
  assert(!(await html()).includes(sentinel));
  assert.match(await p.getAttribute("#pinLinks a:first-child", "href"), /finder=1#pypi\?name=joblib/);
  await click("newStudy");
  await click("useSample");
  missing = sample.releases[1].project;
  allowed = true;
  await fail(/did not find this release/);
  allowed = false;
  assert((await text("stackError")).includes(missing));
  assert.deepEqual(calls, [...local.releases, ...sample.releases.slice(0, 2)].map(endpoint));
  await click("cancelStack");
  assert.deepEqual(await report(), localReport, "a failed lookup must keep the last complete result");
  assert.deepEqual(await bundle(), local, "do not expose the partial replacement");
  await p.selectOption("#quickPython", "3.13");
  assert((await columns()).every((c) => c.startsWith("3.13@")));

  // Open both types of offline export in a fresh document with no resources.
  for (const [body, data, lang] of [[portable, localReport, "zh-CN"], [demo, expected, "en"]]) {
    await p.goto("about:blank");
    await p.setContent(body);
    assert.equal(await p.getAttribute("html", "lang"), lang);
    for (const selector of ["nav", "#newStudy", "#findTool", "#pinLinks", "#switchTargets", "#resetCase"]) {
      assert(await p.isHidden(selector), selector);
    }
    assert.equal(await count("#results .match"), data.packages.length * data.targets.length);
    assert.deepEqual(await report(), data);
    await click("exportBtn");
    assert.equal(await count("#downloads button span:text-is('JSON')"), 1);
    assert.equal(await count("#downloads button span:text-is('HTML')"), 0);
    await p.keyboard.press("Escape");
    for (const w of [320, 390, 940, 1440]) {
      await size(w);
      await checkLayout("offline " + lang + " " + w);
    }
    await click("lang");
    assert.notEqual(await p.getAttribute("html", "lang"), lang);
  }
  // A host label is evidence, not a target string the CLI can parse.
  const host = spawnSync(process.env.PYTHON || "python", ["-B", "-m", "wheelwindow", "stack", fixture,
    "--target", "local", "--offline", "--html", "-"], {
    cwd: root, env: { ...process.env, PYTHONPATH: path.join(root,"src") }, encoding:"utf8",
  });
  assert([0,1].includes(host.status), host.stderr);
  await p.goto("about:blank");
  await p.setContent(host.stdout);
  await click("exportBtn");
  assert(!(await text("downloads")).includes("Target list"));
  assert((await text("exportNote")).includes("host profiles"));
  await p.keyboard.press("Escape");
  await click("command");
  assert((await text("commands")).includes("--host host-1.json"));
  assert(!(await text("commands")).includes("--targets"));
  assert.deepEqual(overflows, []);
  assert.deepEqual(errors, []);
  console.log(layouts + " stack layouts passed, including keyboard, filters, local inputs, mock PyPI, recovery and offline reports.");
}
(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, chromiumSandbox: true });
  try {
    await run(await browser.newPage({ locale: "en-US", serviceWorkers: "block", viewport: { width: 1440, height: 910 } }));
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
