// Generate the README example from the same first-match inventory as the viewer.
// The host <picture> selects the animation only when the reader allows motion.
// Separate files keep that choice intact through image proxies that drop fragments.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const project = JSON.parse(fs.readFileSync(path.join(root, "study/matches.json"), "utf8"))["cargo-xwin"];
const check = process.argv.includes("--check");
const folder = process.argv.slice(2).find((arg) => arg !== "--check");
const output = path.resolve(folder || path.join(root, "docs/images"));
const releases = ["0.22.0", "0.24.1", "0.24.2", "0.25.0"];
const os = ["Windows", "Linux", "macOS"];
const platforms = [
  ["win_amd64", 0, "x64"],
  ["win32", 0, "x86"],
  ["manylinux_2_17_armv7l", 1, "ARMv7"],
  ["manylinux_2_5_i686", 1, "x86"],
  ["manylinux_2_5_x86_64", 1, "x64"],
  ["manylinux_2_17_aarch64", 1, "ARM64"],
  ["macosx_11_0_arm64", 2, "ARM64"],
  ["macosx_10_12_x86_64", 2, "x64"],
];
const times = releases.map((version) => {
  const release = project.releases[version];
  return platforms.map(([tag]) => {
    const column = project.targets.indexOf("3.12@" + tag);
    assert.ok(column >= 0, tag);
    const [file, when] = release.cells[column];
    return file ? (Date.parse(when) - Date.parse(release.first)) / 1000 : Infinity;
  });
});
const start = 300,
  end = 3600;
const counts = (time) => times.map((row) => row.filter((t) => t <= time).length);
const uploads = [
  ...new Set(
    times
      .flat()
      .filter((t) => t > start && t <= end)
      .map(Math.ceil),
  ),
].sort((a, b) => a - b);
assert.deepEqual(counts(start), [3, 5, 5, 8]);
assert.deepEqual(counts(end), [8, 5, 5, 8]);
assert.equal(uploads.length, 5);
// Time between uploads is compressed. Each state corresponds to the displayed cutoff.
const cuts = [start, ...uploads, end];
const steps = [0, 27, 35, 43, 51, 59, 68];
const pad = (n) => String(n).padStart(2, "0");
const fmt = (time) =>
  "+" + pad(Math.floor(time / 3600)) + ":" + pad(Math.floor(time / 60) % 60) + ":" + pad(time % 60);

function make(zh, mobile, dark, animate) {
  const W = mobile ? 396 : 872,
    H = mobile ? 468 : 356;
  const t = (en, cn) => (zh ? cn : en);
  const p = dark
    ? {
        bg: "#15171f",
        line: "#333642",
        ink: "#f3f4fc",
        muted: "#afb5c9",
        accent: "#b2aaff",
        ok: ["#153a34", "#62dbb6"],
        gap: ["#442730", "#ff95a9"],
        late: ["#413121", "#ffbf65"],
      }
    : {
        bg: "#ffffff",
        line: "#dfe3ed",
        ink: "#1b1b2e",
        muted: "#575d73",
        accent: "#5c46d8",
        ok: ["#e0f6ef", "#087356"],
        gap: ["#ffe9ed", "#c33757"],
        late: ["#fff0d5", "#985100"],
      };
  const svg = [],
    css = [];
  const text = (x, y, value, size = 16, weight = 500, fill = p.ink, anchor = "start", extra = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}" ${extra}>${value}</text>`;
  const line = (x, y, x2, y2, stroke = p.line) => `<path d="M${x} ${y}L${x2} ${y2}" stroke="${stroke}"/>`;
  const glyph = (kind, x, y, scale = 1) =>
    `<use xlink:href="#${kind}" transform="translate(${x} ${y}) scale(${scale})"/>`;
  function sequence(id, items) {
    if (!animate) return items[0];
    const frames = items.map((draw, i) => {
      const cls = id + i;
      const enter = steps[i],
        leave = steps[i + 1] ?? 100;
      css.push(
        `.${cls}{animation:${cls} 11s steps(1,end) 2 both}@keyframes ${cls}{` +
          (i === 0 ? "" : "0%{opacity:0}") +
          `${enter}%{opacity:1}` +
          (leave < 100 ? `${leave}%,100%{opacity:0}` : "100%{opacity:1}") +
          "}",
      );
      return `<g class="${cls}" opacity="${i ? 0 : 1}">${draw}</g>`;
    });
    return frames.join("");
  }
  function cell(version, platform, x, y, w, h) {
    const at = times[version][platform];
    function draw(kind) {
      return (
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${p[kind][0]}"/>` +
        glyph(kind, x + w / 2, y + h / 2, mobile ? 0.94 : 1)
      );
    }
    if (at <= start) return draw("ok");
    if (!Number.isFinite(at)) return draw("gap");
    if (!animate || at > end) return draw("late");
    const key = "arrival" + platform;
    const tick = steps[cuts.indexOf(Math.ceil(at))];
    css.push(
      `.${key}{animation:${key} 11s steps(1,end) 2 both}@keyframes ${key}{0%{opacity:0}${tick}%,100%{opacity:1}}`,
    );
    return draw("late") + `<g class="${key}" opacity="0">${draw("ok")}</g>`;
  }
  function score(v, x, y) {
    const draw = (n) =>
      text(x, y, n + " / 8", mobile ? 14.5 : 16, 650, n === 8 ? p.ok[1] : p.ink, "middle");
    if (counts(start)[v] === counts(end)[v]) return draw(counts(end)[v]);
    return sequence(
      "score",
      cuts.map((c) => draw(counts(c)[v])),
    );
  }

  const left = mobile ? 17 : 23;
  svg.push(
    `<rect x=".7" y=".7" rx="16" width="${W - 1.4}" height="${H - 1.4}" fill="${p.bg}" stroke="${p.line}" stroke-width="1.4"/>`,
  );
  svg.push(
    text(
      left,
      mobile ? 30 : 37,
      "cargo-xwin",
      mobile ? 20 : 22,
      700,
      p.ink,
      "start",
      'letter-spacing="-.65"',
    ),
  );
  svg.push(text(mobile ? left : 155, mobile ? 52 : 36, "CPython 3.12", mobile ? 14 : 15, 500, p.muted));
  const timeLabel = t("Time since first upload", "距首次上传");
  svg.push(
    text(
      mobile ? W - left : W - 134,
      mobile ? 25 : 36,
      timeLabel,
      mobile ? 13.5 : 14.5,
      500,
      p.muted,
      "end",
    ),
  );
  svg.push(
    sequence(
      "clock",
      cuts.map((c) =>
        text(
          W - left,
          mobile ? 51 : 37,
          fmt(c),
          mobile ? 17.5 : 18,
          650,
          p.accent,
          "end",
          'font-family="SFMono-Regular, Consolas, Liberation Mono, monospace"',
        ),
      ),
    ),
  );
  svg.push(line(left, mobile ? 68 : 59, W - left, mobile ? 68 : 59));

  if (mobile) {
    const base = 146,
      cw = 59;
    svg.push(text(left, 95, t("Platform", "平台"), 15, 550, p.muted));
    svg.push(text(left, 116, t("Matched", "已匹配"), 14, 500, p.muted));
    releases.forEach((v, j) => {
      const x = base + cw * j;
      svg.push(text(x + 27, 95, v, 15.3, 650, p.ink, "middle"));
      svg.push(score(j, x + 27, 116));
      platforms.forEach((item, i) => svg.push(cell(j, i, x, 128 + i * 35, 54, 30)));
    });
    platforms.forEach(([, group, arch], i) =>
      svg.push(text(left, 148 + i * 35, os[group] + " " + arch, 14.5, 500)),
    );
  } else {
    const lefts = platforms.map(([, group], i) => 143 + 76 * i + 10 * group);
    for (const [i, j, group] of [
      [0, 1, 0],
      [2, 5, 1],
      [6, 7, 2],
    ]) {
      const mid = (lefts[i] + lefts[j] + 70) / 2;
      svg.push(text(mid, 85, os[group], 15.7, 630, p.ink, "middle"));
    }
    svg.push(line(292, 75, 292, 112), line(606, 75, 606, 112));
    platforms.forEach(([, , arch], i) =>
      svg.push(text(lefts[i] + 35, 107, arch, 14, 500, p.muted, "middle")),
    );
    svg.push(text(left, 106, t("Release", "版本"), 15, 550, p.muted));
    svg.push(text(813, 106, t("Matched", "已匹配"), 15, 550, p.muted, "middle"));
    releases.forEach((v, j) => {
      const y = 120 + 43 * j;
      svg.push(text(left, y + 25, v, 17, 620));
      platforms.forEach((item, i) => svg.push(cell(j, i, lefts[i], y, 70, 37)));
      svg.push(score(j, 813, y + 25));
    });
  }
  const fy = H - 26;
  svg.push(line(left, fy - 27, W - left, fy - 27));
  const labels = zh ? ["已匹配", "稍后上传", "未匹配"] : ["Matched", "Arrives later", "No match"];
  const starts = mobile ? [19, 131, 268] : zh ? [26, 133, 260] : [27, 146, 292];
  ["ok", "late", "gap"].forEach((kind, i) => {
    const x = starts[i],
      y = fy - 1;
    svg.push(`<rect x="${x}" y="${y - 11}" width="22" height="22" rx="5" fill="${p[kind][0]}"/>`);
    svg.push(glyph(kind, x + 11, y, 0.79));
    svg.push(text(x + 29, y + 5, labels[i], mobile ? 13.6 : 14.4, 500, p.muted));
  });
  if (!mobile) {
    svg.push(
      text(W - 48, fy + 4, t("Explore all six releases", "查看全部六个版本"), 15, 610, p.accent, "end"),
    );
    svg.push(
      `<path d="M${W - 37} ${fy + 4}l10 -10m-9 0h9v9" fill="none" stroke="${p.accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="caption">
<title id="caption">${t("cargo-xwin on eight CPython 3.12 targets. After an hour 0.22.0 covers all eight, 0.24.1 and 0.24.2 still cover five, and 0.25.0 covers all eight.", "cargo-xwin 在八个 CPython 3.12 环境的文件匹配情况。1 小时后，0.22.0 和 0.25.0 全部匹配，0.24.1 和 0.24.2 仍然只匹配五个。")}</title>
<style>
text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",Arial,sans-serif;font-variant-numeric:tabular-nums}
text[font-family]{font-family:SFMono-Regular,Consolas,"Liberation Mono",monospace}
${css.join("\n")}
</style>
<defs>
<path id="ok" d="M-7 0l4.5 4.5L7 -5" fill="none" stroke="${p.ok[1]}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>
<path id="gap" d="M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M-3.5 0h7" fill="none" stroke="${p.gap[1]}" stroke-width="1.85" stroke-linecap="round"/>
<path id="late" d="M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M0 -4.5V0l3 2" fill="none" stroke="${p.late[1]}" stroke-width="1.85" stroke-linecap="round"/>
</defs>
${svg.join("\n")}
</svg>\n`;
}

function exportChart(filename, svg) {
  const dest = path.join(output, filename);
  if (check) {
    if (!fs.existsSync(dest) || fs.readFileSync(dest, "utf8") !== svg) {
      throw Error(filename + " is out of date. Run node scripts/coverage.cjs.");
    }
  } else {
    fs.writeFileSync(dest, svg);
  }
}

if (!check) fs.mkdirSync(output, { recursive: true });
for (const zh of [false, true]) {
  for (const mobile of [false, true]) {
    for (const dark of [false, true]) {
      const name = (zh ? "zh" : "en") + (dark ? "-dark" : "-light") + (mobile ? "-small" : "") + ".svg";
      exportChart("coverage-" + name, make(zh, mobile, dark, false));
      exportChart("timeline-" + name, make(zh, mobile, dark, true));
    }
  }
}
