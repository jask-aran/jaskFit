import { ingredientsModel } from "../app/models/ingredients";
import { state } from "../app/log";
import { For, Show } from "solid-js";
import { Plus, ScanBarcode } from "lucide-solid";
import { fromFood, macrosOf } from "../domain/entry";
import { back, open, logTime } from "../app/nav";
import { Full } from "../ui/kit";
import { Ring } from "../ui/food";
import { Find, HoldRow, IconAct } from "../ui/kitchen";
import { mealAtTime } from "../app/mealEditor";
import type { Food } from "../domain/types";
// Your ingredients, in Settings: every food you've scanned, made or used, to look up, edit or add to. Day to day they
// are found from Add food.
export default function Ingredients() {
  const { q, setQ, foods, staple, keep, custom } = ingredientsModel();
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
