// Dev only: Conduit's markup tool over the running app (comment on, select, quote and draw on what's on screen).
// What's sent lands in ./.markup through `conduit-markup serve` (proxied at /v0/markup); an agent reads it with
// `node ~/Conduit/scripts/conduit-markup.mjs list | take <id> | wait <name> --stay`.
// Ctrl/Cmd+Shift+M or the corner button toggles it.
import { Show, createSignal, lazy } from "solid-js";
import { render } from "solid-js/web";

const Tool = lazy(async () => {
  // @ts-ignore: Conduit source, resolved by vite.config.ts in dev only
  const m: any = await import("@/components/markup");
  // @ts-ignore
  await import("@/components/ui/styles/index.ts");
  const request = async <T,>(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Blob }): Promise<T> => {
    const res = await fetch(url, { method: init?.method, body: init?.body, headers: { "content-type": "application/json", ...init?.headers } });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const text = await res.text(); return (text ? JSON.parse(text) : undefined) as T;
  };
  const clientId = "jaskfit-" + Math.random().toString(36).slice(2, 8);
  const host = {
    names: m.NO_NAMES, anchors: ["data-region"], transport: m.httpTransport(request), clientId: () => clientId,
    client: async () => ({ kind: "browser", build: "dev" }),
    notify: (outcome: string, message: string) => console[outcome === "sent" ? "info" : "error"]("[markup]", message),
  } as any;
  return { default: (p: any) => <m.MarkupTool host={host} {...p} /> };
});

export function startMarkup() {
  // A wide window shows the app as a phone-sized column with room under it for the tool (styles.css).
  const frame = () => document.documentElement.toggleAttribute("data-dev-frame", innerWidth > 600);
  frame(); addEventListener("resize", frame);
  const [mode, setMode] = createSignal<"select" | "use" | null>(null);
  const toggle = () => setMode(mode() ? null : "select");
  addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") { e.preventDefault(); toggle(); } });
  const el = document.createElement("div"); document.body.append(el);
  render(() => <>
    <button class="markup-toggle" aria-label="Markup" title="Markup (Ctrl+Shift+M)" data-on={mode() ? "" : undefined} onClick={toggle}>✎</button>
    <Show when={mode()}><Tool mode={mode()} onMode={setMode} onClose={() => setMode(null)} keys={() => ["Ctrl", "Shift", "M"]} /></Show>
  </>, el);
}
