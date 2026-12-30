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

// Read the same evidence as the file check instead of transcribing counts.
const pair = JSON.parse(fs.readFileSync(path.join(root,"src/wheelwindow/samples/channels/spacy-3.8.14.json"), "utf8"));
const listed = new Map(pair.pypi.files.map(f => [f.filename, f.sha256]));
const summary = {
  name: "spaCy " + pair.pypi.version,
  total: pair.github.assets.length,
  shared: pair.github.assets.filter(f => listed.has(f.name) && listed.get(f.name) === f.sha256).length
};
if (summary.shared !== listed.size || summary.total !== 40 || pair.pypi.files.some(f=>f.yanked))
  throw Error("Review the two file lists before redrawing the banner.");

function paint({ dark, social, zh, mobile, summary }) {
  const W = mobile ? 428 : social ? 1280 : 1000,
    H = mobile ? 230 : social ? 640 : 342;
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
  const s = mobile ? 0.575 : social ? 1.42 : 1;
  const x = mobile ? 336 : social ? 985 : 784,
    y = mobile ? 113 : social ? 315 : 170;
  const size = mobile ? 199 : social ? 585 : 373;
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
  const titleSize = mobile ? 36 : social ? 96 : 73;
  const titleY = mobile ? 55 : social ? 213 : 99;
  type("WheelWindow", left - 2, titleY, titleSize, 700, ink, -0.048 * titleSize);
  const lines = zh
    ? mobile ? ["GitHub 和 PyPI 的", "发行文件一致吗？"] : ["GitHub 和 PyPI 的发行文件一致吗？"]
    : mobile ? ["Do GitHub and PyPI", "list the same files?"] : ["Do GitHub and PyPI list the same files?"];
  const subSize = mobile ? 16 : social ? 31 : zh ? 23 : 24;
  lines.forEach((line, i) => type(line, left, titleY + (mobile ? 28 : social ? 59 : 44)
      + i * 22, subSize, zh ? 500 : 490, copy, zh ? 0 : -0.023 * subSize, zh));

  // A pair of aligned strips. Each pair of marks represents one real filename.
  const top = mobile ? 144 : social ? 381 : 209;
  const unit = mobile ? 13 : social ? 23 : 17;
  const x0 = left + (mobile ? 77 : social ? 160 : 119);
  const dx = mobile ? 3.65 : social ? 11 : 8.25;
  const h = mobile ? 13 : social ? 22 : 17;
  const gap = mobile ? 1.1 : social ? 3 : 2.3;
  const full = dark ? "#53d6b2" : "#0c997d";
  const diff = dark ? "#ff8a9f" : "#d94b69";
  const action = dark ? "#bab4ff" : "#5145cd";
  type(summary.name, left, top, unit, 660, ink, -unit * 0.02);
  if (!social) {
    const label = zh ? "查看核对结果" : "Inspect files";
    const end = x0 + dx * summary.total - gap;
    ctx.textAlign = "right";
    type(label, end - unit * 1.1, top, unit * .95, zh ? 550 : 630, action, 0, zh);
    ctx.textAlign = "left";
    ctx.save();
    ctx.translate(end - unit * .4, top - unit * .36);
    ctx.scale(unit / 17, unit / 17);
    ctx.strokeStyle = action;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-5, 5); ctx.lineTo(5, -5);
    ctx.moveTo(-4, -5); ctx.lineTo(5, -5); ctx.lineTo(5, 4);
    ctx.stroke();
    ctx.restore();
  }
  for (const [i, channel, n] of [[0,"GitHub",summary.total],[1,"PyPI",summary.shared]]) {
    const y = top + (mobile ? 24 : social ? 53 : 38) + i * (mobile ? 22 : social ? 41 : 30);
    type(channel, left, y, unit, 540, copy, -unit*.023);
    type(String(n), left+(mobile ? 49 : social ? 100 : 76), y, unit, 670, ink);
    for (let j=0; j<summary.total; j++) {
      const x = x0 + j * dx;
      const y0 = y - h*.84;
      const present = j<n;
      const tone = j<summary.shared ? full : diff;
      ctx.beginPath();
      ctx.roundRect(x,y0,dx-gap,h,mobile ? 0.8:1.55);
      if (present) {
        ctx.fillStyle=tone;
        ctx.fill();
      } else {
        ctx.strokeStyle=tone;
        ctx.lineWidth=mobile ? 0.7:1.1;
        ctx.stroke();
      }
    }
  }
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
