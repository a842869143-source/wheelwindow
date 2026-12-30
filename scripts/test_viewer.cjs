// Optional end-to-end checks. Run after building docs/index.html. Uses an isolated browser.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const local = file => pathToFileURL(path.join(root, file)).href;
const pageURL = local("docs/index.html");
const capture = process.argv.includes("--screenshots");

function fromCLI(args, expected = 0) {
  try {
    const result = execFileSync(process.env.PYTHON || "python", ["-B","-X","utf8","-m","wheelwindow",...args], {
      cwd: root, encoding:"utf8", env:{...process.env, PYTHONPATH:path.join(root,"src")}
    });
    assert.equal(expected,0);
    return result;
  } catch (error) {
    assert.equal(error.status,expected,error.message);
    return error.stdout;
  }
}
function metadata(release) {
  return {
    info: { name: release.project, version: release.version },
    urls: release.files.map(file=>({
      filename:file.filename, requires_python:file.requires_python,
      digests:{sha256:file.sha256}, upload_time_iso_8601:file.uploaded,
      yanked:file.yanked, packagetype:file.filename.endsWith(".whl") ? "bdist_wheel" : "sdist"
    }))
  };
}

async function run() {
  const browser = await chromium.launch({
    channel:process.env.BROWSER_CHANNEL || "chrome",headless:true,chromiumSandbox:true
  });
  try {
    const p = await browser.newPage({locale:"en-US",viewport:{width:1440,height:1040}});
    p.setDefaultTimeout(5000);
    const errors = [], requests = [];
    p.on("pageerror", error=>errors.push(error.message));
    const fixture = JSON.parse(fromCLI(["demo","delay","--json","-"])).release;
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {value:{writeText: async value => {window.copied = value;}}});
    });
    await p.route(/^https?:\/\//, async route => {
      requests.push(route.request().url());
      if (!requests.at(-1).startsWith("https://pypi.org/pypi/")) return route.abort();
      return route.fulfill({
        status:requests.at(-1).includes("/absent/") ? 404 : 200,
        headers:{"access-control-allow-origin":"*"},
        json:metadata(fixture)
      });
    });
    const text = selector => p.locator(selector).innerText();
    const example = k => p.locator("#examples button").nth(k).click();
    const checkOverflow = async () => {
      const sizes = await p.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
      assert(sizes[0] <= sizes[1], "Page overflow " + JSON.stringify(sizes));
    };

    await p.goto(pageURL+"?lang=en");
    assert.equal(await p.locator(".brand path").first().evaluate(n=>getComputedStyle(n).strokeLinecap),"butt");
    assert.equal(await text("#boardTitle"),"4 of 8 targets covered");
    assert((await text("#evidence")).includes("+05:53:21"));
    assert.equal(await p.locator(".run").count(),8);
    await p.locator("#evidence .to-event").click();
    assert.equal(await text("#elapsed"),"+05:53:21");
    assert((await text("#evidence")).includes("Wheel available"));
    await p.click("#reset");
    const original = await text("#decision");
    const initial = await p.inputValue("#scrub");
    await p.click("#playToggle");
    await p.waitForFunction(value => document.getElementById("scrub").value !== value,initial);
    await p.click("#playToggle");
    assert.equal(await p.locator("#playToggle").getAttribute("title"),"Play upload events");
    await p.click("#reset");
    assert.equal(await p.inputValue("#scrub"),initial);
    assert.equal(await text("#decision"),original);
    await p.locator(".run[aria-pressed=true]").press("ArrowUp");
    assert((await text("#evidence")).includes("manylinux_2_28_x86_64"));
    await p.locator(".run[aria-pressed=true]").press("ArrowDown");
    assert((await text("#evidence")).includes("manylinux_2_28_aarch64"));
    await p.click("#end");
    assert.equal(await text("#boardTitle"),"8 of 8 targets covered");
    await p.click("#reset");
    await p.locator("#scrub").press("Home");
    assert.equal(await text("#boardTitle"),"0 of 8 targets covered");
    assert.equal(await p.locator("#notches i").count(),8);
    assert(await p.isDisabled("#earlier"));
    for (let n = 1; n <= 8; n++) {
      await p.click("#later");
      assert.equal(await text("#boardTitle"),n+" of 8 targets covered");
      assert.equal(await p.locator("#notches .here").count(),1);
    }
    assert(await p.isDisabled("#later"));
    await p.click("#earlier");
    assert.equal(await text("#boardTitle"),"7 of 8 targets covered");
    assert.equal(await text("#decision"),original,"navigation must not change the decision");
    await p.locator("#scrub").press("End");
    await p.click("#prev");
    await p.click("#nextBtn");
    await p.click("#reset");
    await p.click("#copyEvidence");
    assert((await p.evaluate(()=>window.copied)).includes("2024-09-20T19:02:03.880702Z"));
    await p.click("#files summary");
    await p.fill("#artifacts input","missing-file-xxx");
    assert(await p.locator("#artifacts .empty").isVisible());
    await p.fill("#artifacts input","cp312-cp312-win");
    assert.equal(await p.locator("#artifacts tbody tr").count(),1);
    for (const [i, title] of ["4 of 8","3 of 8","8 of 8","4 of 5","4 of 8"].entries()) {
      await example(i);
      assert((await text("#boardTitle")).startsWith(title));
      if (i===1 || i===2) {
        const link = new URL(await p.getAttribute("#history","href"));
        assert.equal(link.hash,"#rapidfuzz");
        assert.equal(link.searchParams.get("v"),i===1 ? "3.14.4" : "3.14.5");
      }
    }
    assert((await text("#evidence")).includes("3.12@macosx_12_0_x86_64"));
    await example(5);
    assert((await text("#boardTitle")).startsWith("5 of 8"));
    assert((await text("#title")).includes("cargo-xwin"));
    await p.click("#guide");
    assert(await p.locator("#how").isVisible());
    await p.keyboard.press("Escape");

    const raw = fromCLI(["check","src/wheelwindow/samples/pyarrow-18.0.0.json",
        "--base","src/wheelwindow/samples/pyarrow-17.0.0.json","--json","-"],1);
    const upload = async body => p.setInputFiles("#file",{
      name:"report.json",mimeType:"application/json",buffer:Buffer.from(body)
    });
    await upload(raw);
    await p.locator("#filters").waitFor();
    assert.equal(new URL(await p.getAttribute("#history","href")).search,"?lang=en");
    await p.selectOption("#group","lost");
    assert.equal(await p.locator("#lanes button").count(),8);
    await p.fill("#targetSearch","aarch64");
    assert.equal(await p.locator("#lanes button").count(),0);
    assert(await p.locator("#evidence .empty").isVisible());
    assert(await p.locator("#copyEvidence").isHidden());
    await p.fill("#targetSearch","arm64");
    assert.equal(await p.locator("#lanes button").count(),4);
    await p.fill("#targetSearch","");
    await p.selectOption("#group","all");
    await p.click("#more");
    assert.equal(await text("#pageCount"),"2 / "+Math.ceil(JSON.parse(raw).rows.length/10));
    await p.click("#back");
    await upload("{}");
    await p.locator("#notice").waitFor();
    const hostile = JSON.parse(raw);
    hostile.release.project = "<img src=bad onerror=alert(0)>";
    await upload(JSON.stringify(hostile));
    await p.locator("#notice").waitFor({state:"hidden"});
    assert.equal(await p.locator("img").count(),0);
    assert.deepEqual(requests,[],"No network on JSON input or saved examples");

    await p.click("#liveBtn");
    await p.click("#submit");
    await p.locator("#lookup").waitFor({state:"hidden"});
    assert.equal(await text("#boardTitle"),"8 of 9 targets covered");
    assert.deepEqual(requests,["https://pypi.org/pypi/pandas/2.2.3/json"]);
    await p.click("#liveBtn");
    await p.fill("#project","absent");
    await p.click("#submit");
    await p.locator("#liveError").waitFor();
    assert((await text("#liveError")).includes("Version not found"));
    await p.keyboard.press("Escape");

    for (const lang of ["en","zh"]) {
      await p.setViewportSize({width:1440,height:1040});
      await p.goto(pageURL+"?lang="+lang);
      assert.equal(await p.locator("#lanes .run").count(),8);
      if (capture) {
        const folder = path.join(root,"docs/images");
        fs.mkdirSync(folder,{recursive:true});
        const bottom = await p.locator("#decision").evaluate(e=>Math.ceil(e.getBoundingClientRect().bottom)+12);
        await p.screenshot({path:path.join(folder,`replay-${lang}.png`), clip:{x:0,y:0,width:1440,height:bottom}});
      }
      for (const width of [1440,1024,946,768,621,600,390,360,320]) {
        await p.setViewportSize({width,height:840});
        await checkOverflow();
      }
      await p.selectOption("#casePicker","arm");
      assert((await text("#title")).includes("autobahn"));
      await p.click("#lang");
      assert((await text("#boardTitle")).includes("4"));
    }
    const offline = fromCLI(["demo","delay","--html","-"]);
    await p.goto("about:blank");
    await p.setContent(offline);
    assert.equal(await p.locator(".run").count(),8);
    assert(await p.locator("#liveBtn").isHidden());
    assert.equal(requests.length,2);
    await p.click("#theme");
    assert.equal(await p.locator("html").getAttribute("data-theme"),"dark");
    await p.goto(pageURL+"?lang=zh&check=1#repeat");
    assert(await p.locator("#lookup").isVisible());
    await p.keyboard.press("Escape");
    assert((await text("#title")).includes("cargo-xwin"));
    await p.goto(pageURL+"?lang=zh&check=1#delay");
    await p.waitForFunction(()=>document.title.includes("pandas"));
    assert.equal(requests.length,2);
    await p.goto(pageURL+"?lang=en&check=1#pypi?name=pandas&version=2.2.3&py=3.9&os=win32");
    assert.equal(requests.length,2,"prefill stays local");
    assert.equal(await p.inputValue("#python"),"3.9");
    assert((await text("#disclosure")).includes("win32"));
    await p.click("#submit");
    await p.locator("#lookup").waitFor({state:"hidden"});
    assert.equal(await p.locator("#lanes .run").count(),10);
    assert((await text("#evidence")).includes("3.9@win32"));
    assert((await p.getAttribute("#history","href")).includes("name=pandas"));
    await upload(JSON.stringify({...hostile, preview:true}));
    await p.locator("#notice").waitFor({state:"hidden"});
    assert(!(await p.getAttribute("#history","href")).includes("name="));
    assert.deepEqual(errors,[]);
    console.log("Viewer passed: slider, six replays, local imports, evidence, filters, query, 18 layouts and offline view.");
  } finally {
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
