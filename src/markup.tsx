// Dev only: Conduit's markup tool over the running app (comment on, select, quote and draw on what's on screen).
// What's sent lands in ./.markup through `conduit-markup serve` (proxied at /v0/markup); an agent reads it with
// `node ~/Conduit/scripts/conduit-markup.mjs list | take <id> | wait <name> --stay`.
// Ctrl/Cmd+Shift+M or the corner button toggles it.
import { Show, createEffect, createSignal, lazy } from "solid-js";
import { render } from "solid-js/web";
// @ts-ignore: the development-only catalogue is generated from Conduit source by Vite.
import names from "virtual:ui-pieces";

const Tool = lazy(async () => {
  // @ts-ignore: Conduit source, resolved by vite.config.ts in dev only
  const m: any = await import("@/components/markup");
  const request = async <T,>(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Blob }): Promise<T> => {
    const res = await fetch(url, { method: init?.method, body: init?.body, headers: { "content-type": "application/json", ...init?.headers } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const text = await res.text(); return (text ? JSON.parse(text) : undefined) as T;
  };
  const clientId = "jaskfit-" + Math.random().toString(36).slice(2, 8);
  const host = {
    names, anchors: ["data-region"], transport: m.httpTransport(request), clientId: () => clientId,
    client: async () => ({ kind: "browser", build: "dev" }),
    notify: (outcome: string, message: string) => console[outcome === "sent" ? "info" : "error"]("[markup]", message),
  } as any;
  return { default: (p: any) => <m.MarkupTool host={host} {...p} /> };
});

// Conduit's tool treats only controls, landmarks and [role] elements as pieces unless an element says data-piece.
// Name app components by their own classes. Utility-only text inside a button is part of the button,
// so selecting its visible label identifies the control instead of a generic span.
const SKIP = ".ui-markup-layer, .markup-toggle, .markup-compact";
const STRUCTURE = new Set(["tab-slot", "sheet-host", "jf-pilltabs"]);
// Shared utility classes say how something looks, not what it is: name a piece by its first other class.
const UTIL = new Set(["mono", "lbl", "muted", "faint", "block", "ui-frost", "dot", "live", "warn", "bad", "list", "chip", "chips"]);
function markPieces(root: Element) {
  const all = [root, ...root.querySelectorAll("*")];
  for (const el of all) {
    if (el.hasAttribute("data-piece") || el.closest(SKIP)) continue;
    const list = (typeof el.className === "string" ? el.className : (el as SVGElement).className?.baseVal ?? "").trim().split(/\s+/).filter(Boolean);
    // Let the catalogue distinguish library roots from their internal parts. App-owned classes can still
    // name a piece drawn through a library control (for example fbar-b).
    const cls = list.find((c: string) => !UTIL.has(c) && !STRUCTURE.has(c) && !names.classes[c] && !c.startsWith("ui-") && !c.startsWith("lucide"));
    if (list.some((c: string) => STRUCTURE.has(c)) || (!cls && (list.some((c: string) => names.classes[c] || c.startsWith("ui-") || c.startsWith("lucide")) || el.parentElement?.closest("button")))) continue;
    const texty = !cls && ["SPAN", "B", "SMALL", "I", "P", "STRONG", "text"].includes(el.tagName) && el.textContent?.trim();
    if (cls) el.setAttribute("data-piece", cls); else if (texty || el.matches("button, a, input, select, textarea, label, img, h1, h2, h3, h4, h5, h6, [role]")) el.setAttribute("data-piece", el.tagName.toLowerCase());
  }
}
let watch: MutationObserver | undefined;
function pieces(on: boolean) {
  watch?.disconnect(); watch = undefined;
  document.documentElement.toggleAttribute("data-markup-active", on);
  if (!on) return;
  const root = document.getElementById("root"); if (!root) return;
  markPieces(root);
  watch = new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((n) => n instanceof Element && markPieces(n)); });
  watch.observe(root, { childList: true, subtree: true });
}

export function startMarkup() {
  // The S25+ is 1440 × 3120 at device scale 3.75, giving a 384 × 832 CSS-pixel screen.
  const frame = () => {
    const root = document.documentElement;
    const wide = innerWidth > 600;
    root.toggleAttribute("data-dev-frame", wide);
    if (wide) {
      const scale = Math.max(0.1, Math.min(2, (innerHeight - 100) / 832, (innerWidth - 96) / 384));
      root.style.setProperty("--dev-phone-scale", String(scale));
      root.style.setProperty("--dev-phone-half-width", `${192 * scale}px`);
    }
  };
  frame(); addEventListener("resize", frame);
  const [mode, setMode] = createSignal<"select" | "use" | null>(null);
  const [compact, setCompact] = createSignal(false);
  const toggle = () => setMode(mode() ? null : "select");
  const toggleCompact = () => {
    const next = !compact();
    setCompact(next);
    document.documentElement.toggleAttribute("data-markup-compact", next);
  };
  addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") { e.preventDefault(); toggle(); } });
  createEffect(() => pieces(!!mode()));
  const el = document.createElement("div"); document.body.append(el);
  render(() => <>
    <button class="markup-toggle" aria-label="Markup" title="Markup (Ctrl+Shift+M)" data-on={mode() ? "" : undefined} onClick={toggle}>✎</button>
    <Show when={mode()}><button class="markup-compact" data-markup-own aria-label={compact() ? "Show feedback" : "Hide feedback"} aria-pressed={compact()} onClick={toggleCompact}>{compact() ? "Show feedback" : "Hide feedback"}</button></Show>
    <Show when={mode()}><Tool mode={mode()} onMode={setMode} onClose={() => setMode(null)} keys={() => ["Ctrl", "Shift", "M"]} /></Show>
  </>, el);
}
