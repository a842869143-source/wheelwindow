// Run with Playwright and local Chrome. All HTTP requests are intercepted.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const {fixture} = require("./check_files.cjs");
const url = pathToFileURL(path.join(__dirname,"../docs/files.html")).href;

async function test(p) {
  const errors = [], calls = [];
  p.setDefaultTimeout(6000);
  p.on("pageerror", e=>errors.push(e.message));
  p.on("console", m=>{if (m.type()==="error" && !m.text().includes("Failed to load resource")) errors.push(m.text());});
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async v=>{window.output=v;}}});
  });
  const f = fixture("lxml-6.2.1");
  let missingPage = false;
  await p.route(/^https?:\/\//,async route=>{
    const request = route.request(), address = request.url();
    assert(!request.headers().cookie && !request.headers().referer && !request.headers().authorization);
    const headers = {"access-control-allow-origin":"*","access-control-allow-headers":"*"};
    if (request.method()==="OPTIONS") return route.fulfill({headers,status:204});
    calls.push(address);
    const {data} = await f.result(address);
    if (missingPage && address.endsWith("page=2")) data.pop();
    await route.fulfill({json:data,headers});
  });
  const text = selector=>p.locator(selector).innerText();
  const count = selector=>p.locator(selector).count();
  const copy = async selector=>{
    await p.click(selector);
    return p.evaluate(()=>window.output);
  };
  const download = async selector=>{
    await p.click("#exports summary");
    const [d] = await Promise.all([p.waitForEvent("download"),p.click(selector)]);
    const body = fs.readFileSync(await d.path(),"utf8");
    await d.delete();
    return body;
  };
  const save = async selector=>JSON.parse(await download(selector));
  await p.goto(url + "?lang=en");
  assert.equal(await count("#pairs button"),3);
  assert.equal(await count(".file-row"),10);
  assert.equal(await count("#pypiRail .absent"),10);
  assert.equal(await text("#githubTotal"),"40");
  assert.equal(await text("#pypiTotal"),"30");
  assert.match(await text("#evidence"),/3\.13@win_arm64/);
  assert.match(await p.getAttribute("#history","href"),/targets=3.13%40win_arm64/);
  assert.match(await p.getAttribute("#replay","href"),/py=3.13&os=win_arm64/);
  const detail = await copy("#issue");
  assert(detail.includes("cp313-cp313-win_arm64.whl") && detail.includes("GitHub SHA-256"));
  await p.keyboard.press("/");
  assert(await p.locator("#fileSearch").evaluate(e=>e===document.activeElement));
  await p.fill("#fileSearch","cp314 win_amd64");
  assert.equal(await count(".file-row"),1);
  assert.match(await text("#evidence"),/3\.14@win_amd64/);
  await p.fill("#fileSearch","nothing");
  assert(await p.isVisible("#empty"));
  await p.click("#reset");
  assert.equal(await count(".file-row"),40);
  await p.locator(".file-row").first().press("End");
  assert(await p.locator(".file-row").last().evaluate(e=>e===document.activeElement));
  await p.keyboard.press("Enter");
  assert.equal(await count(".trace"),0);
  await p.locator("#pairs button").nth(1).click();
  assert.match(await text("#headline"),/1 hash differs/);
  assert.equal(await count(".hash"),2);
  await p.click(".file-foot a");
  assert.match(await copy("#copySnippet"),/--github lxml\/lxml --tag lxml-6\.2\.1/);
  await p.click('[data-format="ci"]');
  assert.match(await copy("#copySnippet"),/github-repository: 'lxml\/lxml'/);
  assert.match(await copy("#share"),/#lxml-6.2.1$/);
  await p.click("#filters button:last-child");
  assert.equal(await count(".file-row"),40);
  await p.click("#more");
  assert.equal(await count(".file-row"),80);
  await p.locator("#pairs button").last().click();
  assert.match(await text("#headline"),/All 40 files match/);
  await p.click("#filters button:first-child");
  assert(await p.isVisible("#empty"));
  await p.click("#reset");
  await p.click("#lang");
  assert.match(await text("#headline"),/全部一致/);
  let layouts = 0;
  const widths = [320,360,375,390,412,540,640,760,780,820,860,940,1024,1100,1140,1280,1440,1920];
  for (const colorScheme of ["dark","light"]) {
    await p.emulateMedia({colorScheme, reducedMotion:"reduce"});
    for (const lang of ["en","zh"]) {
      await p.goto(url + "?lang="+lang+"#spacy-3.8.14");
      for (const width of widths) {
        await p.setViewportSize({width,height:840});
        const overflow = await p.evaluate(()=>{
          const issues = [];
          if (document.documentElement.scrollWidth>innerWidth) issues.push("body");
          for (const el of document.querySelectorAll("nav,.bar,.manifest,.file-actions,.files-board,.tools,.file-row,.inspect,.file-code,.paired")) {
            if (el.scrollWidth>el.clientWidth+1) issues.push(el.className);
          }
          return issues;
        });
        assert.deepEqual(overflow, [],lang+" "+width);
        layouts++;
      }
    }
  }
  await p.setViewportSize({width:360,height:780});
  await p.locator(".file-row").first().click();
  assert(await p.isHidden("#detail"));
  await p.locator(".file-row").nth(2).click();
  assert(await p.isVisible("#detail"));
  await p.click("#newCheck");
  await p.fill("#packageName","https://pypi.org/project/lxml/6.2.1/#files");
  await p.fill("#repository","https://github.com/lxml/lxml/releases/tag/lxml-6.2.1");
  assert.equal(await p.inputValue("#packageName"),"lxml");
  assert.equal(await p.inputValue("#version"),"6.2.1");
  assert.equal(await p.inputValue("#repository"),"lxml/lxml");
  assert.equal(await p.inputValue("#tag"),"lxml-6.2.1");
  await p.fill("#repository","x/..");
  await p.click("#run");
  await p.locator("#formError").waitFor();
  assert.deepEqual(calls,[],"reading examples and invalid input must not initiate a lookup");
  await p.fill("#repository","lxml/lxml");
  await p.click("#run");
  await p.locator("#lookup").waitFor({state:"hidden"});
  assert.equal(calls.length,4);
  assert.match(await text("#headline"),/1 个摘要不同/);
  const shared = await copy("#share");
  assert(shared.includes("#check?name=lxml") && !shared.includes("sha256"));
  assert.deepEqual(await save("#savePypi"),f.p);
  assert.deepEqual(await save("#saveGithub"),f.g);
  const report = await save("#json");
  assert.equal(report.rows.length,164);
  assert.equal(report.summary.mismatch,1);
  const exported = await download("#saveHTML");
  assert(exported.includes("connect-src 'none'") && !exported.includes("fetch("));
  assert(!exported.includes("api.github.com") && !exported.includes("spacy-3.8"));
  const payload = JSON.parse(exported.match(/id="payload">(.+?)<\/script>/)[1]);
  assert.deepEqual(payload.cases.report.result, report);
  assert.deepEqual(Object.keys(payload.cases.report).sort(), ["checked","result"]);
  assert.equal(payload.locale,"zh");
  assert.equal(payload.live,false);
  await p.click("#exports summary");
  const note = await copy("#markdown");
  assert(note.includes("59964bed") && note.includes("70544434"));
  assert(shared.startsWith("https://a842869143-source.github.io/wheelwindow/files.html?"));
  await p.goto(url + new URL(shared).search + new URL(shared).hash);
  await p.locator("#lookup").waitFor();
  assert.equal(await p.inputValue("#tag"),"lxml-6.2.1");
  assert.equal(calls.length,4,"shared setup must wait for explicit submission");
  missingPage = true;
  await p.click("#run");
  await p.locator("#formError").waitFor();
  assert.match(await text("#formError"),/不完整/);
  assert.equal(calls.length,8);
  await p.keyboard.press("Escape");
  await p.goto("about:blank");
  await p.setViewportSize({width:320,height:760});
  await p.setContent(exported);
  assert.match(await text("#headline"),/1 个摘要不同/);
  assert.match(await text("#observation"),/离线报告/);
  assert(await p.isHidden("#saveHTML") && await p.isHidden("#newCheck"));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.click("#lang");
  assert.match(await text("#headline"),/1 hash differs/);
  assert.equal(await count(".hash"),2);
  const root = path.resolve(__dirname, "..");
  const offline = execFileSync(process.env.PYTHON || "python",
    ["-B","-X","utf8","-m","wheelwindow","demo","digest","--html","-"],
    {cwd:root,env:{...process.env,PYTHONPATH:path.join(root,"src")}, encoding:"utf8"});
  // HTML parsing normalizes Windows stdout CRLF to LF before checking the CSP.
  const script = page=>page.match(/<script>(.*?)<\/script>/s)[1].replaceAll("\r\n","\n");
  assert.equal(script(offline),script(exported));
  await p.goto("about:blank");
  await p.setContent(offline);
  assert.match(await text("#headline"),/1 hash differs/);
  assert(await p.isHidden("nav") && await p.isHidden("#again") && await p.isHidden("#share"));
  assert.equal(await count("#evidence .hash"),2);
  assert.match(await text("#observation"),/Offline report/);
  // Interleaved gaps must have the same number and widths of segments on both sides.
  const mixed = offline.replace(/(<script type="application\/json" id="payload">)(.*?)(<\/script>)/s, (_,start,data,end)=>{
    const payload = JSON.parse(data);
    const result = payload.cases.report.result;
    result.rows.forEach((row,i)=>{
      row.kind = ["github_only","pypi_only","matched","mismatch"][i % 4];
      if (i%4 === 0) row.pypi_sha256 = null;
      if (i%4 === 1) row.github_sha256 = null;
    });
    result.github_files = result.pypi_files = 123;
    Object.assign(result.summary,{matched:41,mismatch:41,github_only:41,pypi_only:41});
    return start+JSON.stringify(payload)+end;
  });
  await p.setViewportSize({width:320,height:700});
  await p.goto("about:blank");
  await p.setContent(mixed);
  const rails = await p.locator(".ruler").evaluateAll(nodes=>nodes.map(n=>[...n.children].map(i=>i.getBoundingClientRect().width)));
  assert.equal(rails[0].length,4);
  assert.deepEqual(rails[0],rails[1]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(calls.length,8,"standalone reports must not contact any server");
  assert.deepEqual(errors,[]);
  console.log(layouts+" file layouts, keyboard, filters, sharing, pagination, digests and export checks passed.");
}
async function testLimits(p) {
  p.setDefaultTimeout(6000);
  const reset = Math.floor(Date.now()/1000) + 600;
  const f = fixture("lxml-6.2.1");
  let status = 403, headers = {"x-ratelimit-remaining":"0","x-ratelimit-reset":String(reset)};
  let githubCalls = 0;
  await p.route(/^https?:\/\//,async route=>{
    const request = route.request();
    const cors = {"access-control-allow-origin":"*","access-control-allow-headers":"*",
      "access-control-expose-headers":"Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset"};
    if (request.method()==="OPTIONS") return route.fulfill({headers:cors,status:204});
    if (request.url().startsWith("https://api.github.com/")) {
      githubCalls++;
      return route.fulfill({headers:{...cors,...headers},status,body:"{}"});
    }
    const {data} = await f.result(request.url());
    return route.fulfill({headers:cors,json:data});
  });
  const query = "#check?name=lxml&version=6.2.1&repo=lxml%2Flxml&tag=lxml-6.2.1";
  const submit = async () => {
    await p.click("#run");
    await p.locator("#formError").waitFor();
    return p.innerText("#formError");
  };
  await p.goto(url + "?lang=en" + query);
  const text = await submit();
  const expected = await p.evaluate(s=>new Intl.DateTimeFormat("en",{
    month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"
  }).format(s*1000),reset);
  assert(text.replace(/\s/g,"").includes(expected.replace(/\s/g,"")));
  assert.equal(await p.inputValue("#tag"),"lxml-6.2.1");
  assert.match(await p.innerText("#openSaved"),/saved example · \d{4}-\d{2}-\d{2}/);
  assert(await p.locator("#lookup").evaluate(e=>e.scrollWidth<=e.clientWidth));
  await p.click("#openSaved");
  assert.match(await p.innerText("#observation"),/Saved example/);
  assert.match(await p.innerText("#headline"),/1 hash differs/);
  assert.equal(githubCalls,1,"opening the dated result must not trigger a retry");
  await p.goto(url + "?lang=zh" + query);
  status = 429;
  headers = {"retry-after":"120"};
  assert.match(await submit(),/当地时间/);
  assert(await p.isVisible("#openSaved"));
  await p.fill("#tag","LXML-6.2.1");
  assert(await p.isHidden("#openSaved") && await p.isHidden("#formError"));
  headers = {"x-ratelimit-remaining":"0","x-ratelimit-reset":"no-time"};
  assert.match(await submit(),/稍后再试/);
  assert(await p.isHidden("#openSaved"));
  status = 403;
  headers = {"x-ratelimit-remaining":"50","x-ratelimit-reset":String(reset)};
  await p.fill("#tag","lxml-6.2.1");
  await p.fill("#repository","another/lxml");
  assert.match(await submit(),/稍后再试/);
  assert(await p.isHidden("#openSaved"));
  assert.equal(githubCalls,4);
  console.log("GitHub rate hints, denied requests and dated offline fallback passed.");
}
(async()=>{
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",headless:true,chromiumSandbox:true});
  try {
    await test(await browser.newPage({locale:"en-US",viewport:{width:1440,height:950}}));
    await testLimits(await browser.newPage({timezoneId:"Asia/Shanghai",viewport:{width:320,height:710}}));
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
