import * as foods from "../core/food";
import { screen } from "../ui/screen";
import { Button } from "@/components/ui/controls";
import { For, Show } from "solid-js";
import { ArrowRight, BookOpen, CookingPot, CopyPlus, ScanBarcode, Trash2 } from "lucide-solid";
import { BANDS, parseKey } from "../domain/calc";
import { close, open, today } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn, DropMenu, MoreButton, RingPlus, type MenuItem } from "../ui/food";
import { arrivals } from "../ui/arrive";
import { HoldRow, Makeup, PaneRow } from "../ui/kitchen";
import { foodMenu } from "../ui/foodMenu";
import type { Entry } from "../domain/types";

// A meal (canvas 3 · Meal): Breakfast, Lunch, Snack or Dinner of a day. What's in it, each food with its amount and
// energy; tap one to change how much, hold it for its menu. It saves as you go: Add food writes straight in, so there is nothing to commit.
// Under it, what you often have at this meal, one tap each.
export default function Meal(p: { mealId?: string; items?: Entry[]; at?: number }) {
  const s = screen(foods.meal({ name: "meal", ...p })), d = () => s.data;
  const arrive = arrivals();
  const menu = (): MenuItem[] => [
    ...(d().foods.length ? [{ label: "Save as recipe", icon: <BookOpen />, run: () => s.act("saveAsRecipe") }, { label: d().day === today() ? "Log again now" : "Log again today", icon: <CopyPlus />, run: () => s.act("logAgain") }] : []),
    { label: "Cook something", icon: <CookingPot />, run: () => open({ name: "cook", forMeal: true }) },
    ...BANDS.filter(b => b.name !== d().name).map(b => ({ label: `Move to ${b.name}`, icon: <ArrowRight />, run: () => s.act("moveTo", { name: b.name }) })),
    ...(d().id ? [{ label: "Delete", icon: <Trash2 />, danger: true, run: () => s.act("delete") }] : []),
  ];
  // One you could add: a tap opens How much, its ring adds it as it was.
  const offer = (e: ReturnType<typeof d>["often"][number]) => <PaneRow name={e.name} sub={e.amount} kcal={e.kcal} m={e} label={e.name}
    onClick={() => s.act("openOffered", { food: e.id })} end={<RingPlus m={e} label={`Add ${e.name}`} onClick={() => s.act("addOffered", { food: e.id })} />} />;
  return <Full title={d().name} sub={parseKey(d().day).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} onBack={close} pane class="wo kt"
    foot={<div class="wo-foot"><Btn small onClick={() => s.act("add", { scan: true })}><ScanBarcode size={18} />Scan</Btn><Btn small onClick={() => { if (!d().busy) open({ name: "estimate" }); }}>Estimate</Btn><Btn onClick={() => s.act("add", {})}>Add food</Btn></div>}
    action={<DropMenu label="Meal actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />}>
    <section class="pn-sec"><Makeup kcal={d().total.kcal} m={d().total} /></section>
    <section class="pn-sec"><span class="lbl">Food · {d().foods.length}</span>
      <For each={d().foods} fallback={<div class="pn-row pn-quiet">Nothing added yet</div>}>{(e) => { const much = () => s.act("changeAmount", { food: e.id });
        return <HoldRow ref={arrive} name={e.name} sub={[e.amount, e.from].filter(Boolean).join(" · ")} kcal={e.kcal} m={e} label={`${e.name}, ${e.amount}`} onClick={much} menu={() => foodMenu(e, much, () => s.act("remove", { food: e.id }))} />; }}</For></section>
    <Show when={d().yesterday.length}><section class="pn-sec"><div class="kt-head"><span class="lbl">Yesterday</span><Show when={d().yesterday.length > 1}><Button variant="ghost" size="sm" onClick={() => s.act("addYesterday")}>Add all</Button></Show></div>
      <For each={d().yesterday}>{offer}</For></section></Show>
    <Show when={d().often.length}><section class="pn-sec"><span class="lbl">Often at {d().name.toLowerCase()}</span><For each={d().often}>{offer}</For></section></Show>
  </Full>;
}
