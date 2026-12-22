import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { haptic } from "@/components/ui/haptics";
import { Plus, ScanBarcode } from "lucide-solid";
import { matches, queryOf } from "../domain/foodSearch";
import { deleteFood, saveScannedFood, state } from "../store/store";
import { staples } from "../domain/starters";
import { loadFoodDb } from "../services/foods";
import { fromFood, macrosOf } from "../domain/entry";
import { back, open, logTime } from "../ctx";
import { Full, reportSaveError, toast } from "../ui/kit";
import { Ring } from "../ui/food";
import { Find, HoldRow, IconAct } from "../ui/kitchen";
import { mealAtTime } from "./mealDraft";
import type { Food } from "../domain/types";

const FEW = 10;
// Your ingredients, in Settings: every food you've scanned, made or used, to look up, edit or add to. Day to day they
// are found from Add food.
export default function Ingredients() {
  const [q, setQ] = createSignal(""), [db, setDb] = createSignal<Food[]>([]);
  const foods = createMemo(() => state.foods.filter(f => matches(`${f.name} ${f.brand ?? ""}`, queryOf(q()))).sort((a, b) => a.name.localeCompare(b.name)));
  // A short list offers staples, from the bundled foods.
  createEffect(() => { if (state.foods.length < FEW) loadFoodDb().then(setDb).catch(() => {}); });
  const staple = createMemo(() => { if (state.foods.length >= FEW) return []; const mine = new Set(state.foods.map(f => f.id)); return staples(db()).filter(f => !mine.has(f.id)).slice(0, 8); });
  const keep = async (f: Food) => { haptic("confirm"); try { await saveScannedFood(f); toast(`${f.name} added`, () => deleteFood(f.id)); } catch (error) { reportSaveError(error); } };
  const custom = () => open({ name: "food", name0: q().trim() || undefined });
  const row = (f: Food) => {
    const e = () => fromFood(f);
    const per = () => f.base === "serving" ? (f.units[0] ? `per ${f.units[0].label}` : "per serving") : `per ${e().amt} ${f.base}`;
    return <HoldRow name={f.name} sub={[f.brand ?? (f.id.startsWith("gen-") ? "Common food" : f.barcode ? "Scanned" : ""), per()].filter(Boolean).join(" · ")}
      kcal={macrosOf(e()).kcal} m={macrosOf(e())} label={f.name} onClick={() => open({ name: "food", foodId: f.id })}
      menu={() => [{ label: `Add to ${mealAtTime(logTime()).band}`, run: () => open({ name: "amount", entry: fromFood(f), target: "log" }) }, { label: "Edit", run: () => open({ name: "food", foodId: f.id }) }]} />;
  };
  return <Full title="Ingredients" sub={String(state.foods.length)} onBack={back} pane class="wo kt"
    action={<span class="kn-acts"><IconAct label="Scan into kitchen" onClick={() => open({ name: "scan", target: "library" })}><ScanBarcode /></IconAct><IconAct label="Custom ingredient" onClick={custom}><Plus /></IconAct></span>}>
    <section class="pn-sec kn-top"><Find label="Search ingredients" value={q()} onInput={setQ} /></section>
    <section class="pn-sec"><For each={foods()}>{row}</For>
      <Show when={q() && !foods().length}><button class="pn-row pn-quiet" onClick={custom}><span class="pn-lead"><Plus />Custom ingredient</span></button></Show>
      <Show when={!q() && staple().length}><div class="kn-staples"><For each={staple()}>{(f) => <button aria-label={`Add ${f.name}`} onClick={() => keep(f)}><Ring m={f.per} />{f.name}<Plus aria-hidden="true" /></button>}</For></div></Show></section>
  </Full>;
}
