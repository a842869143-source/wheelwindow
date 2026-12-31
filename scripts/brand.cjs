// Build the repository banners and Pages link preview in a local Chrome canvas.
// The product illustration is an original Cycles render from scripts/dial.py.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const sharp = require("sharp");
const root = path.resolve(__dirname, "..");
if (!process.argv[2]) throw Error("Pass the transparent dial PNG created by scripts/dial.py.");
const mark = path.join(root, "src/wheelwindow/assets/mark.svg");
const output = path.resolve(
  process.argv.slice(3).find((arg) => !arg.startsWith("--")) || path.join(root, "docs/images"),
);
const textures = {
  font: fs.readFileSync(path.join(root, "docs/type/space-grotesk-latin.woff2")).toString("base64"),
  dial: fs.readFileSync(process.argv[2]).toString("base64"),
};

// Derive the cover's grid from the report embedded in the shipped site.
const site = fs.readFileSync(path.join(root,"docs/stack.html"),"utf8");
const {report} = JSON.parse(site.match(/<script id="payload" type="application\/json">([^<]+)<\/script>/)[1]);
const labels = {
  manylinux_2_28_x86_64: "Linux x64",
  manylinux_2_28_aarch64: "Linux ARM64",
  macosx_12_0_arm64: "macOS ARM64",
  win_amd64: "Windows x64",
};
const summary = report.targets.map(({target, ready}, i) => {
  const [py, os] = target.split("@");
  if (!labels[os] || py !== "3.12") throw Error("Review the platform labels.");
  return {name:labels[os], ready, status:report.packages.map(p=>p.cells[i].status === "ready")};
});
if (summary.length!==4 || report.packages.length!==6 || report.summary.missing!==1 ||
    report.packages[0].project!=="hdbscan" || summary[1].status[0]) {
  throw Error("Review the public pin set before drawing the cover.");
}

function paint({ dark, social, zh, mobile, summary }) {
  const W = mobile ? 428 : social ? 1280 : 1000,
    H = mobile ? 268 : social ? 640 : 382;
  const ctx = document.querySelector("canvas").getContext("2d");
  const ratio = social ? 1 : mobile ? 3 : 2;
  ctx.canvas.width = W * ratio;
  ctx.canvas.height = H * ratio;
  ctx.scale(ratio, ratio);
  ctx.imageSmoothingQuality = "high";
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, social ? 0 : mobile ? 17 : 20);
  ctx.clip();
  function glow(x, y, w, h, stops, angle = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(w, h);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    stops.forEach(([p, color]) => grad.addColorStop(p, color));
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  const ink = dark ? "#fafaff" : "#151331";
  const copy = dark ? "#c2c2dc" : "#484660";
  const ground = dark ? "#13132a" : "#f5f6fe";
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, W, H);
  const s = mobile ? 0.52 : social ? 1.38 : 1.06;
  const x = mobile ? 338 : social ? 998 : 767,
    y = mobile ? 132 : social ? 317 : 190;
  const size = mobile ? 185 : social ? 531 : 428;
  {
    glow(
      x - 85 * s,
      y + 112 * s,
      560 * s,
      380 * s,
      [
        [0, dark ? "#4235aa" : "#d4ccff"],
        [0.61, dark ? "#2d20684f" : "#ded9ff88"],
        [1, dark ? "#1b144300" : "#ece5ff00"],
      ],
      -0.14,
    );
    glow(x + 141 * s, y - 120 * s, 260 * s, 203 * s, [
      [0, dark ? "#15485e" : "#c8f6f1"],
      [1, dark ? "#15153100" : "#e0f6ff00"],
    ]);
    ctx.save();
    const fadeMask = ctx.createLinearGradient(
      W * (mobile ? 0.45 : 0.52),
      0,
      W * (mobile ? 0.66 : 0.7),
      0,
    );
    const fineMask = ctx.createLinearGradient(
      W * (mobile ? 0.45 : 0.52),
      0,
      W * (mobile ? 0.66 : 0.7),
      0,
    );
    const inkMask = ctx.createLinearGradient(W * (mobile ? 0.45 : 0.52), 0, W * (mobile ? 0.66 : 0.7), 0);
    for (const [tone, pigment] of [
      [fadeMask, dark ? "#afa8f65e" : "#8273d259"],
      [fineMask, dark ? "#abaaf33b" : "#8a81c844"],
      [inkMask, dark ? "#9b94ef" : "#9385ef"],
    ]) {
      tone.addColorStop(0, pigment.slice(0, 7) + "00");
      tone.addColorStop(1, pigment);
    }
    const traces = new DOMMatrix()
      .translate(x - 16 * s, y + 20 * s)
      .rotate((-0.18 * 180) / Math.PI)
      .scale(s, 0.64 * s);
    for (const r of [180, 217, 274, 350]) {
      const orbit = new Path2D(),
        view = new Path2D();
      orbit.arc(0, 0, r, 0, Math.PI * 2);
      view.addPath(orbit, traces);
      ctx.strokeStyle = r === 217 ? fadeMask : fineMask;
      ctx.lineWidth = mobile ? 0.71 : 0.93;
      ctx.setLineDash(r === 274 ? [1.8, 6] : []);
      ctx.stroke(view);
    }
    ctx.setLineDash([]);
    for (const a of [-0.96, 0.65, 2.62, 3.71, 4.82]) {
      const dot = traces.transformPoint({ x: Math.cos(a) * 217, y: Math.sin(a) * 217 });
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 3.1 * s, 0, Math.PI * 2);
      ctx.fillStyle = inkMask;
      ctx.fill();
    }
    ctx.restore();
  }
  glow(
    x - 3 * s,
    y + 100 * s,
    191 * s,
    41 * s,
    [
      [0, dark ? "#040321db" : "#39208982"],
      [0.62, dark ? "#05041782" : "#53419836"],
      [1, dark ? "#08052600" : "#47358200"],
    ],
    -0.14,
  );
  glow(
    x - 10 * s,
    y + 94 * s,
    129 * s,
    23 * s,
    [
      [0, dark ? "#04011dee" : "#2213487a"],
      [1, dark ? "#01021200" : "#22114e00"],
    ],
    -0.14,
  );
  ctx.drawImage(document.getElementById("dial"), x - size / 2, y - size / 2, size, size);
  const left = mobile ? 22 : social ? 78 : 52;
  function type(value, x, y, size, weight, colour, tracking = 0, cn = false) {
    ctx.fillStyle = colour;
    ctx.font = weight + " " + size + "px " + (cn ? '"Microsoft YaHei",sans-serif' : "Space,sans-serif");
    ctx.letterSpacing = tracking + "px";
    ctx.fillText(value, x, y);
  }
  const titleSize = mobile ? 35.5 : social ? 94 : 71;
  const titleY = mobile ? 54 : social ? 178 : 96;
  type("WheelWindow",left-2,titleY,titleSize,700,ink,-.049*titleSize);
  const lines = zh
    ? mobile ? ["哪些依赖缺少", "匹配的 wheel？"] : ["哪些依赖缺少匹配的 wheel？"]
    : mobile ? ["Which packages are", "missing wheels?"] : ["Which packages are missing wheels?"];
  const subSize = mobile ? 17 : social ? 34 : 24;
  lines.forEach((line,i)=>type(line,left,titleY+(mobile?30:social?56:43)+i*22,
    subSize,zh ? 500:490,copy,zh?0:-.018*subSize,zh));

  // Six pins by four targets. Colour and shape both show the missing wheel.
  const start = mobile ? 148 : social ? 321 : 194;
  const rowH = mobile ? 22 : social ? 46 : 32;
  const label = mobile ? 12.2 : social ? 22 : 16;
  const x0 = left+(mobile?96:social?194:137);
  const dx = mobile ? 17 : social ? 58 : 43;
  const cell = mobile ? 14.5 : social ? 50 : 37;
  const cellH = mobile ? 13 : social ? 28 : 20;
  const end = x0+5*dx+cell+(mobile?35:social?90:65);
  const full = dark ? "#41cda7" : "#118d76";
  const diff = dark ? "#ff8396" : "#c83d5d";
  const action = dark ? "#b6b1ff" : "#493abc";
  type("Python 3.12",left,start,label*1.05,660,ink,-label*.015);
  ctx.textAlign = "right";
  type(zh ? "查看实测矩阵" : "Open matrix",end-label*1.16,start,label*.96,zh?530:610,action,0,zh);
  ctx.textAlign = "left";
  ctx.save();
  ctx.translate(end-label*.42,start-label*.36);
  ctx.scale(label/17,label/17);
  ctx.strokeStyle=action; ctx.lineWidth=1.8;
  ctx.lineJoin="round"; ctx.lineCap="round";
  ctx.beginPath();
  ctx.moveTo(-5,5); ctx.lineTo(5,-5);
  ctx.moveTo(-4,-5); ctx.lineTo(5,-5); ctx.lineTo(5,4);
  ctx.stroke();
  ctx.restore();
  summary.forEach(({name,ready,status},i)=>{
    const y = start + (mobile?26:social?62:42) + i*rowH;
    type(name,left,y,label,540,copy,-label*.018);
    status.forEach((ok,j)=>{
      const cx = x0+j*dx+cell/2, cy = y-label*.35;
      ctx.fillStyle = ok?full:diff;
      ctx.beginPath();
      ctx.roundRect(cx-cell/2,cy-cellH/2,cell,cellH,label*.24);
      ctx.fill();
      ctx.lineWidth = label*.115;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = dark?"#171833":"#fff";
      ctx.beginPath();
      if (ok) {
        ctx.moveTo(cx-label*.27,cy); ctx.lineTo(cx-label*.08,cy+label*.19);
        ctx.lineTo(cx+label*.28,cy-label*.20);
      } else {
        ctx.moveTo(cx-label*.24,cy);
        ctx.lineTo(cx+label*.24,cy);
      }
      ctx.stroke();
    });
    ctx.textAlign="right";
    type(ready+" / 6",end,y,label,640,ready===6?ink:diff);
    ctx.textAlign="left";
  });
  ctx.restore();
  return ctx.canvas.toDataURL("image/png").split(",")[1];
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome", chromiumSandbox: true });
  try {
    const page = await browser.newPage();
    await page.setContent(
      "<style>@font-face{font-family:Space;src:url(data:font/woff2;base64," +
        textures.font +
        ') format("woff2");font-weight:300 700}</style><canvas></canvas><img id="dial" src="data:image/png;base64,' +
        textures.dial +
        '">',
    );
    await page.evaluate(async () => {
      await document.fonts.load("700 70px Space");
      await document.fonts.load("490 22px Space");
      await document.getElementById("dial").decode();
    });
    fs.mkdirSync(output, { recursive: true });
    await sharp(process.argv[2]).resize(272).webp({ quality: 94, effort: 6 })
      .toFile(path.join(output, "dial.webp"));
    if (process.argv.includes("--dial-only")) return;
    async function save(name, options) {
      const body = Buffer.from(await page.evaluate(paint, {...options,summary}), "base64");
      const raw = sharp(body);
      const detail = await (
        options.social
          ? raw.png({ compressionLevel: 9 })
          : raw.webp({ quality: 94, smartSubsample: true, effort: 5 })
      ).toFile(path.join(output, name));
      console.log(name, detail.width, detail.height, detail.size);
    }
    for (const dark of [false, true])
      for (const zh of [false, true]) {
        const name = "cover-" + (zh ? "zh" : "en") + "-" + (dark ? "dark" : "light");
        await save(name + ".webp", { dark, zh });
        await save(name + "-small.webp", { dark, zh, mobile: true });
      }
    await save("social.png", { dark: true, social: true });
    // The app's small icons keep their flat vector shape. Only refresh them on request.
    if (process.argv.includes("--icons")) {
      fs.copyFileSync(mark, path.join(output, "mark.svg"));
      await sharp(mark, { density: 384 })
        .resize(128)
        .webp({ lossless: true })
        .toFile(path.join(path.dirname(mark), "wheel.webp"));
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
