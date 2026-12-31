// Exercise the actual Pages build in local Chrome. No remote hosts are allowed.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { sample } = require("./check_wheel_reader.cjs");

const root = path.resolve(__dirname, "..");
const site = pathToFileURL(path.join(root, "docs/footprint.html")).href;
const demo = execFileSync(process.env.PYTHON || "python",
  ["-B", "-X", "utf8", "-m", "wheelwindow", "demo", "footprint", "--html", "-"],
  { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONPATH: path.join(root, "src") } }
).replaceAll("\r\n", "\n");
const payload = html => JSON.parse(html.match(/<script id="payload"[^>]*>(.*?)<\/script>/s)[1]);
const example = payload(demo).report;
const widths = [320, 360, 390, 440, 540, 620, 621, 710, 810, 811, 940, 941, 1024, 1140, 1280, 1440];

async function run(p) {
  p.setDefaultTimeout(7000);
  const errors = [], calls = [], overflows = [];
  let layouts = 0;
  p.on("pageerror", error => errors.push(error.message));
  p.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await p.context().route(/^https?:\/\//, route => {
    calls.push(route.request().url());
    return route.abort();
  });
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text; } } });
  });
  const click = id => p.click("#" + id);
  const text = id => p.locator("#" + id).innerText();
  const fill = (id, value) => p.fill("#" + id, String(value));
  const size = width => p.setViewportSize({ width, height: 850 });
  const upload = (id, [name, data]) => p.setInputFiles("#" + id, {
    name, mimeType: "application/zip", buffer: Buffer.from(data, "base64"),
  });
  const inspect = async () => {
    await click("inspectWheel");
    await p.locator("#wheelInput").waitFor({ state: "hidden" });
  };
  const download = async type => {
    await click("exportBtn");
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      p.locator("#downloads button").filter({ has: p.getByText(type, { exact: true }) }).click(),
    ]);
    try {
      assert.equal(file.suggestedFilename(), "wheelwindow-footprint." + type.toLowerCase());
      const body = fs.readFileSync(await file.path(), "utf8");
      for (const forbidden of ["private-fixture-marker", "unpublished browser input", "Private description",
        "fakepath", sample.candidate[1], sample.base[1]]) {
        assert(!body.includes(forbidden), type + " included a field outside the report");
      }
      return body;
    } finally {
      await file.delete();
    }
  };
  const report = async () => JSON.parse(await download("JSON"));
  const checkLayout = async description => {
    const bad = await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth) issues.push("document");
      for (const node of document.querySelectorAll([
        ".bar", "nav", ".work-head", ".work-actions", ".work-tools", ".work-tabs",
        ".footprint", ".archive", ".archive-bar", "#budgetResult", ".map-head", ".map-section",
        "#mapLegend", "#scopeStrip", "#fileSheet", "#fileDetail", "#fileEvidence", ".digest", ".path-grid",
        "#manifest", "#manifest table", "dialog[open]", "dialog[open] button", ".form-actions",
        ".input-wheels", ".mode-buttons", "#downloads",
      ].join(","))) {
        if (node.clientWidth && node.scrollWidth > node.clientWidth + 2) {
          issues.push([node.id || node.className || node.tagName, node.clientWidth, node.scrollWidth]);
        }
      }
      const chart = document.querySelector("#treemap");
      const tiles = [...chart.querySelectorAll(".tile")];
      if (tiles.length) {
        const area = tiles.reduce((total, tile) => {
          const { width, height } = tile.getBoundingClientRect();
          return total + width * height;
        }, 0);
        if (Math.abs(area / (chart.clientWidth * chart.clientHeight) - 1) > 0.01) {
          issues.push("treemap area");
        }
      }
      return issues;
    });
    if (bad.length) overflows.push([description, ...bad]);
    layouts++;
  };

  for (const scheme of ["light", "dark"]) {
    await p.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const lang of ["en", "zh"]) {
      await p.goto(site + "?lang=" + lang);
      assert.equal(await p.getAttribute("html", "data-theme"), scheme);
      assert.equal(await text("workTitle"), lang === "en" ? "Wheel size" : "体积分析");
      for (const w of widths) {
        await size(w);
        await checkLayout([scheme, lang, w].join(" "));
      }
      for (const w of [320, 390, 1024]) {
        await size(w);
        await click("newStudy");
        await checkLayout("import " + lang + " " + w);
        await click("cancelWheels");
        await click("budgetBtn");
        await checkLayout("budget " + lang + " " + w);
        await p.keyboard.press("Escape");
      }
    }
  }

  await size(1440);
  await p.goto(site + "?view=change&lang=en&unused=private-query");
  assert.equal(await p.getAttribute("#byDelta", "aria-pressed"), "true");
  const link = async () => {
    assert(await p.isVisible("#sampleLink"));
    await click("sampleLink");
    return p.evaluate(() => window.copied);
  };
  const publicUrl = "https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en";
  assert.equal(await link(), publicUrl + "&view=change");
  await click("bySize");
  assert.equal(await link(), publicUrl);
  await click("budgetBtn");
  await fill("growthBytes", 0);
  await click("applyBudget");
  assert(await p.isHidden("#sampleLink"));
  await click("budgetBtn");
  await click("removeBudget");
  const clearedLink = await p.isVisible("#sampleLink") ? await link() : null;
  await p.goto(site + "?lang=en");
  assert.deepEqual(await report(), example);
  const python = p.locator("#mapLegend button").filter({ hasText: "Python" });
  await python.click();
  const count = example.rows.filter(r => r.kind === "python" && r.size > 0).length;
  assert.equal(await text("scopeText"), "Python · " + count + " files");
  assert.equal(await python.getAttribute("aria-pressed"), "true");
  assert((await p.locator("#paths bdi").allTextContents()).every(name => name.endsWith(".py")));
  await click("removeScope");
  assert(await p.isHidden("#scopeStrip"));
  const others = p.locator("#treemap .tile.type-others");
  const hidden = Number.parseInt(await others.getAttribute("aria-label"), 10);
  assert(hidden > 1);
  await others.click();
  assert.equal(await text("scopeText"), "Other files · " + hidden + " files");
  assert((await text("range")).endsWith("/ " + hidden));
  await checkLayout("other files");
  await p.locator("#mapLegend button").filter({ hasText: "Other files" }).click();
  assert(await p.isHidden("#scopeStrip"));
  await p.goto(site + "?lang=en");
  assert.equal(await p.locator("#paths button").count(), 12);
  await click("next");
  assert.match(await text("range"), /^13–24/);
  await click("previous");
  await p.keyboard.press("/");
  assert(await p.locator("#filter").evaluate(e => e === document.activeElement));
  await fill("filter", "no-such-file");
  assert(await p.isVisible("#blank"));
  await click("clearFilters");
  assert(await p.isHidden("#blank"));
  await click("byDelta");
  assert.match(await text("mapLabel"), /absolute change/);
  await click("diffFiles");
  assert.equal(await p.locator("#diffFiles span").innerText(), String(example.rows.length - example.summary.unchanged));
  await click("repeated");
  assert.match(await text("blank"), /No repeated/);
  const tiles = p.locator("#treemap .tile");
  await tiles.first().press("ArrowRight");
  assert(await tiles.nth(1).evaluate(e => e === document.activeElement));
  const selected = (await tiles.nth(1).getAttribute("aria-label")).split(" · ")[0];
  await p.keyboard.press("Enter");
  assert.equal(await p.locator("#fileEvidence > code").first().innerText(), selected);
  await click("copyFile");
  assert((await p.evaluate(() => window.copied)).includes(selected));
  await p.click("#archiveDetails summary");
  assert((await text("manifest")).includes(example.candidate.sha256));
  assert((await text("manifest")).includes(example.base.sha256));
  await size(390);
  await p.locator("#paths button").first().click();
  assert(await p.locator("#fileDetail").evaluate(e => e === document.activeElement));

  // A single wheel has no growth policy or previous-file columns.
  await click("newStudy");
  await upload("baseFile", sample.base);
  assert(await p.isDisabled("#inspectWheel"));
  await click("clearWheels");
  await upload("candidateFile", sample.candidate);
  await inspect();
  assert.equal(await text("sourceLabel"), "Local files");
  assert(await p.isHidden("#sampleLink"));
  for (const id of ["diffFiles", "mapOptions", "changeSort"]) assert(await p.isHidden("#" + id));
  assert.deepEqual(await report(), sample.single);
  await click("budgetBtn");
  assert(await p.isHidden("#growthControl"));
  await fill("limitBytes", "1.2MB");
  await click("applyBudget");
  assert.match(await text("budgetError"), /whole number/);
  await fill("limitBytes", 1);
  await click("applyBudget");
  assert.match(await text("budgetResult"), /Over budget/);
  assert.deepEqual(await report(), sample.single_over);
  await click("budgetBtn");
  await click("removeBudget");
  assert.deepEqual(await report(), sample.single);
  await click("resetCase");
  assert(await p.isVisible("#sampleLink"));
  assert.deepEqual(await report(), example);

  // Swap an intentionally reversed pair, then compare the UI with actual CLI JSON.
  await click("newStudy");
  await upload("candidateFile", sample.base);
  await upload("baseFile", sample.candidate);
  await click("reverse");
  assert.equal(await text("candidateName"), sample.candidate[0]);
  await checkLayout("selected wheels");
  await inspect();
  assert.deepEqual(await report(), sample.clean);
  assert(await p.isHidden("#sampleLink"));
  await fill("filter", "</script>");
  assert.equal(await p.locator("#fileEvidence > code").first().innerText(), "demo_pkg/</script><img>.txt");
  assert.equal(await p.locator("#fileEvidence img").count(), 0);
  await fill("filter", "");
  await click("byDelta");
  await click("diffFiles");
  await fill("filter", "ITEM.py");
  assert.match(await text("fileEvidence"), /Same byte count, different contents/);
  const item = sample.clean.rows.find(row => row.path === "demo_pkg/item.py");
  for (const hash of [item.sha256, item.base_sha256]) assert((await text("fileEvidence")).includes(hash));
  await fill("filter", "obsolete");
  assert.match(await text("fileEvidence"), /Removed/);
  await click("allFiles");
  await fill("filter", "demo_pkg-1.0.data");
  assert.match(await text("fileEvidence"), /Previous path/);
  await fill("filter", "longlong");
  await checkLayout("long path");
  await fill("filter", "");
  await click("pathSort");
  await click("changeSort");
  assert.equal(await p.locator("#changeSort.chosen").count(), 1);
  await click("repeated");
  assert.equal(await p.locator("#paths button").count(), 2);
  const related = await p.locator("#fileEvidence .related").innerText();
  await p.locator("#fileEvidence .related").click();
  assert.equal(await p.locator("#fileEvidence > code").first().innerText(), related);
  assert.match(await text("range"), /80 B repeated/);
  await click("allFiles");
  await click("budgetBtn");
  await fill("limitBytes", "1KiB");
  await fill("growthBytes", 0);
  await click("applyBudget");
  assert.deepEqual(await report(), sample.pair);
  assert.match(await text("budgetResult"), /Over budget/);
  await click("budgetBtn");
  await fill("limitBytes", sample.inclusive.candidate.size);
  await fill("growthBytes", sample.inclusive.summary.growth);
  await click("applyBudget");
  assert.match(await text("budgetResult"), /Within budget/);
  assert.deepEqual(await report(), sample.inclusive);

  // A failed import must leave the last complete result available for export.
  await size(1280);
  await click("newStudy");
  await upload("candidateFile", sample.candidate);
  for (const [bad, reason] of [[sample.different, /same project/], [sample.tags, /platform tags/],
    [sample.invalid[0], /Cannot read/], [sample.invalid.at(-1), /Cannot read/],
    [sample.zip64[0], /ZIP64/], [sample.zip64.at(-1), /ZIP64/]]) {
    await upload("baseFile", bad);
    await click("inspectWheel");
    await p.locator("#wheelError").waitFor({ state: "visible" });
    assert.match(await text("wheelError"), reason);
    assert(await p.isEnabled("#inspectWheel"));
  }
  await click("cancelWheels");
  assert.deepEqual(await report(), sample.inclusive);
  await click("command");
  assert((await text("commands")).includes("--max-growth " + sample.inclusive.summary.max_growth));
  assert(!(await text("commands")).includes(sample.candidate[0]));
  await p.keyboard.press("Escape");
  const csv = await download("CSV");
  assert(csv.includes('"\'=formula.csv"'));
  assert(csv.includes(item.base_sha256));
  await click("lang");
  assert.equal(await p.getAttribute("html", "lang"), "zh-CN");
  assert.match(await text("budgetResult"), /符合预算/);
  const portable = await download("HTML");
  assert.deepEqual(payload(portable).report, sample.inclusive);
  assert(!portable.includes("</script><img>"));
  assert(!portable.includes("WheelReader"));
  assert(portable.includes("connect-src 'none'"));

  // Reopen both kinds of self-contained report without the hosted input adapter.
  for (const [html, expected, lang] of [[demo, example, "en"], [portable, sample.inclusive, "zh-CN"]]) {
    await p.goto("about:blank");
    await p.setContent(html);
    assert.equal(await p.getAttribute("html", "lang"), lang);
    for (const selector of ["nav", "#newStudy", "#resetCase", "#budgetBtn", "#candidateFile", "#sampleLink"]) {
      assert(await p.isHidden(selector), selector);
    }
    assert.deepEqual(await report(), expected);
    for (const w of [320, 390, 940, 1440]) {
      await size(w);
      await checkLayout("offline " + lang + " " + w);
    }
    await click("lang");
    assert.notEqual(await p.getAttribute("html", "lang"), lang);
    await click("byDelta");
    assert.equal(await p.getAttribute("#byDelta", "aria-pressed"), "true");
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(overflows, []);
  assert.equal(clearedLink, publicUrl, "Removing an example budget should restore its share link");
  console.log(layouts + " wheel layouts passed, including local files, budgets, filters, keyboard and offline exports.");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true, chromiumSandbox: true });
  try {
    await run(await browser.newPage({ locale: "en-US", serviceWorkers: "block", viewport: { width: 1440, height: 850 } }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
