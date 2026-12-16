import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { Plus, Trash2, Search, ScanBarcode, Camera, Refrigerator, BookOpen, Check, ChevronDown } from "lucide-solid";
import { state, putEvent, deleteEvent } from "../store/store";
import { BANDS, bandOf, mealTotal, mealTitle, uid, dayView, dateKey } from "../domain/calc";
import { close, open, E, unit, logTime } from "../ctx";
import { toast } from "../ui/kit";
import { Picker } from "./Picker";
import { picking, setPicking } from "./pick";
import { meal, setMeal, resetMeal } from "./mealDraft";
import { BuilderPanel, Lines } from "./Builder";
import { setPendingPhoto } from "./Scan";
import { PhotoInput } from "./PhotoButton";
import type { Meal as MealT } from "../domain/types";

const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const withTime = (t: number, v: string) => { const d = new Date(t); const [h, m] = v.split(":").map(Number); d.setHours(h, m); return d.getTime(); };
const atHour = (t: number, h: number) => { const d = new Date(t); d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); return d.getTime(); };

// Add meal (spec N1): no name. A meal type and a time, what it adds up to and what's left today, a numbered list, and a frosted action bar.
export default function Meal(p: { mealId?: string; keep?: boolean; at?: number }) {
  const existing = () => p.mealId ? state.events.find((e) => e.id === p.mealId) as MealT | undefined : undefined;
  const [only, setOnly] = createSignal<"fridge" | "recipes" | undefined>();
  const [menu, setMenu] = createSignal(false);
  onMount(() => { const m = existing(); if (m) resetMeal({ id: m.id, at: m.at, when: "time", name: "", items: m.items.map((i) => ({ ...i })) }); else if (!p.keep) resetMeal({ at: p.at ?? logTime(), when: p.at ? "time" : "Now" }); setPicking(null); });
  onCleanup(() => setPicking(null));
  const tot = createMemo(() => mealTotal({ items: meal.items } as MealT));
  // What's left today once this meal is in: the day's other meals plus this one, against the day's target.
  const day = createMemo(() => dayView(state.events.filter((e) => e.id !== meal.id), dateKey(meal.at)));
  const left = () => { const t = day().target; if (!t) return undefined; const d = day().total, m = tot();
    return { kcal: t.kcal - d.kcal - m.kcal, p: t.p - d.p - m.p, c: t.c - d.c - m.c, f: t.f - d.f - m.f }; };
  const recent = createMemo(() => { const seen = new Set<string>(); return (state.events.filter((e) => e.kind === "meal") as MealT[]).sort((a, b) => b.at - a.at)
    .filter((m) => { const k = m.items.map((i) => i.name).join("|"); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4); });
  const addFrom = (m: MealT) => setMeal("items", (l) => [...l, ...m.items.map((i) => ({ ...i, id: uid() }))]);
  const pick = (o?: "fridge" | "recipes") => { setMenu(false); setOnly(o); setPicking("meal"); };
  const save = async () => {
    const m: MealT = { id: meal.id ?? uid(), kind: "meal", at: meal.at, items: meal.items.filter((i) => i.g > 0).map((i) => ({ ...i })) };
    if (!m.items.length) { if (existing()) { await deleteEvent(existing()!); close(); } return; }
    await putEvent(m); close(); toast(`${existing() ? "Saved" : "Logged"} ${mealTitle(m)} · ${E(tot().kcal)} ${unit()}`, existing() ? undefined : () => deleteEvent(m));
  };
  const del = async () => { const m = existing()!; await deleteEvent(m); close(); toast("Meal deleted", () => putEvent(m)); };
  const neg = (x: number) => x < 0;
  return <BuilderPanel label={existing() ? "Meal" : "Add meal"} onClose={close}
    head={<div class="am-head"><b>{existing() ? "Meal" : "Add meal"}</b>
      <label class="am-slot"><select aria-label="Meal type" value={bandOf(meal.at).name} onChange={(e) => { const b = BANDS.find((x) => x.name === e.currentTarget.value)!; setMeal({ when: "time", at: atHour(meal.at, b.at) }); }}>
        <For each={BANDS}>{(b) => <option value={b.name}>{b.name}</option>}</For></select><ChevronDown size={14} /></label></div>}
    right={<input type="time" class="bld-time" aria-label="Time" value={hhmm(meal.at)} onInput={(e) => setMeal({ when: "time", at: withTime(meal.at, e.currentTarget.value) })} />}
    foot={<div class="abar">
      <div class="abar-pill frost">
        <button aria-label="Search" onClick={() => pick()}><Search size={20} /></button>
        <button aria-label="Scan barcode" onClick={() => open({ name: "scan", target: "meal" })}><ScanBarcode size={20} /></button>
        <PhotoInput label="Photo of a label or plate" capture={true} onPhoto={(f) => { setPendingPhoto(f); open({ name: "scan", target: "meal" }); }}><Camera size={20} /></PhotoInput>
        <button aria-label="From fridge" onClick={() => pick("fridge")}><Refrigerator size={20} /></button>
        <button aria-label="From recipe" onClick={() => pick("recipes")}><BookOpen size={20} /></button>
      </div>
      <button class="abar-go" aria-label={existing() ? "Save meal" : "Log meal"} disabled={!meal.items.length && !existing()} onClick={save}><Check size={24} stroke-width={2.6} /></button>
    </div>}>
    <div class="am-stats">
      <div class="am-s"><span class="lbl">This meal</span><b class="mono">{E(tot().kcal).replace(/ .*/, "")}<small> {unit()}</small></b>
        <span class="am-mac"><i class="p">P {Math.round(tot().p)}</i><i class="c">C {Math.round(tot().c)}</i><i class="f">F {Math.round(tot().f)}</i></span></div>
      <Show when={left()}>{(l) => <div class="am-s"><span class="lbl">Left today</span><b class="mono" data-neg={neg(l().kcal) ? "" : undefined}>{E(Math.abs(l().kcal)).replace(/ .*/, "")}<small> {neg(l().kcal) ? "over" : unit()}</small></b>
        <span class="am-mac"><i class="p">P {Math.round(l().p)}</i><i class="c">C {Math.round(l().c)}</i><i class="f">F {Math.round(l().f)}</i></span></div>}</Show>
    </div>
    <Lines numbered items={meal.items.map((i) => ({ ...i, foodId: i.ref?.type === "food" ? i.ref.id : undefined, tag: i.ref?.type === "cook" ? "fridge" : undefined, fixed: i.serving === "portion" ? "portion" : undefined }))}
      onGrams={(i, g, l) => setMeal("items", i, { g, serving: l && l !== "100 g" ? l : undefined })}
      onRemove={(i) => setMeal("items", (l) => l.filter((_, j) => j !== i))}
      after={<Show when={picking() === "meal"} fallback={<div class="am-addwrap">
          <button class="pk-add" aria-expanded={menu()} onClick={() => setMenu(!menu())}><Plus size={18} />Add</button>
          <Show when={menu()}><div class="am-menu frost" role="menu">
            <button role="menuitem" onClick={() => pick("fridge")}><Refrigerator size={17} />From fridge</button>
            <button role="menuitem" onClick={() => pick("recipes")}><BookOpen size={17} />From recipe</button>
            <button role="menuitem" onClick={() => pick()}><Search size={17} />Search</button>
          </div></Show>
        </div>}><Picker target="meal" only={only()} canClose={true} /></Show>} />
    <Show when={!meal.items.length && picking() !== "meal" && recent().length}>
      <div class="lbl" style={{ "margin-top": "18px" }}>Recent meals</div>
      <div class="list"><For each={recent()}>{(m) => <button class="row tap" onClick={() => addFrom(m)}><span class="main">{m.items.map((i) => i.name).join(", ")}<div class="sub">{bandOf(m.at).name}</div></span><span class="val">{E(mealTotal(m).kcal)}</span><Plus size={16} class="add" /></button>}</For></div>
    </Show>
    <Show when={existing()}><button class="bld-del" onClick={del}><Trash2 size={15} /> Delete meal</button></Show>
  </BuilderPanel>;
}
