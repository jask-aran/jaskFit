import { existsSync, readFileSync } from "node:fs";
// DOM-only integration check. A private Chrome process loads Vite's real
// in-memory output via the DevTools pipe. No HTTP server or account needed.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "vite";

const origin = "https://jaskfit.test";
async function assets() {
  const { output } = await build({ build: { write: false }, configLoader: "runner", logLevel: "warn" });
  const files = new Map(output.map(file => ["/" + file.fileName, file.type === "chunk" ? file.code : file.source]));
  const font = "/fonts/PaperMono-Variable.woff2";
  files.set(font, await readFile("public" + font));
  files.set("/foods-db.json", await readFile("public/foods-db.json"));
  // The page's two optional Google Fonts links must never preconnect or load.
  files.set("/index.html", files.get("/index.html").replace(/<link[^>]*https:\/\/fonts\.googleapis\.com[^>]*>/g, ""));
  return files;
}

function protocol(chrome, onEvent) {
  const pending = new Map();
  let serial = 0, buffer = "";
  chrome.stdio[4].setEncoding("utf8").on("data", data => {
    buffer += data;
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (!msg.id) { onEvent(msg); continue; }
      const request = pending.get(msg.id);
      if (!request) continue;
      pending.delete(msg.id);
      clearTimeout(request.timer);
      if (msg.error) request.reject(new Error(msg.error.message));
      else request.resolve(msg.result);
    }
  });
  function failAll(error) {
    for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(error); }
    pending.clear();
  }
  chrome.stdio[3].on("error", failAll);
  chrome.stdio[4].on("error", failAll);
  chrome.on("error", failAll);
  chrome.on("exit", (code, signal) => failAll(new Error("Chrome exited " + (signal ?? code))));
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("No Chrome response for " + method));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}

export async function runChrome(run) {
  const files = await assets();
  const root = path.resolve(".local/dom-check");
  await mkdir(root, { recursive: true });
  const chrome = spawn(process.env.CHROME_BIN ?? "google-chrome", [
    "--headless", "--incognito", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--disable-extensions", "--disable-dev-shm-usage", "--disable-crash-reporter",
    "--host-resolver-rules=MAP * ~NOTFOUND", "--no-proxy-server", "--remote-debugging-pipe",
    "--user-data-dir=" + path.join(root, "profile"), "about:blank",
  ], {
    stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
    env: { ...process.env, HOME: root, XDG_CONFIG_HOME: root, XDG_CACHE_HOME: root, TMPDIR: root },
  });
  let stderr = "";
  chrome.stderr.setEncoding("utf8").on("data", chunk => { stderr = (stderr + chunk).slice(-2500); });
  const done = once(chrome, "close").catch(() => {});
  const failures = [];
  const send = protocol(chrome, ({ method, params, sessionId }) => {
    if (method === "Runtime.exceptionThrown") {
      const details = params.exceptionDetails;
      failures.push(details.exception?.description ?? details.text);
    }
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    const url = new URL(request.url);
    // The figure stills ship with the app; their animations are downloaded, and here there's no reception.
    const still = url.origin === origin && /^\/figures\/[a-z0-9-]+\.webp$/.test(url.pathname) ? new URL("../public" + url.pathname, import.meta.url) : undefined;
    const file = still && existsSync(still) ? readFileSync(still) : url.origin === origin ? files.get(url.pathname) : undefined;
    const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".webp": "image/webp" }[path.extname(url.pathname)];
    if (!file && url.pathname !== "/favicon.ico" && !url.pathname.endsWith("/exercises.json") && !/^\/updates\/figures\/v\d+\/[a-z0-9-]+\.webp$/.test(url.pathname)) failures.push("Unexpected request for " + request.url);
    void send("Fetch.fulfillRequest", {
      requestId, responseCode: file ? 200 : 404,
      responseHeaders: [{ name: "Content-Type", value: type ?? "application/octet-stream" }],
      body: Buffer.from(file ?? "").toString("base64"),
    }, sessionId).catch(error => failures.push(error.message));
  });

  try {
    const { targetInfos } = await send("Target.getTargets");
    const tab = targetInfos.find(t => t.type === "page" && t.url === "about:blank");
    if (!tab) throw new Error("Missing test tab");
    const { sessionId } = await send("Target.attachToTarget", { targetId: tab.targetId, flatten: true });
    const page = (method, args) => send(method, args, sessionId);
    await page("Fetch.enable", { patterns: [{ urlPattern: "http*://*" }] });
    await page("Page.enable");
    await page("Runtime.enable");
    // Headless incognito pages can have an active element without window focus.
    // Enable focus events so real focus()/blur() edits exercise their handlers.
    await page("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page("Page.addScriptToEvaluateOnNewDocument", {
      source: "Object.defineProperty(navigator, 'mediaDevices', { value: undefined });",
    });
    // The phone the app is built for (CSS px), so layout checks measure what the phone shows.
    await page("Emulation.setDeviceMetricsOverride", { width: 384, height: 832, deviceScaleFactor: 1, mobile: true });
    let loads = 0;
    async function navigate() {
      await page("Page.navigate", { url: origin + "/index.html?visit=" + ++loads });
    }
    async function evaluate(fn) {
      const result = await page("Runtime.evaluate", {
        expression: "(" + fn.toString() + ")()", returnByValue: true, awaitPromise: true, userGesture: true,
      });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    }
    await navigate();
    await run({ navigate, evaluate });
    if (failures.length) throw new Error("Unexpected browser errors");
  } catch (error) {
    for (const failure of failures) console.error(failure);
    if (stderr) console.error(stderr);
    throw error;
  } finally {
    if (chrome.pid && chrome.exitCode === null && !chrome.signalCode) {
      await send("Browser.close").catch(() => {});
      const timeout = setTimeout(() => chrome.kill("SIGTERM"), 2000);
      await done;
      clearTimeout(timeout);
    }
  }
}
