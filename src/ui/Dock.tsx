import { For, Show, createSignal } from "solid-js";
import { Soup, BookOpen, Refrigerator, House, TrendingUp, Plus, CookingPot, Apple, Settings as Gear } from "lucide-solid";
import { Frost } from "@/components/ui/frost";
import { Menu, Section, Item } from "@/components/ui/popover";
import { haptic } from "@/components/ui/haptics";
import { send, open, view, sheets } from "../ctx";
import { resetDraft } from "../sheets/draft";

// Conduit's frosted pills: one pill of pages with a sliding thumb, and the plus in its own bubble.
// The plus is each page's own menu: on Home it opens the add overlay; elsewhere a short list of that page's actions.
const PAGES = [
  { v: "recipes", label: "Recipes", icon: BookOpen },
  { v: "fridge", label: "Fridge", icon: Refrigerator },
  { v: "day", label: "Home", icon: House },
  { v: "trends", label: "Trends", icon: TrendingUp },
  { v: "settings", label: "Settings", icon: Gear },
] as const;
type Page = (typeof PAGES)[number]["v"];

const cook = () => { resetDraft(); open({ name: "cook" }); };
// Add food is the fastest way to log one thing: a meal in the band closest to now, with Add food already open on it.
const ADD = [
  { label: "Add food", icon: Apple, run: () => { open({ name: "meal", at: Date.now() }); open({ name: "add", target: "meal" }); } },
  { label: "Add meal", icon: Soup, run: () => open({ name: "meal", at: Date.now() }) },
  { label: "Add cook", icon: CookingPot, run: cook },
  { label: "Add recipe", icon: BookOpen, run: () => open({ name: "recipe" }) },
];
export default function Dock() {
  const page = (): Page => { const v = view(); return v === "week" || v === "month" ? "day" : v; };
  const at = () => PAGES.findIndex((p) => p.v === page());
  const [menu, setMenu] = createSignal(false);
  // Plus opens a small menu on every tab: add a meal (today, in the meal it's closest to now), a cook or a recipe.
  const plus = () => { haptic(menu() ? "dismiss" : "open"); setMenu(!menu()); };
  return <Show when={!sheets().length}>
    <Show when={menu()}><div class="dk-scrim" onClick={() => setMenu(false)} /></Show>
    <Show when={menu()}>
      <Menu class="dk-menu" aria-label="Add" width="xs"><Section>
        <For each={ADD}>{(m) => <Item icon={<m.icon />} onClick={() => { haptic("press"); setMenu(false); m.run(); }}>{m.label}</Item>}</For>
      </Section></Menu>
    </Show>
    <nav class="dk" aria-label="Pages">
      <div class="dk-pill frost" role="tablist" style={{ "--at": at() }}>
        <i class="dk-thumb" />
        <For each={PAGES}>{(p) => <button role="tab" aria-selected={page() === p.v} aria-label={p.label} onClick={() => { if (page() !== p.v) haptic("select"); setMenu(false); send({ type: "VIEW", view: p.v }); }}><p.icon size={21} /></button>}</For>
      </div>
      <button class="dk-plus frost" aria-label="Add" aria-expanded={menu()} data-open={menu() ? "" : undefined} onClick={plus}><Plus size={24} stroke-width={2.4} /></button>
    </nav>
  </Show>;
}
