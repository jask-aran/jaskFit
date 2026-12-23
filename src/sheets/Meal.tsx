import { mealModel } from "../app/models/meal";
import { reportSaveError } from "../port";
import { Button } from "@/components/ui/controls";
import { For, Show } from "solid-js";
import { ScanBarcode } from "lucide-solid";
import { copy, macrosOf } from "../domain/entry";
import { amountText, takenText } from "../domain/amount";
import { close, open } from "../app/nav";
import { Full } from "../ui/kit";
import { Btn, DropMenu, MoreButton, RingPlus } from "../ui/food";
import { HoldRow, Makeup, PaneRow } from "../ui/kitchen";
import { foodMenu } from "../app/takeOut";
import type { Entry } from "../domain/types";

// A meal (canvas 3 · Meal): Breakfast, Lunch, Snack or Dinner of a day. What's in it, each food with its amount and
// energy; tap one to change how much, hold it for its menu. It saves as you go: Add food writes straight in, so there is nothing to commit.
// Under it, what you often have at this meal, one tap each.
export default function Meal(p: { mealId?: string; items?: Entry[]; at?: number }) {
  const { mealAt, busy, meal, items, tot, lib, dayLabel, yesterday, addAll, often, addNow, menu, from, add } = mealModel(p);
  // One you could add: a tap opens How much, its ring adds it as it was.
  const offer = (e: Entry) => <PaneRow name={e.name} sub={amountText(e, lib())} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={e.name}
    onClick={() => open({ name: "amount", entry: copy(e), target: "meal" })} end={<RingPlus m={macrosOf(e)} label={`Add ${e.name}`} onClick={() => addNow(e)} />} />;
  return <Full title={mealAt().band} sub={dayLabel()} onBack={close} pane class="wo kt"
    foot={<div class="wo-foot"><Btn small onClick={() => add(true)}><ScanBarcode size={18} />Scan</Btn><Btn small onClick={() => { if (!busy()) open({ name: "estimate" }); }}>Estimate</Btn><Btn onClick={() => add()}>Add food</Btn></div>}
    action={<DropMenu label="Meal actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />}>
    <section class="pn-sec"><Makeup kcal={tot().kcal} m={tot()} /></section>
    <section class="pn-sec"><span class="lbl">Food · {items().length}</span>
      <For each={items()} fallback={<div class="pn-row pn-quiet">Nothing added yet</div>}>{(e) => <HoldRow name={e.name} sub={[takenText(e, lib()), from(e)].filter(Boolean).join(" · ")} kcal={macrosOf(e).kcal} m={macrosOf(e)} label={`${e.name}, ${amountText(e, lib())}`}
        onClick={() => { if (!busy()) open({ name: "amount", entry: e, target: "meal", editing: true }); }}
        menu={() => foodMenu(meal, e, () => { if (!busy()) open({ name: "amount", entry: e, target: "meal", editing: true }); }, reportSaveError)} />}</For></section>
    <Show when={yesterday().length}><section class="pn-sec"><div class="kt-head"><span class="lbl">Yesterday</span><Show when={yesterday().length > 1}><Button variant="ghost" size="sm" onClick={addAll}>Add all</Button></Show></div>
      <For each={yesterday()}>{offer}</For></section></Show>
    <Show when={often().length}><section class="pn-sec"><span class="lbl">Often at {mealAt().band.toLowerCase()}</span><For each={often()}>{offer}</For></section></Show>
  </Full>;
}
