// Reproduce the README and preview art locally from the same pinned release evidence as the UI.
const fs = require("node:fs");
const path = require("node:path");
const {chromium} = require("playwright");
const sharp = require("sharp");
const root = path.resolve(__dirname, "..");
const asset = name=>path.join(root, "src/wheelwindow/assets", name);
const image = name=>path.join(root, "docs/images", name);
const font = fs.readFileSync(path.join(root,"docs/type/space-grotesk-latin.woff2")).toString("base64");
const mark = fs.readFileSync(asset("mark.svg"));
const study = JSON.parse(fs.readFileSync(path.join(root,"study/matches.json"),"utf8"))["cargo-xwin"];
const rings = Object.values(study.releases).map(r=>r.cells.map(([file,at])=>
  !file ? "gap" : Date.parse(at)-Date.parse(r.first)>300000 ? "late" : "ok"));

function paint({dark, social, zh, mobile, rings}) {
  const ctx = document.querySelector("canvas").getContext("2d");
  const W = mobile ? 420 : social ? 1280 : 980;
  const H = mobile ? 150 : social ? 640 : 269;
  const scale = social ? 1 : 2;
  ctx.canvas.width = W*scale;
  ctx.canvas.height = H*scale;
  ctx.scale(scale,scale);
  const palette = dark
    ? {bg:"#171920", ink:"#f6f7fc", copy:"#b9bece", ok:"#58c7a7", late:"#f0b260", gap:"#f1849a", guide:"#3f4453"}
    : {bg:"#f6f7fb", ink:"#191b24", copy:"#4d5265", ok:"#179775", late:"#df9524", gap:"#dd657d", guide:"#cfd4e2"};
  ctx.fillStyle=palette.bg;
  ctx.fillRect(0,0,W,H);
  // Six releases from the inside out. The eight arcs follow the environment list clockwise.
  ctx.save();
  ctx.translate(mobile?342:social?1006:793,H/2);
  const size=mobile?.52:social?1.81:1;
  ctx.scale(size,size);
  const tau=Math.PI*2;
  const line=(angle,r,s,width=1)=>{
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle)*r,Math.sin(angle)*r);
    ctx.lineTo(Math.cos(angle)*s,Math.sin(angle)*s);
    ctx.strokeStyle=palette.guide;
    ctx.lineWidth=width;
    ctx.stroke();
  };
  ctx.save();
  ctx.rotate(-Math.PI/2);
  for (let i=0;i<80;i++) {
    if (!mobile || i%5===0) line(i*tau/80,108,i%10===0?118:i%5===0?114:111,1.3);
  }
  rings.forEach((values,j)=>{
    const r=39+j*11.65;
    values.forEach((state,i)=>{
      const unit=tau/values.length;
      const gap=2.5/r;
      ctx.beginPath();
      ctx.arc(0,0,r,i*unit+gap,(i+1)*unit-gap);
      ctx.strokeStyle=palette[state];
      ctx.lineWidth=mobile?8.4:8.6;
      ctx.stroke();
    });
  });
  ctx.restore();
  ctx.drawImage(document.getElementById("mark"),-25,-25,50,50);
  ctx.restore();
  const x=mobile?18:social?78:54;
  const y=mobile?64:social?320:140;
  const fontSize=mobile?34:social?92:72;
  ctx.fillStyle=palette.ink;
  ctx.font="700 "+fontSize+"px Space";
  ctx.letterSpacing="-"+fontSize*.04+"px";
  ctx.fillText("WheelWindow",x-2,y);
  ctx.letterSpacing="0px";
  ctx.fillStyle=palette.copy;
  ctx.font=zh?"500 "+(mobile?14:social?30:22)+"px Microsoft YaHei, sans-serif":
    "500 "+(mobile?15:social?30:22)+"px Space";
  if (mobile&&!zh){
    ctx.fillText("Catch missing Python wheels",x,y+29);
    ctx.fillText("before release.",x,y+49);
  } else {
    ctx.fillText(zh?"发布前，找出缺失的 Python wheel":"Catch missing Python wheels before release.",
      x,y+(mobile?34:social?70:51));
  }
  return ctx.canvas.toDataURL("image/png").split(",")[1];
}

(async()=>{
  const browser=await chromium.launch({headless:true,channel:"chrome",chromiumSandbox:true});
  try {
    const page=await browser.newPage();
    await page.setContent('<style>@font-face{font-family:Space;src:url(data:font/woff2;base64,'+
      font+') format("woff2");font-weight:300 700}</style><canvas></canvas><img id="mark" src="data:image/svg+xml;base64,'+mark.toString("base64")+'">');
    await page.evaluate(async()=>{
      await document.fonts.load("700 70px Space");
      await document.fonts.load("500 22px Space");
      await document.getElementById("mark").decode();
    });
    async function save(name, options) {
      const body = Buffer.from(await page.evaluate(paint,{...options,rings}),"base64");
      const raw = sharp(body);
      const meta = await (options.social ? raw.png({compressionLevel:9}) :
        raw.webp({lossless:true,effort:6})).toFile(image(name));
      console.log(name,meta.width,meta.height,meta.size);
    }
    for (const dark of [true,false]) for (const zh of [false,true]) {
      const name = "cover-"+(zh?"zh":"en")+"-"+(dark?"dark":"light");
      await save(name+".webp",{dark,zh});
      await save(name+"-small.webp",{dark,zh,mobile:true});
    }
    await save("social.png",{dark:true,social:true});
    fs.writeFileSync(image("mark.svg"),mark);
    await sharp(mark,{density:384}).resize(128).webp({lossless:true}).toFile(asset("wheel.webp"));
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
