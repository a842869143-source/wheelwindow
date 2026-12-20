// Render the segmented wheel and wordmark locally. Run with Playwright for Node and Chrome.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const sharp = require("sharp");
const root = path.resolve(__dirname,"..");
const font = fs.readFileSync(path.join(root,"docs/type/space-grotesk-latin.woff2")).toString("base64");

function paint({dark, social, zh, art, mobile}) {
  const ctx = document.querySelector("canvas").getContext("2d");
  const W = mobile ? 420 : social ? 1280 : art ? 516 : 980;
  const H = mobile ? 170 : social ? 640 : art ? 404 : 284;
  const dpr = social ? 1 : 2;
  const tau = Math.PI * 2;
  ctx.canvas.width = W*dpr;
  ctx.canvas.height = H*dpr;
  ctx.scale(dpr,dpr);
  const tint=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
  const rgb=(value,opacity=1)=>"rgba("+value.join(",")+","+opacity+")";
  const start=dark?[12,18,38]:[242,248,255];
  const end=dark?[22,26,65]:[226,234,255];
  function linear(x,y,w,h,stops) {
    const g=ctx.createLinearGradient(x,y,w,h);
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));
    return g;
  }
  function glow(x,y,r,c,opacity){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,rgb(c,opacity));
    g.addColorStop(1,rgb(c,0));
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  if(!art){
    ctx.beginPath();
    ctx.roundRect(0,0,W,H,social?0:22);ctx.clip();
    ctx.fillStyle=linear(0,0,W,0,[rgb(start),rgb(end)]);ctx.fillRect(0,0,W,H);
    glow(W*.80,H*.81,330,[76,73,225],dark?.32:.17);
    glow(W*.60,-27,260,[8,194,190],dark?.17:.13);
    for(let i=8;i<W;i+=13)for(let j=8;j<H;j+=13){
      const str=Math.max(0,Math.min(1,(i/W-.31)*3));
      ctx.fillStyle=rgb(dark?[164,192,250]:[72,90,159],str*(dark?.28:.22));
      ctx.beginPath();ctx.arc(i,j,.72,0,tau);ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(art?W*.49:mobile?W*.799:W*.764,art?H*.52:H*.521);
  const factor = mobile ? .48 : social ? 1.35 : art ? 1.12 : .877;
  ctx.scale(factor,factor);
  ctx.rotate(-.37);
  const point=(angle,r,z)=>[Math.cos(angle)*r,.69*Math.sin(angle)*r+z];
  const ramp=dark?[[136,246,244],[23,193,191],[45,142,240],[106,98,242],[189,161,255],[111,153,252],[136,246,244]]:
    [[36,217,196],[0,173,179],[13,138,227],[63,70,205],[144,119,244],[78,121,236],[36,217,196]];
  function color(a) {
    const pos=(a/tau+1.52)%1*(ramp.length-1);
    return tint(ramp[Math.floor(pos)],ramp[Math.ceil(pos)],pos%1);
  }
  const curve=(a,b,r,z,move)=>{
    for(let j=0;j<=24;j++){
      const v=point(a+(b-a)*j/24,r,z);
      if(j===0&&move)ctx.moveTo(...v);else ctx.lineTo(...v);
    }
  };
  const line=dark?[159,190,253]:[75,88,173];
  const orbit=(r,z,alpha,lo=0,hi=tau)=>{
    ctx.beginPath();ctx.ellipse(0,z,r,r*.69,0,lo,hi);
    ctx.lineWidth=.85;ctx.strokeStyle=rgb(line,alpha);ctx.stroke();
  };
  for(const size of [181,214])orbit(size,0,.32);
  for(let i=0;i<100;i++){
    const a=tau*i/100;
    ctx.beginPath();ctx.moveTo(...point(a,181,0));
    ctx.lineTo(...point(a,i%5===0?190:184,0));
    ctx.strokeStyle=rgb(line,.44);ctx.lineWidth=i%5===0?1.15:.65;ctx.stroke();
  }
  for(const [a,r,shade] of [[.6,214,"#8c8df7"],[3.63,181,dark?"#60ded2":"#139689"],[2.8,214,"#f99765"]]){
    ctx.fillStyle=shade;ctx.beginPath();ctx.arc(...point(a,r,0),3,0,tau);ctx.fill();
  }
  // Back-to-front drawing keeps the translucent edges of each split ring visible.
  function piece(a,b,outer,inner,z,thick,col,opacity=1,lit=1){
    const darken=c=>tint(c,[13,18,67],.5);
    ctx.globalAlpha=opacity;
    const bottom=darken(col);
    const mid=(a+b)/2;
    function surface(fill,shine=.18){
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      ctx.strokeStyle=rgb([241,250,255],shine);ctx.lineWidth=.7;ctx.stroke();
    }
    const side=linear(0,z+Math.sin(mid)*outer*.69,0,z+thick+Math.sin(mid)*outer*.69,
      [rgb(tint(col,bottom,.26)),rgb(bottom)]);
    if(Math.sin(mid)<.2){
      ctx.beginPath();curve(a,b,inner,z,true);curve(b,a,inner,z+thick,false);
      surface(rgb(bottom));
    }
    for(const q of [a,b]){
      ctx.beginPath();ctx.moveTo(...point(q,outer,z));ctx.lineTo(...point(q,outer,z+thick));
      ctx.lineTo(...point(q,inner,z+thick));ctx.lineTo(...point(q,inner,z));
      surface(rgb(tint(col,bottom,q===a?.22:.52)));
    }
    if(Math.sin(mid)>-.2){
      ctx.beginPath();curve(a,b,outer,z,true);curve(b,a,outer,z+thick,false);surface(side);
    }
    const p=point(mid,inner,z),q=point(mid,outer,z);
    const sheen=linear(...p,...q,[
      rgb(tint(col,[246,253,255],.52*lit)),rgb(col),
      rgb(tint(col,[232,255,255],.20*lit)),rgb(tint(col,[240,252,255],.44*lit))]);
    ctx.beginPath();curve(a,b,outer,z,true);curve(b,a,inner,z,false);surface(sheen,.42);
    ctx.globalAlpha=1;
  }
  const slots=16, unit=tau/slots;
  const order=Array.from({length:slots},(_,i)=>i).sort((a,b)=>Math.sin(a*unit)-Math.sin(b*unit));
  if(!art)glow(0,39,155,[4,12,68],dark?.68:.22);
  for(let layer=3;layer>=0;layer--){
    const z=layer*20-37;
    orbit(137,z,.35);
    for(const i of order){
      if(i===15&&layer===0)continue;
      const angle=i*unit-.05+layer*.026;
      const col=tint(color(angle),[39,42,152],layer*.155);
      piece(angle-unit*.454,angle+unit*.454,133,69,z,layer===0?13:9,col,1-layer*.1,1-layer*.24);
    }
  }
  const a=-unit-.05;
  ctx.save();
  ctx.translate(36,-17);
  if(!art)glow(...point(a,107,-44),60,[255,155,90],.23);
  piece(a-unit*.454,a+unit*.454,133,69,-44,14,[255,136,74]);
  ctx.restore();
  ctx.restore();
  if(!art){
    const x=mobile?21:social?82:48,y=mobile?(zh?77:65):H*.49;
    ctx.fillStyle=dark?"#f4f7ff":"#111939";
    const size=mobile?37:social?94:73;
    ctx.font="700 "+size+"px Space";
    ctx.letterSpacing=-size*.059+"px";
    ctx.fillText("WheelWindow",x-3,y+6);
    ctx.font=zh?"600 "+(mobile?14:social?30:22)+"px Microsoft YaHei, sans-serif":
      "500 "+(mobile?16:social?30:22)+"px Space";
    ctx.letterSpacing=zh?"0.1px":"-0.64px";
    ctx.fillStyle=dark?"#c4cee8":"#33466a";
    if (mobile && !zh) {
      ctx.fillText("Catch missing Python wheels",x,y+36);
      ctx.fillText("before release.",x,y+57);
    } else {
      ctx.fillText(zh?"发布前，找出缺失的 Python wheel":"Catch missing Python wheels before release.",x,y+(mobile?36:social?73:52));
    }
  }
  return ctx.canvas.toDataURL("image/png").split(",")[1];
}

(async()=>{
  const browser=await chromium.launch({headless:true,channel:"chrome",chromiumSandbox:true});
  try{
    const page=await browser.newPage();
    await page.setContent('<style>@font-face{font-family:Space;src:url(data:font/woff2;base64,'+font+') format("woff2");font-weight:300 700}</style><canvas></canvas>');
    await page.evaluate(async()=>{await document.fonts.load("700 70px Space");await document.fonts.ready;});
    const save=async(name,config)=>{
      const data=Buffer.from(await page.evaluate(paint,config),"base64");
      const image = sharp(data);
      const ext = config.social ? ".png" : ".webp";
      const out = config.social ? image.png({compressionLevel:9,adaptiveFiltering:true}) :
        config.art ? image.resize(760).webp({quality:91,effort:6}) : image.webp({quality:96,effort:6});
      const folder = config.art ? "src/wheelwindow/assets" : "docs/images";
      const meta = await out.toFile(path.join(root,folder,name+ext));
      console.log(name+ext,meta.width,meta.height,meta.size);
    };
    for(const dark of [true,false])for(const zh of [false,true]){
      await save("cover-"+(zh?"zh":"en")+"-"+(dark?"dark":"light"),{dark,zh});
      await save("cover-"+(zh?"zh":"en")+"-"+(dark?"dark":"light")+"-small",{dark,zh,mobile:true});
    }
    await save("social",{dark:true,social:true});
    await save("wheel",{dark:true,art:true});
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
