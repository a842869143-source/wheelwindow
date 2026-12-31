// End-to-end checks with PyPI intercepted. These tests never contact the network.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const trials = pathToFileURL(path.join(root, "docs/trials.html")).href;
const viewer = pathToFileURL(path.join(root, "docs/index.html")).href;
const urls = "https://a842869143-source.github.io/wheelwindow/trials.html";
const samples = path.join(root, "src/wheelwindow/samples");
const inventory = (stem) => JSON.parse(fs.readFileSync(path.join(samples, stem + ".json"), "utf8"));
const cases = JSON.parse(fs.readFileSync(path.join(root, "study/matches.json"), "utf8"));
const cargo = Object.keys(cases["cargo-xwin"].releases).map((v) => inventory("cargo-xwin-" + v));
function asIndex(releases) {
  return {
    name: releases[0].project,
    files: releases
      .flatMap((r) =>
        r.files.map((f) => ({
          filename: f.filename,
          hashes: { sha256: f.sha256 },
          yanked: f.yanked ? "" : false,
          "upload-time": f.uploaded,
          "requires-python": f.requires_python,
          url: "https://invalid.example/ignore",
        }))
      )
      .reverse(),
  };
}
function longIndex(name) {
  return {
    name,
    files: Array.from({ length: 12 }, (_, i) => ({
      filename: name + "-10.12." + i + ".post333-py3-none-any.whl",
      hashes: { sha256: "a".repeat(64) },
      yanked: i === 5 ? "withdrawn" : false,
      "upload-time": "2026-12-01T00:00:00Z",
      "requires-python": ">=3.10",
    })),
  };
}
const longName = "a".repeat(98) + "bc";
async function run() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
    chromiumSandbox: true,
  });
  try {
    const p = await browser.newPage({
      locale: "en-US",
      viewport: { width: 1440, height: 924 },
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(4200);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(m.text());
    });
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (t) => {
            window.copied = t;
          },
        },
      });
    });
    let unblock;
    await p.route(/^https?:/, async (route) => {
      const request = route.request();
      requests.push(request.url());
      const name = request.url().split("/")[4];
      assert.match(request.url(), /^https:\/\/pypi\.org\/simple\/[a-z0-9-]+\/$/);
      const headers = request.headers();
      assert.equal(headers.accept, "application/vnd.pypi.simple.v1+json");
      assert(!headers.cookie && !headers.referer);
      if (name === "cancel")
        await new Promise((resolve) => {
          unblock = resolve;
        });
      let obj;
      if (name === "cargo-xwin") obj = asIndex(cargo);
      else if (name === "pandas") obj = asIndex([inventory("pandas-2.2.3")]);
      else if (name === longName) obj = longIndex(longName);
      else if (name === "bad") obj = { name, files: [{ filename: "bad-1.tar.gz" }] };
      await route.fulfill({
        status: obj ? 200 : 404,
        contentType: "application/vnd.pypi.simple.v1+json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(obj || {}),
      });
    });
    const click = (id) => p.locator("#" + id).click();
    const text = (id) => p.locator("#" + id).innerText();
    const isSelected = async (id) => assert.equal(await p.getAttribute("#" + id, "aria-pressed"), "true");
    const copy = async (id) => {
      await click(id);
      return p.evaluate(() => window.copied);
    };
    const change = (id, v) => p.selectOption("#" + id, { label: v });
    const count = () => p.locator("tbody tr").count();
    const size = (width, height = 845) => p.setViewportSize({ width, height });
    let layouts = 0;
    async function checkLayout(label) {
      const bad = await p.evaluate(() => {
        const result = [];
        if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
          result.push("document");
        for (const el of document.querySelectorAll(
          ".bar, #pair, #pair label span, .switcher, .tools, .readout, #analysis, #milestones, #lookup, #systems, .target-builder, .target-status, .lookup-footer, .analysis-head, .inspect, .gap-list"
        )) {
          if (el.offsetWidth && el.scrollWidth > el.clientWidth + 2) result.push(el.id || el.className);
          if (el.matches("#pair label span") && el.offsetHeight > 27) result.push("wrapped label");
        }
        return result;
      });
      assert.deepEqual(bad, [], label);
      layouts++;
    }
    const widths = [1440, 1280, 1140, 993, 940, 776, 650, 620, 540, 414, 390, 360, 320];
    await p.goto(trials + "?lang=en#cargo-xwin");
    assert.match(await text("verdict"), /2\/6 ready/);
    await click("insights");
    assert.equal(await p.locator("#milestones button").count(), 3);
    assert.equal(await p.locator("#repeatGaps button").count(), 9);
    await p.locator("#repeatGaps button").last().click();
    assert.match(await text("evidence"), /ARMv7/);
    await p.fill("#afterInput", "2702");
    await p.press("#afterInput", "Enter");
    assert.match(await text("verdict"), /2\/6 ready/);
    assert.match(await text("nextTime"), /45:03/);
    await click("nextTime");
    assert.match(await text("verdict"), /3\/6 ready/);
    assert.match(await text("evidence"), /0\.22\.0-py3-none-win_amd64\.whl/);
    assert.match(await text("code"), /--after 2703/);
    assert.match(await copy("share"), /after=2703/);
    assert.match(await text("evidence"), /\+00:45:02\.407612/);
    await p.click("button[data-time='300']");
    assert.match(await text("fileCutoff"), /00:45:03/);
    await p.locator("#fileCutoff").press("Enter");
    assert.equal(await p.inputValue("#afterInput"), "2703");
    assert.equal(await p.locator("#fileCutoff").count(), 0);
    assert(await p.locator('#matrix [aria-pressed="true"]:focus').count());
    assert.match(await text("evidence"), /win_amd64\.whl/);
    await p.locator("#milestones button").first().click();
    assert.match(await text("verdict"), /1\/6 ready/);
    await p.click("button[data-time='300']");
    await change("project", "cargo-xwin");
    await click("changes");
    await isSelected("changes");
    assert.equal(await p.inputValue("#beforeVersion"), "2");
    assert.equal(await p.inputValue("#afterVersion"), "4");
    assert.equal(await p.locator("td.lost").count(), 3);
    await click("only");
    assert.equal(await count(), 3);
    const permalink = await copy("share");
    assert(
      permalink.includes("changed=1") &&
        permalink.includes("base=0.23.1") &&
        permalink.includes("head=0.24.2")
    );
    await p.goto(permalink.replace(urls, trials));
    await isSelected("changes");
    assert.equal(await count(), 3);
    await click("swapVersions");
    assert.equal(await p.locator("td.gained").count(), 3);
    await p.locator('td [aria-pressed="true"]').press("ArrowLeft");
    assert.match(await text("evidence"), /Release 0\.24\.2/);
    await change("afterVersion", "0.24.1");
    assert(await p.locator("#noChanges").isVisible());
    await click("showAll");
    assert.equal(await count(), 8);
    await change("beforeVersion", "0.22.0");
    await change("afterVersion", "0.23.1");
    assert.equal(await p.locator("td.early").count(), 5);
    await p.click("button[data-time='all']");
    assert.equal(await p.locator("td.early").count(), 0);
    await p.click("button[data-time='300']");
    await click("swapVersions");
    assert.equal(await p.locator("td.late").count(), 5);
    await click("only");
    await p.locator("#matrix tbody tr").first().locator("td button").last().click();
    await click("fileCutoff");
    assert(await p.locator("#noChanges").isVisible());
    assert(await p.locator("#showAll:focus").count());
    await click("showAll");
    await p.click("button[data-time='300']");
    await p.click("#exports summary");
    const note = await copy("copyReport");
    assert(note.includes("0.23.1 → 0.22.0") && note.includes("Now late") && note.includes("win_amd64"));
    await p.click("#exports summary");
    const saved = p.waitForEvent("download");
    await click("saveCSV");
    const download = await saved;
    const csv = fs.readFileSync(await download.path(), "utf8");
    assert.equal(csv.trim().split("\r\n").length, 49);
    assert(csv.includes('"base_version"') && csv.includes('"0.23.1","0.22.0","late"'));
    assert.equal(requests.length, 0);
    for (const lang of ["en", "zh"]) {
      if (lang === "zh") await click("lang");
      for (const width of widths) {
        await size(width);
        await checkLayout("pair " + lang + " " + width);
      }
      await click("overview");
      await click("insights");
      for (const width of widths) {
        await size(width);
        await checkLayout("milestones " + lang + " " + width);
      }
      await click("changes");
    }

    await p.goto(trials + "?lang=en&compare=1");
    assert(await p.locator("#lookup").isVisible());
    assert.equal(requests.length, 0);
    for (const w of widths) {
      await size(w);
      await checkLayout("setup " + w);
    }
    await click("listMode");
    await isSelected("listMode");
    assert.equal(await text("targetCount"), "5 / 48");
    assert.equal(await p.locator("#listPython option").count(), 10);
    const platforms = p.locator("#listPlatform optgroup option");
    const ids = await platforms.evaluateAll((options) => options.map((o) => o.value));
    assert.equal(new Set(ids).size, 48);
    assert.equal(new Set(await platforms.allTextContents()).size, 48);
    await p.selectOption("#listPlatform", "win_amd64");
    assert(await p.isDisabled("#addTarget"));
    assert.match(await text("targetFeedback"), /Already/);
    const custom = "# wheelwindow-project: cargo-xwin\n3.12@win_amd64  # selected\n";
    await p.fill("#labels", custom);
    assert(await p.isDisabled("#addTarget"));
    await p.selectOption("#listPython", "3.14t");
    await p.selectOption("#listPlatform", "manylinux_2_39_x86_64");
    await click("addTarget");
    const both = custom + "3.14t@manylinux_2_39_x86_64";
    assert.equal(await p.inputValue("#labels"), both);
    assert.equal(await text("targetCount"), "2 / 48");
    assert.match(await text("targetFeedback"), /Added 3.14t@manylinux_2_39_x86_64/);
    assert(await p.isDisabled("#addTarget"));
    for (const w of widths) {
      await size(w);
      await checkLayout("custom list " + w);
    }
    await click("quickMode");
    await click("pickAll");
    await click("listMode");
    assert.equal(await p.inputValue("#labels"), both, "preset changes must not replace edits");
    await p.fill("#labels", ids.map((os) => "3.12@" + os).join("\n"));
    assert.equal(await text("targetCount"), "48 / 48");
    assert(await p.isDisabled("#addTarget"));
    assert.match(await text("targetFeedback"), /List full/);
    await p.fill("#labels", both + "\n3.12@win_amd64");
    assert.match(await text("targetFeedback"), /duplicate/);
    assert.equal(requests.length, 0);
    await click("quickMode");
    await size(1360);
    await p.fill("#packageName", "bad/name");
    const submit = () => click("compareNow");
    const error = async (re) => {
      await submit();
      await p.locator("#queryError").waitFor({ state: "visible" });
      assert.match(await text("queryError"), re);
    };
    await error(/public PyPI/);
    await p.fill("#packageName", "cargo_Xwin");
    await click("listMode");
    await p.fill("#labels", "# wheelwindow-project: wrong\n3.12@win32");
    await error(/different project/);
    await p.fill("#labels", "3.10@constructor");
    await error(/outside the web catalog/);
    await click("quickMode");
    await p.selectOption("#recent", "0");
    await p.fill("#requested", "1.0, 1");
    await error(/distinct versions/);
    assert.equal(requests.length, 0);
    await click("closeLookup");
    await click("recheck");
    assert.equal(await p.inputValue("#packageName"), "cargo-xwin");
    assert.equal(await p.inputValue("#labels"), cases["cargo-xwin"].targets.join("\n"));
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert.equal(requests.length, 1);
    assert.deepEqual(await p.locator("thead th small").allTextContents(), [
      "Python",
      "3 / 8",
      "3 / 8",
      "8 / 8",
      "5 / 8",
      "5 / 8",
      "8 / 8",
    ]);
    assert.match(await text("verdict"), /2\/6 ready/);
    assert.equal(await p.locator("#liveProject").count(), 1);
    await click("editQuery");
    await click("quickMode");
    await p.selectOption("#pythonTag", "3.14t");
    await click("pickAll");
    await click("sourceCheck");
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert.equal(await count(), 11);
    assert.match(await text("code"), /--require-sdist/);
    assert.match(await text("evidence"), /3\.14t/);
    assert.equal(requests.length, 1, "edits reuse the same index");
    await click("changes");
    await click("only");
    await p.click("#exports summary");
    const snapshot = p.waitForEvent("download");
    await click("saveSnapshot");
    const d = await snapshot,
      snap = JSON.parse(fs.readFileSync(await d.path(), "utf8"));
    assert.deepEqual(snap, inventory(snap.project + "-" + snap.version));
    await p.click("#exports summary");
    await click("compareSnapshot");
    const loadSnapshot = (data) =>
      p.setInputFiles("#snapshotInput", {
        name: "saved.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      });
    await loadSnapshot(inventory("pandas-2.2.3"));
    await p.locator("#inventoryError").waitFor();
    assert.match(await text("inventoryError"), /same package/);
    await loadSnapshot(snap);
    await p.locator("#inventorySummary").waitFor();
    assert.match(await text("inventoryList"), /agree/);
    const partial = structuredClone(snap);
    const added = partial.files.pop();
    partial.files[0].yanked = !partial.files[0].yanked;
    partial.files[0].sha256 = "e".repeat(64);
    await loadSnapshot(partial);
    await p.locator("#inventoryList details").first().waitFor();
    const note2 = await copy("copyDelta");
    assert(
      note2.includes("1 added") &&
        note2.includes("1 changed") &&
        note2.includes(added.filename) &&
        note2.includes("SHA-256") &&
        note2.includes("Yanked")
    );
    assert.equal(requests.length, 1, "local snapshot comparison stays local");
    await click("closeInventory");
    await p.click("#exports summary");
    const settings = await copy("copySetup");
    assert(settings.includes("#pypi?name=cargo-xwin") && settings.includes("source=1"));
    await p.goto(settings.replace(urls, trials));
    await p.locator("#lookup").waitFor();
    assert.equal(requests.length, 1, "a shared query is a prefill, never an automatic request");
    assert(await p.isChecked("#sourceCheck"));
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert.equal(requests.length, 2);
    await isSelected("changes");
    assert(await p.isChecked("#only"));
    const replay = await p.getAttribute("#replay", "href");
    await p.goto(viewer + replay.slice(replay.indexOf("?")));
    assert.equal(await p.inputValue("#project"), "cargo-xwin");
    assert.equal(await p.inputValue("#version"), snap.version);
    assert.equal(await p.inputValue("#python"), "3.14t");
    assert.equal(requests.length, 2);
    await p.goto(trials + "?lang=zh&compare=1");
    await p.fill("#packageName", longName);
    await p.selectOption("#recent", "12");
    await click("pickAll");
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    for (const w of widths) {
      await size(w);
      await checkLayout("long package " + w);
    }
    await click("changes");
    for (const w of widths) {
      await size(w);
      await checkLayout("long pair " + w);
    }
    await size(1360);
    await click("query");
    await p.fill("#packageName", "bad");
    await error(/元数据/);
    await p.fill("#packageName", "absent");
    await error(/没有这个公开包/);
    await p.fill("#packageName", "cancel");
    const cancelled = p.waitForRequest(/simple\/cancel/);
    await submit();
    await cancelled;
    await click("closeLookup");
    assert(!(await p.locator("#lookup").isVisible()));
    unblock();
    await p.locator("#compareNow:enabled").waitFor({ state: "attached" });
    assert.equal(await text("name"), longName);
    await click("query");
    await p.fill("#packageName", "pandas");
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert(await p.locator("#changes").isHidden());
    assert.equal(await text("name"), "pandas");
    const beforeCustom = requests.length;
    const targets = ["3.13@macosx_15_0_arm64", "3.12@manylinux_2_28_i686"];
    const args = new URLSearchParams({ name: "cargo-xwin", targets: targets.join(",") });
    await p.goto(trials + "?lang=zh#pypi?" + args);
    await isSelected("listMode");
    assert.equal(await p.inputValue("#listPython"), "3.13");
    await click("quickMode");
    await click("listMode");
    assert.equal(await p.inputValue("#labels"), targets.join("\n"));
    await p.selectOption("#listPlatform", "macosx_15_0_arm64");
    assert(await p.isDisabled("#addTarget"));
    await p.selectOption("#listPlatform", "win_arm64");
    await click("addTarget");
    assert.match(await text("targetFeedback"), /已添加 3.13@win_arm64/);
    for (const w of widths) {
      await size(w);
      await checkLayout("自定义清单 " + w);
    }
    assert.equal(requests.length, beforeCustom);
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert.equal(await count(), 3);
    assert.equal(requests.length, beforeCustom + 1);
    await p.click("#exports summary");
    const retained = new URLSearchParams(new URL(await copy("copySetup")).hash.slice(6));
    assert.equal(retained.get("targets"), [...targets, "3.13@win_arm64"].join(","));
    // The finder follows version order but jumps to the original column.
    const explicit = new URLSearchParams({
      name: "cargo-xwin", targets: "3.12@win_amd64", versions: "0.25.0,0.24.2,0.23.1",
    });
    const beforeLookup = requests.length;
    await p.goto(trials + "?lang=en&finder=1#pypi?" + explicit);
    await p.locator("#lookup").waitFor({ state: "visible" });
    assert.equal(requests.length, beforeLookup);
    await submit();
    await p.locator("#lookup").waitFor({ state: "hidden" });
    assert.equal(await text("finderLatest"), "0.25.0");
    assert(await p.isHidden("#finderCommon"), "a single target needs one answer");
    assert.equal(await p.locator("#finderGaps .first-gap button").innerText(), "0.24.2");
    await p.click("#finderGaps .return button");
    assert.equal(await p.locator("td [aria-pressed=true]").evaluate((b) => b.parentElement.cellIndex), 1);
    assert.match(await text("evidence"), /Release 0\.25\.0/);
    assert.equal(requests.length, beforeLookup + 1);
    assert.deepEqual(errors, []);
    console.log(
      layouts +
        " responsive checks. Comparisons, waits, exports, explicit PyPI queries, privacy and error recovery passed."
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
