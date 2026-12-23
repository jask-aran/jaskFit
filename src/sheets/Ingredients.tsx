import { settingsParts } from "../core/settings";
import { screen } from "../ui/screen";
import { For, Show } from "solid-js";
import { Plus, ScanBarcode } from "lucide-solid";
import { back, open } from "../app/nav";
import { Full } from "../ui/kit";
import { Ring } from "../ui/food";
import { Find, HoldRow, IconAct } from "../ui/kitchen";

// Your ingredients, in Settings: every food you've scanned, made or used, to look up, edit or add to. Day to day they
// are found from Add food.
export default function Ingredients() {
  const s = screen(settingsParts.foods()), d = () => s.data, custom = () => s.act("custom"), edit = (id: string) => open({ name: "food", foodId: id });
  const FROM = { common: "Common food", scanned: "Scanned" };
  return <Full title="Ingredients" sub={String(d().count)} onBack={back} pane class="wo kt"
    action={<span class="kn-acts"><IconAct label="Scan into kitchen" onClick={() => open({ name: "scan", target: "library" })}><ScanBarcode /></IconAct><IconAct label="Custom ingredient" onClick={custom}><Plus /></IconAct></span>}>
    <section class="pn-sec kn-top"><Find label="Search ingredients" value={d().search} onInput={(text) => s.act("search", { text })} /></section>
    <section class="pn-sec"><For each={d().foods}>{(f) => <HoldRow name={f.name} sub={[f.brand ?? (f.from && FROM[f.from]), `per ${f.per}`].filter(Boolean).join(" · ")} kcal={f.kcal} m={f} label={f.name} onClick={() => edit(f.id)}
        menu={() => [{ label: `Add to ${d().into}`, run: () => s.act("addToMeal", { food: f.id }) }, { label: "Edit", run: () => edit(f.id) }]} />}</For>
      <Show when={d().search && !d().foods.length}><button class="pn-row pn-quiet" onClick={custom}><span class="pn-lead"><Plus />Custom ingredient</span></button></Show>
      <Show when={!d().search && d().offers.length}><div class="kn-staples"><For each={d().offers}>{(f) => <button aria-label={`Add ${f.name}`} onClick={() => s.act("keep", { food: f.id })}><Ring m={f} />{f.name}<Plus aria-hidden="true" /></button>}</For></div></Show></section>
  </Full>;
}
