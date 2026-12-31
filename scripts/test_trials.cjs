// Optional browser checks against static Pages files. Add --screenshots to render README art.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const root = path.resolve(__dirname,"..");
const local = pathToFileURL(path.join(root,"docs/trials.html")).href;
const cases = JSON.parse(fs.readFileSync(path.join(root,"study/projects.json"),"utf8"));
const archive = JSON.parse(fs.readFileSync(path.join(root,"study/matches.json"),"utf8"));
const releaseLink = "https://a842869143-source.github.io/wheelwindow/trials.html";

function standalone(after) {
  const snapshots=cases["cargo-xwin"].versions.map(v=>"src/wheelwindow/samples/cargo-xwin-"+v+".json");
  return execFileSync(process.env.PYTHON || "python",[
    "-B","-X","utf8","-m","wheelwindow","history",...snapshots,"--offline",
    "--targets","examples/targets/cargo-xwin.txt","--after",String(after),"--html","-"
  ],{cwd:root,encoding:"utf8",env:{...process.env,PYTHONPATH:path.join(root,"src")}});
}

async function artwork(browser) {
  // A compact export of the real table. No hand-transcribed results or interactive controls.
  const sharp = require("sharp");
  for (const lang of ["en","zh"]) for (const colorScheme of ["light","dark"]) {
    const p = await browser.newPage({colorScheme,deviceScaleFactor:2,viewport:{width:1280,height:900}});
    await p.goto(local+"?lang="+lang+"#cargo-xwin");
    await p.evaluate(async lang=>{
      await document.fonts.ready;
      const element = document.querySelector(".board");
      const title = document.createElement("span");
      title.textContent = "cargo-xwin";
      document.querySelector("#boardTitle").replaceChildren(title);
      const sub = document.createElement("span");
      sub.textContent = lang==="zh" ? "CPython 3.12   /   上传 5 分钟后" : "CPython 3.12   /   5 min after first upload";
      sub.className = "subtitle";
      title.parentElement.append(sub);
      element.querySelector(".segmented").remove();
      element.querySelector(".readout").remove();
      element.querySelector("#versionFinder").remove();
      element.querySelectorAll(".mix").forEach(node=>node.remove());
      document.querySelector("thead th:first-child").textContent = lang==="zh" ? "匹配数" : "Matched";
      document.querySelectorAll("tbody th small").forEach(node=>node.remove());
      document.querySelectorAll(".focused").forEach(node=>node.classList.remove("focused"));
      document.querySelectorAll("td button").forEach(node=>node.removeAttribute("aria-pressed"));
      const key = element.querySelector(".legend");
      key.querySelector("#help").remove();
      key.querySelector("#problemRows").remove();
      element.querySelector(".tools").append(key);
      document.querySelectorAll("body > *:not(.symbols)").forEach(node=>node.remove());
      document.body.append(element);
      const style = document.createElement("style");
      style.textContent = [
        "body{background:transparent!important}",
        ".board{width:880px;box-shadow:none;padding:17px 19px 15px;border-radius:16px}",
        ".tools{padding:0 3px 13px;min-height:0;border-bottom:1px solid var(--line)}",
        ".grid-scroll{margin:7px -3px 0;padding-bottom:0} .board .tools .legend{border:0;padding:0;margin:0;font-size:13px}",
        "#boardTitle{font-size:22px}.subtitle{font:500 14px system-ui,sans-serif;color:var(--sub);letter-spacing:0;margin-left:5px}",
        "th,td{padding:2px 3px;font-size:14px}th:first-child{width:157px}thead th{font-size:16px}",
        "thead th:first-child{padding-top:18px;font-size:14px}thead th small{font-size:13px}",
        "td button{height:26px;border-radius:6px;font-size:14px}"
      ].join("\n");
      document.head.append(style);
      await document.fonts.ready;
    },lang);
    const name = "matrix-"+lang+"-"+colorScheme+".webp";
    const image = await p.locator(".board").screenshot({omitBackground:true});
    const dest = path.join(root,"docs/images",name);
    const data = await sharp(image).webp({lossless:true,effort:6}).toFile(dest);
    console.log(name,data.width,data.height,data.size);
    // Preserve every result on narrow screens, with larger symbols instead of tiny times.
    await p.evaluate(lang=>{
      const table = document.querySelector("#matrix");
      table.style.minWidth="0";
      table.querySelectorAll("td button").forEach(b=>b.replaceChildren(b.querySelector("svg")));
      document.querySelector(".subtitle").textContent = lang==="zh" ? "CPython 3.12   /   上传 5 分钟后" : "CPython 3.12   /   +5 min";
      document.querySelector(".board").append(document.querySelector(".legend"));
      const style=document.createElement("style");
      style.textContent=[
        ".board{width:403px;padding:13px 10px 14px;border-radius:13px}",
        ".tools{padding:1px 3px 11px}#boardTitle{width:100%;font-size:20px;gap:6px}",
        "#boardTitle svg{width:18px}.subtitle{font-size:13px;margin-left:auto}",
        "th,td{padding:2px;font-size:12px}th:first-child{width:99px}",
        "th:first-child>span{padding-right:0}thead th{font-size:12px}thead th small{font-size:11px}",
        "thead th:first-child{font-size:12px;padding-top:14px}td button{height:26px;border-radius:5px}",
        "td button svg{width:17px;height:17px;stroke-width:2.7}",
        ".board:has(#matrix tbody tr:nth-child(8)) .legend{border:0;margin-top:11px;padding:0 2px;justify-content:space-between;font-size:12px;gap:6px}"
      ].join("\n");
      document.head.append(style);
    },lang);
    const compact = await p.locator(".board").screenshot({omitBackground:true});
    const small = await sharp(compact).webp({lossless:true,effort:6}).toFile(dest.replace(".webp","-small.webp"));
    console.log(name,"mobile",small.width,small.height,small.size);
    await p.close();
  }
}

async function run() {
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",headless:true,chromiumSandbox:true});
  try {
    const p=await browser.newPage({locale:"en-US",viewport:{width:1440,height:980}});
    p.setDefaultTimeout(5000);
    const errors=[], network=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",m=>{if (m.type()==="error") errors.push(m.text());});
    await p.route(/^https?:\/\//,route=>{
      network.push(route.request().url());
      return route.abort();
    });
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,"clipboard",{value:{writeText:async value=>{window.copied=value;}}});
    });
    await p.goto(local+"?lang=en");
    const text=s=>p.locator(s).innerText();
    const headers=()=>p.locator("thead small").allTextContents();
    const switchTo=key=>p.selectOption("#project",key);
    const cutoff=value=>p.click('[data-time="'+value+'"]');
    const copy=async selector=>{await p.click(selector);return p.evaluate(()=>window.copied);};
    assert.deepEqual((await headers()).slice(1),["3 / 8","3 / 8","8 / 8","5 / 8","5 / 8","8 / 8"]);
    assert((await text("#evidence")).includes("Windows x64"));
    assert.equal(await p.locator("#projects button").count(),14);
    assert.equal(await p.locator(".wheel circle.gap").count(),3);
    assert.equal(await p.locator(".wheel circle.ok").count(),5);
    assert((await text(".coverage")).includes("3 missing"));
    const selectedCell = "td button[aria-pressed=true]";
    await p.locator("#versionFinder summary").press("Enter");
    assert.equal(await text("#finderLatest"),"0.25.0");
    assert.equal(await text("#finderCommon"),"0.25.0");
    assert.equal(await text("#finderGaps .previous button"),"0.23.1");
    assert.equal(await text("#finderGaps .first-gap button"),"0.24.1");
    assert.equal(await text("#finderGaps .last-gap button"),"0.24.2");
    assert.equal(await text("#finderExceptions .late"),"0.22.0");
    await p.locator("#finderGaps .first-gap button").press("Enter");
    assert.match(await p.getAttribute(selectedCell,"title"),/0\.24\.1.*win_amd64.*No match/);
    assert(await p.locator(selectedCell).evaluate(el=>el===document.activeElement));
    await p.click("#finderGaps .return button");
    assert.match(await p.getAttribute(selectedCell,"title"),/0\.25\.0.*win_amd64.*Matched/);
    await p.click("#exports summary");
    const report = await copy("#copyReport");
    assert(report.includes("0.24.1 … 0.24.2 (2) → returned 0.25.0") && report.includes("PEP 440"));
    await p.click("#problemRows");
    await p.selectOption("#finderTarget","5");
    assert.equal(await p.locator("#matrix tbody tr").count(),8,"selecting a hidden target reveals it");
    assert.match(await p.getAttribute(selectedCell,"title"),/aarch64/);
    await p.goto(local+"?lang=en&finder=1#cargo-xwin");
    assert(await p.locator("#finderTarget").isVisible());
    assert((await copy("#share")).includes("finder=1"));
    await p.locator("#versionFinder summary").press("Escape");
    assert(await p.locator("#finderTarget").isHidden());
    await p.click("#problemRows");
    assert.equal(await p.locator("#matrix tbody tr").count(),5);
    assert.equal((await headers())[1],"3 / 8","filter keeps the original totals");
    const problemLink = await copy("#share");
    assert(problemLink.includes("problems=1"));
    await p.goto(problemLink.replace(releaseLink,local));
    assert.equal(await p.locator("#matrix tbody tr").count(),5);
    await p.click("#changes");
    assert(await p.isHidden("#problemRows"));
    assert(await p.isHidden("#versionFinder"));
    await p.click("#overview");
    await p.click("#problemRows");
    assert.equal(await p.locator("#matrix tbody tr").count(),8);
    await p.goto(local+"?lang=en");
    await p.click("#theme");
    assert.equal(await p.locator("html").getAttribute("data-theme"),"dark");
    await p.click("#theme");
    assert.equal(await p.locator("html").getAttribute("data-theme"),"light");
    await p.keyboard.press("/");
    await p.keyboard.type("sedona");
    assert.equal(await p.locator("#projects button:visible").count(),1);
    await p.keyboard.press("Enter");
    assert.equal(await text("#name"),"Apache SedonaDB");
    await p.fill("#filter","nothing-here");
    assert(await p.locator("#noResults").isVisible());
    await p.fill("#filter","");
    await p.locator('#projects button[value="cargo-xwin"]').click();
    await p.locator(".neighbors button").first().click();
    assert((await text("#evidence")).includes("win_amd64.whl"));
    await switchTo("rapidfuzz");
    assert((await p.getAttribute("#replay","href")).endsWith("#recovery"));
    await p.locator("td button[aria-pressed=true]").press("ArrowLeft");
    assert((await p.getAttribute("#replay","href")).endsWith("#partial"));
    await switchTo("cargo-xwin");
    assert((await p.getAttribute("#replay","href")).endsWith("#repeat"));
    await cutoff("3600");
    assert.equal((await headers())[1],"8 / 8");
    assert.equal(await p.locator("td .gap").count(),11);
    await cutoff("300");
    assert.equal(await p.locator("td .late").count(),5);
    const active = "td button[aria-pressed=true]";
    await p.locator(active).press("ArrowRight");
    assert((await text("#evidence")).includes("win_amd64.whl"));
    await p.locator(active).press("ArrowDown");
    assert((await text("#evidence")).includes("win32.whl"));
    await p.click("#lang");
    assert((await text("#evidence")).includes("首次匹配"));
    const shared = await copy("#share");
    assert(shared.startsWith(releaseLink+"?lang=zh"));
    await p.goto(shared.replace(releaseLink,local));
    assert((await text("#evidence")).includes("win32.whl"));
    await p.click("#prev");
    assert.equal(await text("#name"),"sgp4");
    assert((await text("#evidence")).includes("cp311-abi3"));
    await p.click("#next");
    assert.equal(await text("#name"),"cargo-xwin");
    await switchTo("lancedb");
    assert((await text("#evidence")).includes("+88:05:52"));
    await p.click("#versionFinder summary");
    assert.match(await text("#versionFinder"),/所选版本中的最新匹配/);
    await cutoff("all");
    assert((await text("#evidence")).includes("已匹配"));
    assert(await p.isHidden("#targetFull"));
    await switchTo("rapidfuzz");
    assert.equal(await p.locator("td .yanked").count(),7);
    await switchTo("grimp");
    await p.locator("tbody tr").first().locator("button").nth(2).click();
    assert((await text("#evidence")).includes("42"));
    let count=0, layouts=0;
    for (const [name, sample] of Object.entries(cases)) {
      await switchTo(name);
      const {targets,releases}=archive[name];
      const list=decodeURIComponent((await p.locator("#downloadList").getAttribute("href")).split(",")[1]);
      assert.equal(list,fs.readFileSync(path.join(root,"examples/targets",name+".txt"),"utf8").replaceAll("\r\n","\n"));
      await p.click('[data-kind="ci"]');
      const action = await copy("#copyCode");
      assert(action.includes("mode: warn") && action.includes("targets-file: "+name+".txt"));
      assert.equal(action.includes("require-sdist"),sample.sdist);
      await p.click('[data-kind="cli"]');
      for(const value of ["300","3600","all"]){
        await cutoff(value);
        const actual=await p.locator("td button").evaluateAll(buttons=>buttons.map(b=>b.className));
        const expected=targets.flatMap((_,i)=>sample.versions.map(v=>{
          const release=releases[v], [filename,utc]=release.cells[i];
          if (!filename) return utc==="yanked" || release.files===release.yanked ? "yanked":"gap";
          return value!=="all" && Date.parse(utc)-Date.parse(release.first)>Number(value)*1000 ? "late":"ok";
        }));
        assert.deepEqual(actual,expected,name+" at "+value);
        count+=actual.length;
        const command=await copy("#copyCode");
        assert(command.includes("history pypi:"+name+" --versions "+sample.versions.join(" ")));
        assert(command.endsWith("--html "+name+"-history.html"));
        assert.equal(command.includes("--require-sdist"),sample.sdist);
      }
      for (const width of [1440,1100,1051,930,765,621,600,390,360,320]) {
        await p.setViewportSize({width,height:900});
        const problems=await p.evaluate(()=>{
          const result=[];
          if (document.documentElement.scrollWidth>document.documentElement.clientWidth) result.push("document");
          const brand = document.querySelector(".brand").getBoundingClientRect();
          const controls = document.querySelector(".utilities").getBoundingClientRect();
          if (brand.right > controls.left+1) result.push("header collision");
          for(const node of document.querySelectorAll(".switcher,th:first-child,.top,.command-head,.tools,nav,#versionFinder,.finder-rail,.finder-matches")) {
            if (node.scrollWidth>node.clientWidth+2) result.push(node.className||node.tagName);
          }
          return result;
        });
        assert.deepEqual(problems,[],name+" at "+width);
        layouts++;
      }
      await p.setViewportSize({width:1280,height:950});
      await p.click("#lang");
    }
    assert.equal(count,1533);
    await p.setViewportSize({width:390,height:844});
    await switchTo("cargo-xwin");
    const noScroll=await p.locator(".grid-scroll").evaluate(e=>e.scrollWidth<=e.clientWidth+1);
    assert(noScroll,"six versions fit on a 390px phone");
    await p.click("#jump");
    assert(await p.locator("#details").evaluate(e=>e===document.activeElement));
    await p.evaluate(()=>Object.defineProperty(navigator.clipboard,"writeText",{
      value:async()=>{throw new Error("clipboard unavailable");}
    }));
    await p.click("#share");
    await p.locator("#fallback").waitFor();
    assert((await p.inputValue("#text")).startsWith(releaseLink));
    await p.click("#closeFallback");
    assert(await p.locator("#fallback").isHidden());
    await p.setViewportSize({width:1280,height:950});
    for(const after of [0,300,3600,1234567890]) {
      const raw = standalone(after);
      assert(raw.includes("connect-src 'none'"));
      assert(!raw.includes("@font-face"));
      assert(!raw.includes("og:image"));
      await p.goto("about:blank");
      await p.setContent(raw);
      assert.equal(await text("#headline"),"cargo-xwin");
      assert(await p.locator("#query").isHidden());
      if (after===300) {
        await p.setViewportSize({width:1366,height:887});
        assert(await p.locator("tbody th small").evaluateAll(labels=>labels.length>0 && labels.every(
          n=>n.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(n).lineHeight))
        )), "Keep each Python version on one line");
        await p.setViewportSize({width:390,height:844});
        assert((await p.locator(".bar").boundingBox()).height<=58,"No empty mobile navigation row in a local report");
        await p.setViewportSize({width:1280,height:950});
      }
      assert(await p.locator(".try").isHidden());
      assert(await p.locator(".flight img").evaluate(img=>img.naturalWidth>0));
      assert.equal(await p.locator("#cutoffs [aria-pressed=true]").getAttribute("data-time"),String(after));
      const note = await copy("#share");
      assert(note.includes("cargo-xwin 0.25.0"));
      assert(note.includes("+"+after+"s"));
      assert(!note.includes("https://"));
      await cutoff("all");
      assert.deepEqual((await headers()).slice(1),["8 / 8","3 / 8","8 / 8","5 / 8","5 / 8","8 / 8"]);
    }
    assert.deepEqual(network,[]);
    assert.deepEqual(errors,[]);
    console.log(count+" matching states, "+layouts+" layouts, 14 CLI and Action recipes, target files, deep links, keyboard and offline HTML passed.");
    if (process.argv.includes("--screenshots")) await artwork(browser);
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
