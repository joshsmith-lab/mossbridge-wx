/**
 * WebKit, measured. Every other harness runs Chrome, and Chrome composites SVG animations on its
 * own thread, so a cost that only WebKit pays never shows in them. Every browser on an iPhone is
 * WebKit. This drives a real WKWebView on the Mac (tools/webkit.swift, built with swiftc on first
 * use into tools/shots/) at a phone's 390 CSS pixels and 3x, off the screen, and reads the frames
 * from the page itself.
 *
 *   TZ=America/New_York node tools/webkit.mjs                 # every case, idle and opening
 *   TZ=America/New_York node tools/webkit.mjs coast-night idle  # one case, one mode
 *   node tools/webkit.mjs --strict                             # exit non-zero under 50 frames a second
 *
 * idle waits for the live paint, finishes the charts' entrance, then counts frames for 10 seconds.
 * open counts the first 6 seconds from the first byte, with no cache. swipe (asked for by name, as in
 * `node tools/webkit.mjs coast-afternoon swipe`) waits as idle does, then swipes the picture to the next
 * place with a finger's pointer events and, 2.5 seconds on, back again (the first lands on a place with no
 * cache, the second on the cached one), counting every frame through both. It prints the frame rate, the
 * median and 90th-percentile frame, the frames lost, and the CPU the web and GPU processes spent.
 * There is no Playwright here, so the fixtures are baked into a document-start script that shims
 * fetch and Date in the page. macOS only.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, mkdirSync, statSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import path from "node:path";
import { ROOT, FONT_CSS, LOC_TZ, forecast, marine, coops, erddap } from "./fixtures.mjs";

const PORT = Number(process.env.PORCH_PORT || 8930);
const FONT_DIR = process.env.PORCH_FONT_DIR || "";
const args = process.argv.slice(2), STRICT = args.includes("--strict"), words = args.filter((a) => !a.startsWith("--"));
const MODES = words.filter((w) => w === "idle" || w === "open" || w === "swipe"), ONLY = words.filter((w) => w !== "idle" && w !== "open" && w !== "swipe");

const CASES = [
  { name: "coast-night", loc: "mb", when: "2026-10-24T21:30:00", note: "the house at Porters Neck under the moon a night short of full: bats, the witch, the lit pillar pumpkins and gate lanterns, the pumpkin lights, the strands, the fountain, a little cloud",
    o: { baseTemp: 64, nowTemp: 62, feels: 62, rh: 75, isDay: 0, code: 0, cloud: 30, nowWind: 6, nowDir: 30, nowGust: 10, nowUv: 0, uvMax: 4, windAmp: 5, gustAmp: 8,
      sunrise: "07:30", sunset: "18:26", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  /* the house in a hard blow (the palms, the grass, the spray and the strips on the water all at their most), and
     on Halloween night (the trick-or-treater at the gate between the lit lanterns, the lit pillar pumpkins, the
     pumpkin lights, the fire, the bats and the witch, the candles guttering in a breeze) */
  { name: "coast-blow", loc: "mb", when: "2026-09-23T14:00:00", note: "the house in a hard blow from the west-southwest, gusting 42",
    o: { baseTemp: 78, nowTemp: 78, feels: 78, rh: 55, isDay: 1, code: 2, cloud: 45, nowWind: 28, nowDir: 250, nowGust: 42, nowUv: 5, uvMax: 6, windAmp: 18, gustAmp: 26,
      windCurve: () => 28, gustCurve: () => 42, dirCurve: () => 250, sunrise: "07:03", sunset: "19:10", popCurve: () => 4, dailyPop: (p) => p.fill(8) } },
  { name: "coast-halloween", loc: "mb", when: "2026-10-31T20:40:00", note: "Halloween night at the house: the trick-or-treater, the lit lanterns and pillar pumpkins, the pumpkin lights, the fire, the bats and the witch",
    o: { baseTemp: 62, nowTemp: 60, feels: 60, rh: 70, isDay: 0, code: 0, cloud: 5, nowWind: 7, nowDir: 30, nowGust: 12, nowUv: 0, uvMax: 4, windAmp: 4, gustAmp: 6,
      sunrise: "07:32", sunset: "18:16", popCurve: () => 4, dailyPop: (p) => p.fill(8) } },
  { name: "farm-night", loc: "sp", when: "2026-10-12T21:00:00", note: "an October night at the barn: bats, the witch, the skunk and the owl",
    o: { baseTemp: 52, nowTemp: 49, feels: 47, rh: 70, isDay: 0, code: 1, cloud: 20, nowWind: 6, nowDir: 280, nowGust: 11, nowUv: 0, uvMax: 4, windAmp: 5, gustAmp: 9,
      sunrise: "07:27", sunset: "18:52", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "coast-rain", loc: "mb", when: "2026-10-09T13:10:00", note: "rain under a full deck: the most cloud the sky draws",
    o: { baseTemp: 68, nowTemp: 66, feels: 66, rh: 94, isDay: 1, code: 63, cloud: 96, nowWind: 14, nowDir: 60, nowGust: 24, nowUv: 1.1, uvMax: 3, windAmp: 10, gustAmp: 16,
      sunrise: "07:12", sunset: "18:46", popCurve: () => 85, dailyPop: (p) => p.fill(85) } },
  /* the storybook refinement (December 22 2026): the four sheets of snow over each picture, and the bank of cloud on
     a grey day, which the farm paints in its one sheet */
  { name: "farm-snow", loc: "sp", when: "2027-01-20T10:30:00", note: "heavy snow at the farm: the snow sheets, the bank of cloud, the snowman",
    o: { baseTemp: 26, nowTemp: 27, feels: 15, rh: 90, isDay: 1, code: 75, cloud: 100, nowWind: 14, nowDir: 300, nowGust: 24, nowUv: 0, uvMax: 1, windAmp: 7, gustAmp: 11,
      sunrise: "07:35", sunset: "17:30", popCurve: () => 90, dailyPop: (p) => p.fill(90) } },
  { name: "farm-grey", loc: "sp", when: "2027-01-19T13:10:00", note: "97% cloud at the farm: the bank drifting",
    o: { baseTemp: 44, nowTemp: 47, feels: 42, rh: 70, isDay: 1, code: 3, cloud: 97, nowWind: 9, nowDir: 250, nowGust: 16, nowUv: 1, uvMax: 2, windAmp: 5, gustAmp: 8,
      sunrise: "07:36", sunset: "17:29", popCurve: () => 12, dailyPop: (p) => p.fill(12) } },
  { name: "coast-snow", loc: "mb", when: "2027-01-20T10:30:00", note: "snow at the house",
    o: { baseTemp: 26, nowTemp: 27, feels: 15, rh: 90, isDay: 1, code: 75, cloud: 100, nowWind: 14, nowDir: 20, nowGust: 24, nowUv: 0, uvMax: 1, windAmp: 7, gustAmp: 11,
      sunrise: "07:14", sunset: "17:29", popCurve: () => 90, dailyPop: (p) => p.fill(90) } },
  { name: "coast-afternoon", loc: "mb", when: "2026-10-10T15:30:00", note: "partly cloudy, the ordinary afternoon",
    o: { baseTemp: 71, nowTemp: 75, feels: 75, rh: 55, isDay: 1, code: 2, cloud: 45, nowWind: 9, nowDir: 40, nowGust: 15, nowUv: 3.4, uvMax: 5, windAmp: 6, gustAmp: 10,
      sunrise: "07:13", sunset: "18:44", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  /* Beaufort's five layers in October, on NOAA's real table, with the water's grass line, wind row and
     in-season row under them */
  { name: "beaufort-afternoon", loc: "bft", when: "2026-10-10T15:30:00", note: "Beaufort in October: the five layers, Halloween's props, the water's flood tide and wind row",
    o: { baseTemp: 74, nowTemp: 76, feels: 76, rh: 60, isDay: 1, code: 1, cloud: 18, nowWind: 9, nowDir: 40, nowGust: 15, nowUv: 3.4, uvMax: 5, windAmp: 6, gustAmp: 10,
      sunrise: "07:21", sunset: "18:52", popCurve: () => 5, dailyPop: (p) => p.fill(8), waterTemp: null, buoyTemp: 78.4, buoyAge: 22,
      tideTable: JSON.parse(readFileSync(path.join(ROOT, "tools", "beaufort", "fixtures", "tides-8667999-2026.json"), "utf8")).predictions } },
  /* Beaufort with the sun behind the oak (October 16 2026), whose front moss carries its light while it sways, and
     the same morning two hours on with the sun clear of the crown, to set it against */
  { name: "bft-sun-behind-oak", loc: "bft", when: "2026-10-16T08:35:00", note: "the sun behind the oak: the rim, the moss lit, the shade",
    o: { baseTemp: 72, nowTemp: 70, feels: 76, rh: 88, isDay: 1, code: 1, cloud: 12, nowWind: 3, nowDir: 220, nowGust: 6, nowUv: 1.2, uvMax: 5, windAmp: 4, gustAmp: 6,
      sunrise: "07:27", sunset: "18:48", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "bft-sun-clear", loc: "bft", when: "2026-10-16T10:45:00", note: "the same morning, the sun clear of the crown",
    o: { baseTemp: 72, nowTemp: 76, feels: 76, rh: 70, isDay: 1, code: 1, cloud: 12, nowWind: 3, nowDir: 220, nowGust: 6, nowUv: 3.6, uvMax: 5, windAmp: 4, gustAmp: 6,
      sunrise: "07:27", sunset: "18:48", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  /* Beaufort's October night (the bats, the witch, the lit lantern, the balloon and the skeleton), and a hard
     blow, where the palmettos' fronds flutter on their own inside their crowns' turn (October 21 2026) */
  { name: "bft-october-night", loc: "bft", when: "2026-10-24T21:30:00", note: "an October night at Beaufort: bats, the witch, the lantern, the balloon, the skeleton",
    o: { baseTemp: 64, nowTemp: 62, feels: 62, rh: 75, isDay: 0, code: 0, cloud: 20, nowWind: 6, nowDir: 30, nowGust: 10, nowUv: 0, uvMax: 4, windAmp: 5, gustAmp: 8,
      sunrise: "07:33", sunset: "18:36", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "bft-blow", loc: "bft", when: "2026-08-12T14:00:00", note: "an August blow gusting 34: the fronds flutter in their crowns",
    o: { baseTemp: 84, nowTemp: 86, feels: 92, rh: 70, isDay: 1, code: 3, cloud: 80, nowWind: 22, nowDir: 210, nowGust: 34, nowUv: 5, uvMax: 8, windAmp: 6, gustAmp: 8,
      sunrise: "06:40", sunset: "20:05", popCurve: () => 8, dailyPop: (p) => p.fill(8) } },
  /* December (December 12 2026): Santa over each place on Christmas Eve, in front of the Griswolds' lit roof at the
     house, and Beaufort's pair of Hornets crossing by day */
  { name: "coast-christmas", loc: "mb", when: "2026-12-24T20:30:00", note: "Christmas Eve at the house: every bulb lit, Santa over the ridge behind the house",
    o: { baseTemp: 46, nowTemp: 43, feels: 40, rh: 66, isDay: 0, code: 0, cloud: 6, nowWind: 6, nowDir: 300, nowGust: 10, nowUv: 0, uvMax: 2, windAmp: 2, gustAmp: 1,
      sunrise: "07:17", sunset: "17:08", popCurve: () => 4, dailyPop: (p) => p.fill(8) } },
  { name: "farm-christmas", loc: "sp", when: "2026-12-24T19:30:00", note: "Christmas Eve at the farm: the tree lit, the Milky Way, Santa over the ridge",
    o: { baseTemp: 30, nowTemp: 27, feels: 20, rh: 68, isDay: 0, code: 0, cloud: 6, nowWind: 7, nowDir: 280, nowGust: 12, nowUv: 0, uvMax: 2, windAmp: 6, gustAmp: 10,
      sunrise: "07:40", sunset: "17:12", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "bft-christmas", loc: "bft", when: "2026-12-24T21:00:00", note: "Christmas Eve at Beaufort: the dock and the boat lit, Santa over the river",
    o: { baseTemp: 54, nowTemp: 50, feels: 48, rh: 70, isDay: 0, code: 0, cloud: 6, nowWind: 7, nowDir: 300, nowGust: 11, nowUv: 0, uvMax: 3, windAmp: 5, gustAmp: 8,
      sunrise: "07:22", sunset: "17:23", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  /* New Year (December 13 2026): the big show on New Year's Eve at each place, six shells and the year in
     sparkles, and the banner plane by day */
  { name: "coast-new-year", loc: "mb", when: "2026-12-31T21:00:00", note: "New Year's Eve at the house: the year over the roof and the big show behind the house",
    o: { baseTemp: 46, nowTemp: 43, feels: 40, rh: 66, isDay: 0, code: 0, cloud: 6, nowWind: 6, nowDir: 300, nowGust: 10, nowUv: 0, uvMax: 2, windAmp: 2, gustAmp: 1,
      sunrise: "07:18", sunset: "17:12", popCurve: () => 4, dailyPop: (p) => p.fill(8) } },
  { name: "farm-new-year", loc: "sp", when: "2026-12-31T21:00:00", note: "New Year's Eve at the farm: the year over the ridge and six shells from behind it",
    o: { baseTemp: 30, nowTemp: 27, feels: 20, rh: 68, isDay: 0, code: 0, cloud: 6, nowWind: 7, nowDir: 280, nowGust: 12, nowUv: 0, uvMax: 2, windAmp: 6, gustAmp: 10,
      sunrise: "07:38", sunset: "17:14", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "bft-new-year", loc: "bft", when: "2026-12-31T21:00:00", note: "New Year's Eve at Beaufort: the year over the far shore and the big show",
    o: { baseTemp: 52, nowTemp: 49, feels: 47, rh: 72, isDay: 0, code: 0, cloud: 8, nowWind: 6, nowDir: 330, nowGust: 10, nowUv: 0, uvMax: 3, windAmp: 5, gustAmp: 8,
      sunrise: "07:24", sunset: "17:28", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
  { name: "coast-banner", loc: "mb", when: "2026-12-29T10:30:00", note: "December 29 at the house: the banner plane over the ridge",
    o: { baseTemp: 52, nowTemp: 54, feels: 54, rh: 50, isDay: 1, code: 1, cloud: 15, nowWind: 6, nowDir: 250, nowGust: 11, nowUv: 2, uvMax: 2, windAmp: 2, gustAmp: 1,
      sunrise: "07:17", sunset: "17:10", popCurve: () => 4, dailyPop: (p) => p.fill(8) } },
  { name: "bft-jets", loc: "bft", when: "2026-12-12T12:30:00", note: "a December noon at Beaufort: the pair of Hornets crossing, the eagle up",
    o: { baseTemp: 60, nowTemp: 61, feels: 61, rh: 55, isDay: 1, code: 1, cloud: 15, nowWind: 7, nowDir: 330, nowGust: 12, nowUv: 2.6, uvMax: 3, windAmp: 5, gustAmp: 8,
      sunrise: "07:16", sunset: "17:17", popCurve: () => 5, dailyPop: (p) => p.fill(8) } },
];

const runner = path.join(ROOT, "tools", "shots", "webkit-runner"), source = path.join(ROOT, "tools", "webkit.swift");
if (!existsSync(runner) || statSync(runner).mtimeMs < statSync(source).mtimeMs) {
  mkdirSync(path.dirname(runner), { recursive: true });
  execFileSync("swiftc", ["-O", source, "-o", runner], { stdio: "inherit" });
}

/* the page's side: fixtures for every upstream, the clock on the scenario's instant, and a frame counter */
function pageScript(cs, mode, secs) {
  const now = new Date(cs.when), tz = LOC_TZ[cs.loc], q = (p, x = "") => `https://x/?product=${p}${x}`;
  const FX = { forecast: forecast(now, cs.o, tz, cs.loc), marine: marine(now, cs.o, tz),
    hilo: coops(q("predictions", "&interval=hilo"), now, cs.o), wt: coops(q("water_temperature"), now, cs.o),
    wl: coops(q("water_level"), now, cs.o), pred: coops(q("predictions", "&interval=6"), now, cs.o), buoy: erddap(now, cs.o) };
  return `(function(){
  var FX=${JSON.stringify(FX)},T=${now.getTime()},MODE=${JSON.stringify(mode)},SECS=${secs};
  try{localStorage.setItem("mbwx-loc",${JSON.stringify(cs.loc)})}catch(e){}
  var off=T-Date.now(),RD=Date,F=function(){var a=[].slice.call(arguments);return a.length?new (Function.prototype.bind.apply(RD,[null].concat(a)))():new RD(RD.now()+off)};
  F.now=function(){return RD.now()+off};F.parse=RD.parse;F.UTC=RD.UTC;F.prototype=RD.prototype;window.Date=F;
  var rf=window.fetch;
  window.fetch=function(url){var u=String(url),b=null;
    if(/marine-api\\.open-meteo/.test(u))b=FX.marine;else if(/api\\.open-meteo/.test(u))b=FX.forecast;
    else if(/tidesandcurrents/.test(u)){var s=new URL(u).searchParams,p=s.get("product");b=p==="predictions"&&s.get("interval")==="hilo"?FX.hilo:p==="water_temperature"?FX.wt:p==="water_level"?FX.wl:p==="predictions"?FX.pred:{error:{message:"unknown product"}}}
    else if(/erddap\\.secoora/.test(u)){if(!FX.buoy)return Promise.resolve(new Response("Error {code=404;}",{status:404}));b=FX.buoy}
    else if(/api\\.weather\\.gov\\/alerts/.test(u))b={features:[]};else if(/api\\.weather\\.gov\\/products/.test(u))b={"@graph":[]};
    return b?Promise.resolve(new Response(JSON.stringify(b),{status:200,headers:{"Content-Type":"application/json"}})):rf.apply(this,arguments)};
  var post=function(o){try{webkit.messageHandlers.porch.postMessage(o)}catch(e){}},iv=[],last=0,on=false,gl=[],held=0,slow=[];
  /* while the picture moves (a finger on it, or its glide) each frame is also kept apart (gl), a slow one named
     for where it fell (finger@ the move, out@ or in@ the frame of that glide), and the time the picture sits off
     the screen between the glide out and the glide in is added up (held) */
  (function tick(t){if(on){if(last){iv.push(t-last);var fr=document.querySelector(".scene-frame"),tf=fr&&fr.style.transform||"";
    var ph=fr&&fr.classList.contains("scene-glide")?(tf.indexOf("(0px")>=0?"in":"out"):"";if(ph!==PH){PH=ph;PHN=0}PHN++;
    if(fr&&(fr.classList.contains("scene-glide")||(tf&&FINGER))){gl.push(t-last);if(t-last>34)slow.push("#"+SW+" "+(FINGER?"finger@"+MOVE:tf.indexOf("(0px")>=0?"in@"+PHN:"out@"+PHN)+" "+Math.round(t-last))}else if(tf&&tf.indexOf("px")>0&&tf.indexOf("(0px")<0)held+=t-last}last=t}requestAnimationFrame(tick)})(0);
  var PH="",PHN=0,FINGER=false,MOVE=0,SW=0;
  function report(){var s=iv.slice().sort(function(a,b){return a-b}),q=function(p){return s.length?+s[Math.min(s.length-1,Math.floor(p*s.length))].toFixed(1):null},sum=iv.reduce(function(a,b){return a+b},0);
    post({kind:"done",frames:iv.length,fps:+(iv.length/(sum/1000)).toFixed(1),p50:q(.5),p90:q(.9),max:s.length?+s[s.length-1].toFixed(1):null,
      over34:iv.filter(function(d){return d>34}).length,lost:iv.reduce(function(a,d){return a+Math.max(0,Math.round(d/16.67)-1)},0),
      animations:document.getAnimations().filter(function(a){return a.playState==="running"}).length,dpr:devicePixelRatio,width:innerWidth,
      glide:{n:gl.length,max:gl.length?+Math.max.apply(null,gl).toFixed(1):null,over34:gl.filter(function(d){return d>34}).length,slow:slow},held:Math.round(held)})}
  var live=function(){var s=document.getElementById("stamp");return s&&/^live/.test(s.textContent)};
  if(MODE==="open"){on=true;post({kind:"start"});setTimeout(function(){on=false;report()},SECS*1000);return}
  /* a finger on the picture: down at one side, 12 moves 14px apart a frame each, up, and the glide does the rest */
  var swipe=function(dir,then){var fr=document.querySelector(".scene-frame"),r=fr.getBoundingClientRect(),y=r.top+r.height*.6,x=dir<0?r.left+r.width*.8:r.left+r.width*.2,i=0,n=12;
    var pe=function(type,cx,tgt){(tgt||document).dispatchEvent(new PointerEvent(type,{pointerId:7,pointerType:"touch",isPrimary:true,clientX:cx,clientY:y,bubbles:true,cancelable:true,button:0}))};
    FINGER=true;MOVE=0;SW++;pe("pointerdown",x,fr);var t=setInterval(function(){i++;MOVE=i;pe("pointermove",x+dir*i*14);if(i>=n){clearInterval(t);FINGER=false;pe("pointerup",x+dir*n*14);then()}},16)};
  var w=setInterval(function(){if(!live())return;clearInterval(w);
    setTimeout(function(){try{finishReveal()}catch(e){}
      if(MODE==="swipe")return setTimeout(function(){post({kind:"start"});on=true;last=0;
        swipe(-1,function(){setTimeout(function(){swipe(1,function(){setTimeout(function(){on=false;report()},2500)})},2500)})},1000);
      setTimeout(function(){post({kind:"start"});on=true;last=0;setTimeout(function(){on=false;report()},SECS*1000)},1000)},3000)},50);
})();`;
}

let script = "";
const server = createServer((req, res) => {
  let p = req.url.split("?")[0];
  if (p === "/") p = "/index.html";
  if (p === "/webkit-fixture.js") { res.writeHead(200, { "Content-Type": "application/javascript" }); return res.end(script); }
  if (p === "/sw.js") { res.writeHead(404); return res.end(); }
  if (p.startsWith("/f/") && FONT_DIR) {
    const f = path.join(FONT_DIR, path.basename(p));
    if (existsSync(f)) { res.writeHead(200, { "Content-Type": "font/woff2" }); return res.end(readFileSync(f)); }
  }
  const f = path.join(ROOT, p);
  if (!existsSync(f)) { res.writeHead(404); return res.end(); }
  let body = readFileSync(f);
  if (p === "/index.html") {
    body = body.toString("utf8").replace("<head>", `<head><script src="/webkit-fixture.js"></script>`)
      .replace(/<link rel="preconnect"[^>]*>/g, "");
    if (FONT_DIR) body = body.replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, `<style>${FONT_CSS(PORT)}</style>`);
  }
  res.writeHead(200, { "Content-Type": p.endsWith(".html") ? "text/html; charset=utf-8" : p.endsWith(".png") ? "image/png" : "application/octet-stream" });
  res.end(body);
});
await new Promise((r) => server.listen(PORT, r));
if (!FONT_DIR) console.warn("PORCH_FONT_DIR is unset: the page asks Google Fonts for its type.\n");

const problems = [];
for (const cs of CASES.filter((c) => !ONLY.length || ONLY.some((q) => c.name.includes(q)))) {
  console.log(`### ${cs.name}\n    ${cs.note}`);
  for (const mode of MODES.length ? MODES : ["idle", "open"]) {
    const secs = mode === "idle" ? 10 : 6;   /* a swipe's two gestures and their glides take about 5.5 */
    script = pageScript(cs, mode, secs);
    const child = spawn(runner, [`http://localhost:${PORT}/index.html`, "390", "1.5", String(secs + 40)], { stdio: ["ignore", "pipe", "inherit"] });
    let out = ""; child.stdout.on("data", (d) => { out += d; });
    await new Promise((r) => child.on("exit", r));
    const line = out.split("\n").find((l) => l.startsWith("{\"cpu"));
    if (!line) { problems.push(`${cs.name} ${mode}: no report (${out.trim().slice(0, 120)})`); continue; }
    const r = JSON.parse(line), p = r.page;
    console.log(`    ${mode.padEnd(4)} ${String(p.fps).padStart(5)} fps, frames ${p.p50}ms median, ${p.p90}ms p90, ${p.max}ms worst, ${p.lost} lost, ${p.over34} over 34ms` +
      ` | cpu over ${secs}s: web ${r.cpuWeb.toFixed(1)}s, gpu ${r.cpuGpu.toFixed(1)}s | ${p.animations} animations, ${p.width}px at ${p.dpr}x`);
    if (mode === "swipe" && p.glide) console.log(`           while it moves: ${p.glide.n} frames, ${p.glide.max}ms worst, ${p.glide.over34} over 34ms${p.glide.slow.length?` (${p.glide.slow.join(", ")})`:""} | off the screen between: ${p.held}ms over both swipes`);
    if (STRICT && mode === "idle" && p.fps < 50) problems.push(`${cs.name}: ${p.fps} frames a second at idle`);
  }
}
server.close();
console.log(problems.length ? `\n${problems.length} problem(s):\n  ${problems.join("\n  ")}` : "\nno problems found");
process.exit(problems.length ? 1 : 0);
