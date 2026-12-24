// Google Play's pictures, made from the app itself with made-up data: screenshots (1080x1920), the 512 icon and the
// 1024x500 banner. Needs the preview on 4173. Run: node store/make.mjs
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
// Play wants the icon as a 32-bit PNG: if it comes out without an alpha channel, convert it to RGBA before uploading.
import { LOG, NOW } from "../tests/protocol/conversations.mjs";
const here = new URL(".", import.meta.url).pathname, sleep = ms => new Promise(r => setTimeout(r, ms));
// More of a life than the tests need: two more lifts, and breakfast and lunch today.
const day = n => Date.parse("2026-12-23T00:00:00+11:00") - n * 864e5;
const set = (id, exercise, loadKg, reps) => ({ id, exercise, kind: "strength", loadKg, reps });
const food = id => LOG.foods.find(f => f.id === id), eat = (id, f, amt) => ({ id, name: f.name, src: { kind: "food", id: f.id }, base: "g", per: f.per, amt });
const log = { ...LOG, events: [...LOG.events.map(e => e.kind === "workout" ? { ...e, sets: [...e.sets, set(e.id + "c", "Squat, barbell", 90 + Number(e.id.slice(1)) * 2.5, 5), set(e.id + "d", "Deadlift, barbell", 110 + Number(e.id.slice(1)) * 2.5, 5)] } : e),
  { id: "today1", kind: "meal", at: day(0) + 8 * 36e5, items: [eat("t1a", food("oats"), 60)] }, { id: "today2", kind: "meal", at: day(0) + 12.2 * 36e5, items: [eat("t2a", food("rice"), 220), eat("t2b", food("chicken"), 180)] }] };

const profile = `${tmpdir()}/jaskfit-store-${process.pid}`, P = 9344;
const chrome = spawn("google-chrome", ["--headless=new", `--remote-debugging-port=${P}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
try {
  let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${P}/json/list`).then(r => r.json()).then(l => l.find(p => p.type === "page"), () => 0); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let n = 0; const wait = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); wait.get(d.id)?.(d); };
  const c = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); }), ev = async e => (await c("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result.result?.value;
  const size = (width, height, scale) => c("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: true });
  const save = async (file, extra) => { await sleep(1200); await ev(`document.querySelectorAll("button").forEach(b=>{if(b.textContent.trim()==="✎")b.style.display="none"});document.querySelectorAll("[data-sonner-toaster]").forEach(x=>x.style.display="none")`); writeFileSync(here + file, Buffer.from((await c("Page.captureScreenshot", extra)).result.data, "base64")); console.log(file); };
  await c("Page.enable"); await c("Runtime.enable"); await c("Emulation.setScrollbarsHidden", { hidden: true }); await size(360, 640, 3);
  // The sample's own day, so it reads the same whenever this is run.
  await c("Page.addScriptToEvaluateOnNewDocument", { source: `{const R=Date,off=${NOW}-R.now();globalThis.Date=new Proxy(R,{construct:(T,a,N)=>Reflect.construct(T,a.length?a:[R.now()+off],N),apply:()=>new R(R.now()+off).toString(),get:(T,k)=>k==="now"?()=>R.now()+off:Reflect.get(T,k)});}` });
  await c("Page.navigate", { url: "http://127.0.0.1:4173/" });
  for (let i = 0; i < 300 && !await ev(`!!window.__app && document.readyState === "complete"`); i++) await sleep(200);
  await sleep(2000);
  const send = async e => { await ev(`__app.send(${JSON.stringify(e)})`); await sleep(700); };
  await ev(`document.documentElement.style.setProperty("--safe-t","24px");document.documentElement.style.setProperty("--safe-b","16px");document.querySelector("[aria-label=Close],[aria-label=Skip]")?.click();localStorage.setItem("jf.dev.shop",JSON.stringify({plan:"pro",payment:"works",pending:false}))`); await sleep(900);
  await send({ type: "OPEN", sheet: { name: "settingsPart", part: "data" } });
  await ev(`(()=>{const i=document.querySelector("input[type=file][accept*=zip]"),t=new DataTransfer();t.items.add(new File([${JSON.stringify(JSON.stringify(log))}],"a.json"));i.files=t.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()`); await sleep(2500);
  // Loaded again, so the shop is read as Pro and nothing is left over from restoring.
  await c("Page.reload"); await sleep(1000); for (let i = 0; i < 300 && !await ev(`!!window.__app && document.readyState === "complete"`); i++) await sleep(200); await sleep(2000);
  await ev(`document.documentElement.style.setProperty("--safe-t","24px");document.documentElement.style.setProperty("--safe-b","16px")`);
  const view = async v => { await send({ type: "CLOSE" }); await send({ type: "VIEW", view: v }); }, open = async sheet => { await send({ type: "CLOSE" }); await send({ type: "OPEN", sheet }); };
  await view("trends"); await save("screenshots/1-trends.png");
  await view("day"); await save("screenshots/2-day.png");
  await view("fridge"); await save("screenshots/3-fridge.png");
  await view("workouts"); await save("screenshots/4-workouts.png");
  await open({ name: "exercisePage", exercise: "Bench press, barbell" }); await save("screenshots/5-exercise.png");
  await open({ name: "weigh" }); await save("screenshots/6-weigh.png");
  // The icon: the launcher's own layers, cropped as a launcher crops them (72 of 108).
  const res = here + "../android/app/src/main/res/", fg = readFileSync(res + "mipmap-xxxhdpi/ic_launcher_foreground.png").toString("base64"), bg = /#[0-9a-f]{6}/i.exec(readFileSync(res + "values/ic_launcher_background.xml", "utf8"))[0];
  const icon = s => `<div style="width:${s}px;height:${s}px;overflow:hidden;position:relative;background:${bg}"><img src="data:image/png;base64,${fg}" style="position:absolute;width:150%;height:150%;left:-25%;top:-25%"></div>`;
  const page = async html => { await c("Page.navigate", { url: "about:blank" }); await sleep(300); await ev(`document.open();document.write(${JSON.stringify(html)});document.close()`); };
  await size(512, 512, 1); await page(`<body style="margin:0">${icon(512)}`); await save("icon-512.png");
  await size(1024, 500, 1); await page(`<body style="margin:0;width:1024px;height:500px;background:${bg};display:flex;align-items:center;gap:36px;padding-left:80px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#e8e9eb">${icon(260)}<div><div style="font-size:96px;font-weight:650;letter-spacing:-.035em;line-height:1">jaskFit</div><div style="font-size:34px;color:#b6b9be;margin-top:18px">Food, weight and training<br>in one log.</div></div>`); await save("feature-1024x500.png");
} finally { chrome.kill(); await sleep(800); rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); }
process.exit(0);
