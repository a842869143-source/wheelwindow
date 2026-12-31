// Exercise the shared navigation using the actual site paths and origin.
// Playwright fulfills the entire site from docs/ and denies every other URL.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const base = "https://a842869143-source.github.io/wheelwindow/";
const tools = {
  stack: ["stack.html", "dependencies", "依赖清单", "stackInput"],
  footprint: ["footprint.html", "budget", "预算", "wheelInput"],
  fileAudit: ["files.html", "digest", "摘要", "lookup"],
  history: ["trials.html", "recovery", "恢复", "lookup"],
  replay: ["index.html", "timeline", "延迟", "lookup"],
};
const assets = new Set([
  ...Object.values(tools).map(([filename]) => filename),
  "images/mark.svg", "images/dial.webp", "type/space-grotesk-latin.woff2",
]);
const canary = "private-fixture-314";
const cli = (...args) => execFileSync(process.env.PYTHON || "python",
  ["-B", "-X", "utf8", "-m", "wheelwindow", ...args],
  { cwd: root, env: { ...process.env, PYTHONPATH: path.join(root, "src") }, encoding: "utf8" });

async function controls(page, key, lang, theme) {
  const current = page.locator("nav [aria-current=page]");
  assert.equal(await current.getAttribute("id"), key);
  assert.equal(await page.locator("html").getAttribute("lang"), lang === "zh" ? "zh-CN" : "en");
  assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
  const links = await page.locator("nav a").evaluateAll(nodes => nodes.map(n => [n.id,n.href]));
  assert.deepEqual(links.map(([id])=>id), Object.keys(tools));
  for (const [id,href] of links) {
    assert(href.startsWith(base + tools[id][0]), key+" links to "+id+" via "+href);
    if (id !== key) assert.equal(new URL(href).searchParams.get("lang"), lang, key+" lang → "+id);
    assert(!href.includes(canary));
  }
  await page.evaluate(() => document.fonts.ready);
  const errors = await page.evaluate(() => {
    const problems = [];
    const areas = [".brand", "nav", ".utilities"].map(selector=>document.querySelector(selector).getBoundingClientRect());
    if (areas[0].right>areas[2].left+1) problems.push("brand overlaps utilities");
    if (areas[1].top < areas[2].bottom - 1 && areas[1].right > areas[2].left+1) problems.push("nav overlaps utilities");
    for (const el of document.querySelectorAll(".bar, .bar a, .bar button, .bar nav, .bar .utilities")) {
      const rect = el.getBoundingClientRect();
      if (!rect.width) continue;
      if (rect.left < -1 || rect.right > document.documentElement.clientWidth + 1 ||
          el.scrollWidth>el.clientWidth+2) problems.push(el.id || el.className);
    }
    return problems;
  });
  assert.deepEqual(errors, [], key+" "+lang+" header at "+page.viewportSize().width);
}

async function finder(page, key, lang) {
  const search = page.locator("#toolText");
  const menu = page.locator("#toolbox");
  const options = menu.locator("[role=option]");
  const active = async () => {
    const selected = menu.locator("[aria-selected=true]");
    const id = await selected.getAttribute("id");
    assert.equal(await search.getAttribute("aria-activedescendant"),id);
    return id;
  };
  await page.focus("#lang");
  await page.keyboard.press("Control+k");
  assert(await menu.isVisible());
  assert(await search.evaluate(e=>e===document.activeElement));
  assert((await options.count())>=7);
  const first = await active();
  await search.press("ArrowUp");
  assert.equal(await active(),await options.last().getAttribute("id"));
  await search.press("ArrowDown");
  assert.equal(await active(),first);
  await search.press("ArrowDown");
  assert.notEqual(await active(),first);
  const keywords = Object.entries(tools).map(([id,[,en,zh]])=>[id,lang==="en" ? en.toUpperCase() : zh]);
  // Both spellings of the digest and common Chinese task names should work
  // independent of the current language. Space-separated terms narrow results.
  keywords.push(["fileAudit","SHA-256"],["fileAudit","sha256"],["footprint","重复文件"],
    ["footprint","duplicate files"],["stack","依赖检查"],["footprint","体积分析"]);
  for (const [id,keyword] of keywords) {
    await search.fill(keyword);
    // An exact match for the current page can also offer its primary action.
    const target = await page.locator("#"+id+" span").first().textContent();
    const names = await options.locator("strong").allTextContents();
    assert(names.includes(target),"missing "+id+" via "+keyword);
    if (id !== key) assert.equal(names.length,1,"ambiguous keyword "+keyword);
    await active();
  }
  await search.fill(canary);
  assert.equal(await options.count(),0);
  assert(await page.locator("#emptyTools").isVisible());
  assert.equal(await search.getAttribute("aria-activedescendant"),null);
  await search.press("Enter");
  assert(await menu.isVisible());
  await search.press("Escape");
  assert(!await menu.isVisible());
  assert(await page.locator("#lang").evaluate(e=>e===document.activeElement));

  await page.click("#findTool");
  assert.equal(await search.inputValue(),"");
  const overflow = await menu.evaluate(el=>[el,...el.querySelectorAll("[role=option],.tool-search,.tool-help")]
    .filter(node=>node.scrollWidth>node.clientWidth+2).map(node=>node.id||node.className));
  assert.deepEqual(overflow,[],key+" "+lang+" palette at "+page.viewportSize().width);
  await page.click("#closeTools");
  assert(await page.locator("#findTool").evaluate(e=>e===document.activeElement));

  // The primary action is a dialog. A second shortcut should not obscure it.
  await page.keyboard.press("Meta+k");
  await search.fill(lang==="en" ? "new" : "新建");
  await search.press("Enter");
  const form = page.locator("#"+tools[key][3]);
  await form.waitFor();
  assert(!await menu.isVisible());
  await page.keyboard.press("Control+k");
  assert(!await menu.isVisible());
  assert(await form.isVisible());
  await page.keyboard.press("Escape");
  await form.waitFor({state:"hidden"});
}

async function openTool(page, id, withKey) {
  const dest = base + tools[id][0];
  const reached = page.waitForURL(url=>url.href.startsWith(dest));
  if (withKey) {
    await page.keyboard.press("Control+k");
    await page.fill("#toolText",tools[id][2]);
    await page.keyboard.press("Enter");
  } else await page.click("#"+id);
  await reached;
  await page.waitForLoadState();
}

async function importedBundle(page) {
  const bundle = JSON.parse(fs.readFileSync(path.join(root,"src/wheelwindow/samples/tools/stack.json"),"utf8"));
  const sample = bundle.releases.find(entry=>entry.project==="joblib");
  const file = sample.files.find(item=>item.filename.endsWith(".whl"));
  file.filename = file.filename.replace("joblib-",canary.replaceAll("-","_")+"-");
  sample.project = canary;
  sample.files = [file];
  bundle.releases = [sample];
  await page.click("#newStudy");
  await page.click("#bundleMode");
  await page.setInputFiles("#bundleFile",{
    name:canary+".json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(bundle)),
  });
  await page.click("#runStack");
  await page.locator("#results th").filter({hasText:canary}).waitFor();
  await page.click("#lang");
  await page.selectOption("#quickPython","3.13");
  await controls(page,"stack","zh","dark");
  await openTool(page,"fileAudit",true);
  assert(!page.url().includes(canary));
  assert(await page.isHidden("#lookup"));
}

async function offline(page) {
  const reports = [
    cli("demo","stack","--html","-"),
    cli("demo","footprint","--html","-"),
    cli("demo","files","--html","-"),
    cli("history","src/wheelwindow/samples/cargo-xwin-0.24.2.json",
      "src/wheelwindow/samples/cargo-xwin-0.25.0.json","--offline",
      "--targets","examples/targets/cargo-xwin.txt","--html","-"),
    cli("demo","delay","--html","-"),
  ];
  for (const [index,html] of reports.entries()) {
    assert(html.includes("connect-src 'none'"));
    await page.goto("about:blank");
    await page.setContent(html);
    await page.click("#lang");
    await page.click("#theme");
    if (index !== reports.length-1) {
      assert(await page.isHidden("nav"));
      assert(await page.isHidden("#findTool"));
      await page.keyboard.press("Control+k");
      assert(await page.isHidden("#toolbox"));
    } else {
      // The historical replay deliberately links out, even in a standalone file.
      if (await page.isVisible("nav")) {
        const links = await page.locator("nav a").evaluateAll(nodes=>nodes.map(a=>a.href));
        assert(links.every(url=>url.startsWith(base)), "No broken relative links to hosted tools");
      }
    }
  }
}

async function run(browser) {
  const context = await browser.newContext({
    locale:"en-US", colorScheme:"light", reducedMotion:"reduce", serviceWorkers:"block",
    viewport:{width:1280,height:880},
  });
  const blocked = [], errors = [];
  let offlineOnly = false, layouts = 0;
  await context.route("**/*",route=>{
    const request = route.request();
    const url = request.url();
    const file = url.slice(base.length).split(/[?#]/)[0];
    if (offlineOnly || request.method()!=="GET" || !url.startsWith(base) || !assets.has(file) ||
        url.includes(canary) || JSON.stringify(request.headers()).includes(canary)) {
      blocked.push(url);
      return route.abort();
    }
    return route.fulfill({path:path.join(root,"docs",file)});
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{ if(m.type()==="error") errors.push(m.text()); });
  const start = async id=>p.goto(base+tools[id][0]+"?lang=en");
  for (const id of Object.keys(tools)) {
    await start(id);
    for (const lang of ["en","zh"]) {
      for (const width of [320,390,520,780,900,1061,1140,1251,1440]) {
        await p.setViewportSize({width,height:800});
        await controls(p,id,lang,lang==="en"?"light":"dark");
        if (width===320 || width===1440) await finder(p,id,lang);
        layouts++;
      }
      await p.click("#lang");
      await p.click("#theme");
    }
  }
  await start("footprint");
  await p.click("#lang");
  await p.click("#findTool");
  await p.fill("#toolText","theme");
  await p.click("#toolList [role=option]");
  for (const [key,shortcut] of [["stack",true],["history",false],["replay",true],["fileAudit",false],["footprint",true]]) {
    await openTool(p,key,shortcut);
    await controls(p,key,"zh","dark");
    if (key==="history") {
      // Navigating from the sample pre-fills the lookup. It must not submit it.
      await p.locator("#lookup").waitFor();
      assert.equal(await p.inputValue("#packageName"),"hdbscan");
      await p.keyboard.press("Escape");
    }
  }
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage)),["wheelwindow:appearance"]);

  // An imported JSON report can never become a public prefill, even if it
  // resembles the built-in replay or a public release.
  await start("replay");
  const report = JSON.parse(cli("demo","delay","--json","-"));
  report.release.project = canary;
  await p.setInputFiles("#file",{
    name:canary+".json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(report)),
  });
  await p.locator("#title").filter({hasText:canary}).waitFor();
  await p.click("#lang");
  await controls(p,"replay","zh","dark");
  await openTool(p,"history",true);
  assert(!p.url().includes(canary));
  assert(await p.isHidden("#lookup"));
  await start("stack");
  await importedBundle(p);
  assert(!await p.evaluate(token=>JSON.stringify([localStorage,sessionStorage]).includes(token),canary));
  offlineOnly = true;
  await p.setViewportSize({width:360,height:740});
  await offline(p);
  await context.close();
  assert.deepEqual(blocked,[]);
  assert.deepEqual(errors,[]);
  console.log(layouts+" header layouts, bilingual tool search, theme and language across five pages, local report privacy and five offline reports passed.");
}

(async()=>{
  const browser = await chromium.launch({
    channel:process.env.BROWSER_CHANNEL || "chrome", headless:true, chromiumSandbox:true,
  });
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
