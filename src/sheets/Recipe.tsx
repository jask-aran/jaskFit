import { Show, createMemo, onMount, onCleanup } from "solid-js";
import { Search, ScanBarcode, Camera, Check, Trash2, Plus } from "lucide-solid";
import { state, putRecipe } from "../store/store";
import { uid, ofGrams } from "../domain/calc";
import { close, open, E, unit } from "../ctx";
import { toast } from "../ui/kit";
import { Picker } from "./Picker";
import { picking, setPicking } from "./pick";
import { draft, setDraft, resetDraft } from "./draft";
import { BuilderPanel, Lines } from "./Builder";
import { setPendingPhoto } from "./Scan";
import { PhotoInput } from "./PhotoButton";
import type { Recipe as R } from "../domain/types";

// Add recipe (spec N2): the Add meal screen without a meal type or time. A recipe has a name; you don't have to cook to make one.
export default function Recipe(p: { recipeId?: string }) {
  const existing = () => p.recipeId ? state.recipes.find((r) => r.id === p.recipeId) : undefined;
  onMount(() => { const r = existing(); resetDraft(r ? { name: r.name, recipeId: r.id, ingredients: r.ingredients.map((i) => ({ ...i })) } : {}); setPicking(null); });
  onCleanup(() => setPicking(null));
  const tot = createMemo(() => draft.ingredients.reduce((a, i) => { const m = ofGrams(i.per100, i.g || 0); return { kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }; }, { kcal: 0, p: 0, c: 0, f: 0 }));
  const raw = () => draft.ingredients.reduce((s, i) => s + (i.g || 0), 0);
  const ok = () => draft.name.trim() && draft.ingredients.length;
  const save = async () => { if (!ok()) return; const r: R = { id: existing()?.id ?? uid(), name: draft.name.trim(), ingredients: draft.ingredients.filter((i) => i.g > 0).map((i) => ({ ...i })), lastCookedG: existing()?.lastCookedG };
    await putRecipe(r); close(); toast(`${existing() ? "Saved" : "Added"} ${r.name}`); };
  return <BuilderPanel label={existing() ? "Recipe" : "Add recipe"} onClose={close}
    head={<input class="mealname" placeholder="Recipe name" value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} aria-label="Recipe name" />}
    foot={<div class="abar">
      <div class="abar-pill frost">
        <button aria-label="Search" onClick={() => setPicking("cook")}><Search size={20} /></button>
        <button aria-label="Scan barcode" onClick={() => open({ name: "scan", target: "cook" })}><ScanBarcode size={20} /></button>
        <PhotoInput label="Photo of a label" capture={true} onPhoto={(f) => { setPendingPhoto(f); open({ name: "scan", target: "cook" }); }}><Camera size={20} /></PhotoInput>
      </div>
      <button class="abar-go" aria-label="Save recipe" disabled={!ok()} onClick={save}><Check size={24} stroke-width={2.6} /></button>
    </div>}>
    <div class="am-stats">
      <div class="am-s"><span class="lbl">Whole recipe</span><b class="mono">{E(tot().kcal).replace(/ .*/, "")}<small> {unit()}</small></b>
        <span class="am-mac"><i class="p">P {Math.round(tot().p)}</i><i class="c">C {Math.round(tot().c)}</i><i class="f">F {Math.round(tot().f)}</i></span></div>
      <div class="am-s"><span class="lbl">Raw weight</span><b class="mono">{Math.round(raw())}<small> g</small></b><span class="am-mac" style={{ color: "rgba(255,255,255,.5)" }}>{draft.ingredients.length} ingredients</span></div>
    </div>
    <Lines numbered items={draft.ingredients.map((i) => ({ ...i }))} onGrams={(i, g) => setDraft("ingredients", i, "g", g)} onRemove={(i) => setDraft("ingredients", (l) => l.filter((_, j) => j !== i))}
      after={<Show when={picking() === "cook"} fallback={<button class="pk-add" onClick={() => setPicking("cook")}><Plus size={18} />Add ingredient</button>}><Picker target="cook" canClose={true} /></Show>} />
  </BuilderPanel>;
}
