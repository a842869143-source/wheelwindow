// Capture the real offline example, with no data or styles inserted by this script.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const sharp = require("sharp");
const root = path.resolve(__dirname,"..");
const url = pathToFileURL(path.join(root,"docs/footprint.html")).href;

(async()=>{
  const browser = await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||"chrome",chromiumSandbox:true});
  try {
    const page = await browser.newPage({deviceScaleFactor:2,reducedMotion:"reduce"});
    const errors=[];
    page.on("pageerror", e=>errors.push(e.message));
    await page.route(/^https?:/, route=>{errors.push("Unexpected network request"); return route.abort();});
    for (const lang of ["en","zh"]) {
      for (const theme of ["light","dark"]) {
        for (const mobile of [false,true]) {
          const name = `size-${lang}-${theme}${mobile?"-small":""}.webp`;
          await page.setViewportSize({width:mobile?410:1240,height:920});
          await page.emulateMedia({colorScheme:theme});
          await page.goto(url+"?lang="+lang);
          await page.evaluate(()=>document.fonts.ready);
          await page.waitForSelector("#treemap .tile");
          assert.equal(await page.getAttribute("html","data-theme"),theme);
          assert.match(await page.innerText("#archiveBytes"),/165\.2/);
          assert.match(await page.innerText("#growth"),/36\.1%/);
          assert.equal(await page.getAttribute("#bySize","aria-pressed"),"true");
          const png = await page.locator(".footprint").screenshot({omitBackground:true});
          const item = await sharp(png).webp({quality:94,smartSubsample:true,effort:6})
            .toFile(path.join(root,"docs/images",name));
          console.log(name,item.width,item.height,item.size);
        }
      }
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e); process.exitCode=1;});
