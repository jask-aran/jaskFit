import { For, Show, createSignal } from "solid-js";
import { BookOpen, Refrigerator, House, TrendingUp, Plus, CookingPot, ScanBarcode, PenLine, Scale, Target } from "lucide-solid";
import { send, open, view, sheets } from "../ctx";
import { resetDraft } from "../sheets/draft";

// Conduit's frosted pills: one pill of pages with a sliding thumb, and the plus in its own bubble.
// The plus is each page's own menu: on Home it opens the add overlay; elsewhere a short list of that page's actions.
const PAGES = [
  { v: "recipes", label: "Recipes", icon: BookOpen },
  { v: "fridge", label: "Fridge", icon: Refrigerator },
  { v: "day", label: "Home", icon: House },
  { v: "trends", label: "Trends", icon: TrendingUp },
] as const;
type Page = (typeof PAGES)[number]["v"];

const cook = () => { resetDraft(); open({ name: "cook" }); };
const MENUS: Partial<Record<Page, { label: string; icon: any; run: () => void }[]>> = {
  fridge: [{ label: "Start a cook", icon: CookingPot, run: cook }],
  recipes: [
    { label: "New cook", icon: CookingPot, run: cook },
    { label: "Scan a food", icon: ScanBarcode, run: () => open({ name: "scan", target: "library" }) },
    { label: "Enter a food", icon: PenLine, run: () => open({ name: "food" }) },
  ],
  trends: [
    { label: "Weigh in", icon: Scale, run: () => open({ name: "weigh" }) },
    { label: "Change goal", icon: Target, run: () => open({ name: "goals" }) },
  ],
};

export default function Dock() {
  const page = (): Page => { const v = view(); return v === "week" || v === "month" ? "day" : v; };
  const at = () => PAGES.findIndex((p) => p.v === page());
  const [menu, setMenu] = createSignal(false);
  // Plus starts this page's process: a meal on Home, a recipe on Recipes, a cook on Fridge, a weigh-in on Trends.
  const plus = () => { const pg = page(); if (pg === "recipes") open({ name: "recipe" }); else if (pg === "fridge") cook(); else if (pg === "trends") open({ name: "weigh" }); else open({ name: "meal" }); };
  return <Show when={!sheets().length}>
    <Show when={menu()}><div class="dk-scrim" onClick={() => setMenu(false)} /></Show>
    <Show when={menu() && MENUS[page()]}>
      <div class="dk-menu frost" role="menu">
        <For each={MENUS[page()]}>{(m) => <button role="menuitem" onClick={() => { setMenu(false); m.run(); }}><m.icon size={18} /><span>{m.label}</span></button>}</For>
      </div>
    </Show>
    <nav class="dk" aria-label="Pages">
      <div class="dk-pill frost" role="tablist" style={{ "--at": at() }}>
        <i class="dk-thumb" />
        <For each={PAGES}>{(p) => <button role="tab" aria-selected={page() === p.v} aria-label={p.label} onClick={() => { setMenu(false); send({ type: "VIEW", view: p.v }); }}><p.icon size={21} /></button>}</For>
      </div>
      <button class="dk-plus frost" aria-label="Add" aria-expanded={menu()} data-open={menu() ? "" : undefined} onClick={plus}><Plus size={24} stroke-width={2.4} /></button>
    </nav>
  </Show>;
}
