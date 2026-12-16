import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { Plus, Trash2, Search, ScanBarcode, Camera, Refrigerator, BookOpen, Check, ChevronDown } from "lucide-solid";
import { state, putEvent, deleteEvent } from "../store/store";
import { BANDS, bandOf, mealTotal, mealTitle, uid, dayView, dateKey } from "../domain/calc";
import { copy, macrosOf, recipeYield } from "../domain/entry";
import { close, open, E, unit, logTime } from "../ctx";
import { toast } from "../ui/kit";
import { picking, setPicking } from "./pick";
import { meal, setMeal, resetMeal } from "./mealDraft";
import { BuilderPanel, Lines } from "./Builder";
import { setPendingPhoto } from "./Scan";
import { PhotoInput } from "./PhotoButton";
import type { Meal as MealT } from "../domain/types";

const recipeYieldOf = (id: string) => { const r = state.recipes.find((x) => x.id === id); return r ? recipeYield(r) : 100; };
const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const withTime = (t: number, v: string) => { const d = new Date(t); const [h, m] = v.split(":").map(Number); d.setHours(h, m); return d.getTime(); };
const atHour = (t: number, h: number) => { const d = new Date(t); d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); return d.getTime(); };

// Add meal (spec N1): no name. A meal type and a time, what it adds up to and what's left today, a numbered list, and a frosted action bar.
export default function Meal(p: { mealId?: string; keep?: boolean; at?: number }) {
  const existing = () => p.mealId ? state.events.find((e) => e.id === p.mealId) as MealT | undefined : undefined;
  const [only, setOnly] = createSignal<"fridge" | "recipes" | undefined>();
  const [menu, setMenu] = createSignal(false);
  onMount(() => { const m = existing(); if (m) resetMeal({ id: m.id, at: m.at, when: "time", items: m.items.map((i) => ({ ...i, src: { ...i.src }, per: { ...i.per } })) }); else if (!p.keep) resetMeal({ at: p.at ?? logTime(), when: p.at ? "time" : "Now" }); setPicking(null); });
  onCleanup(() => setPicking(null));
  const tot = createMemo(() => mealTotal(meal));
  // What's left today once this meal is in: the day's other meals plus this one, against the day's target.
  const day = createMemo(() => dayView(state.events.filter((e) => e.id !== meal.id), dateKey(meal.at)));
  const left = () => { const t = day().target; if (!t) return undefined; const d = day().total, m = tot();
    return { kcal: t.kcal - d.kcal - m.kcal, p: t.p - d.p - m.p, c: t.c - d.c - m.c, f: t.f - d.f - m.f }; };
  const recent = createMemo(() => { const seen = new Set<string>(); return (state.events.filter((e) => e.kind === "meal") as MealT[]).sort((a, b) => b.at - a.at)
    .filter((m) => { const k = m.items.map((i) => i.name).join("|"); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4); });
  const addFrom = (m: MealT) => setMeal("items", (l) => [...l, ...m.items.map(copy)]);
  const pick = (o?: "fridge" | "recipes") => { setMenu(false); setOnly(o); setPicking("meal"); };
  const save = async () => {
    const m: MealT = { id: meal.id ?? uid(), kind: "meal", at: meal.at, items: meal.items.filter((i) => i.amt > 0).map((i) => ({ ...i, src: { ...i.src }, per: { ...i.per } })) };
    if (!m.items.length) { if (existing()) { await deleteEvent(existing()!); close(); } return; }
    await putEvent(m); close(); toast(`${existing() ? "Saved" : "Logged"} ${mealTitle(m)} · ${E(tot().kcal)} ${unit()}`, existing() ? undefined : () => deleteEvent(m));
  };
  const del = async () => { const m = existing()!; await deleteEvent(m); close(); toast("Meal deleted", () => putEvent(m)); };
  // Ported from the design board's cook screen (project/Cook.dc.html): its markup and inline styles, with this
  // meal's data in place of the board's sample. A meal is the same shape: items with amounts, a total, a commit.
  const amtOf = (e: MealT["items"][number]) => e.src.kind === "recipe" ? { v: Math.round(e.amt / (recipeYieldOf(e.src.id) / 100)), u: "%" } : { v: Math.round(e.amt * 10) / 10, u: e.base === "serving" ? "srv" : e.base };
  const setAmt = (i: number, v: number, u: string) => { const e = meal.items[i]; setMeal("items", i, { ...e, amt: u === "%" ? v * recipeYieldOf((e.src as any).id) / 100 : v }); };
  const sub = (e: MealT["items"][number]) => e.src.kind === "recipe" ? "Dish · from recipe" : e.src.kind === "cook" ? "Dish · from the fridge" : e.src.kind === "food" ? (state.foods.find((f) => f.id === (e.src as any).id)?.brand ?? "") : "";
  const band = () => bandOf(meal.at).name;
  const go = () => open({ name: "add", target: "meal" });
  return <div class="full" role="dialog" aria-label={existing() ? "Meal" : "Add meal"} style="display:flex;flex-direction:column">
    <div style="padding:calc(22px + var(--safe-t)) 20px 0;display:flex;justify-content:space-between;align-items:center">
      <button onClick={close} aria-label="Back" style="width:44px;height:44px;display:flex;align-items:center;color:#9a9ca1"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div style="text-align:center"><div class="lbl">{existing() ? "Meal" : "New meal"} · <input type="time" aria-label="Time" value={hhmm(meal.at)} onInput={(e) => setMeal({ when: "time", at: withTime(meal.at, e.currentTarget.value) })} style="background:none;border:0;color:inherit;font:inherit;letter-spacing:inherit;padding:0;width:44px;color-scheme:dark" /></div>
        <label style="font-size:17px;font-weight:600;margin-top:2px;display:inline-flex;align-items:center;gap:4px;position:relative">{band()}<ChevronDown size={14} color="#9a9ca1" />
          <select aria-label="Meal type" value={band()} onChange={(e) => { const b = BANDS.find((x) => x.name === e.currentTarget.value)!; setMeal({ when: "time", at: atHour(meal.at, b.at) }); }} style="position:absolute;inset:0;opacity:0"><For each={BANDS}>{(b) => <option value={b.name}>{b.name}</option>}</For></select></label></div>
      <Show when={existing()} fallback={<span style="width:44px" />}><button onClick={del} aria-label="Delete meal" style="width:44px;display:flex;justify-content:flex-end;color:#9a9ca1"><Trash2 size={17} /></button></Show>
    </div>
    <div style="margin:16px 20px 0;display:flex;gap:8px;font-size:12px">
      <button onClick={go} style="padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:#c9cbcf">Scan</button><button onClick={go} style="padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:#c9cbcf">Label</button><button onClick={go} style="padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:#c9cbcf">Search</button><button onClick={go} style="padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:#c9cbcf">Fridge</button><button onClick={go} style="padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.06);color:#c9cbcf">Recipe</button>
    </div>
    <div style="flex:1;overflow-y:auto">
    <div class="lbl" style="margin:20px 20px 6px;display:flex;justify-content:space-between"><span>Food items</span><span>kcal</span></div>
    <div style="padding:0 20px">
      <For each={meal.items}>{(e, i) => <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid rgba(255,255,255,.06)">
        <div style="flex:1;min-width:0"><div style="font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{e.name}</div><Show when={sub(e)}><div style="font-size:11px;color:#9a9ca1;margin-top:2px">{sub(e)}</div></Show></div>
        <label class="mono" style="font-size:14px;padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.07);background:#131416;display:flex;align-items:baseline;gap:3px"><input inputmode="decimal" aria-label={`${e.name} amount`} value={amtOf(e).v} onInput={(ev) => setAmt(i(), +ev.currentTarget.value || 0, amtOf(e).u)} style={`width:${Math.max(2, String(amtOf(e).v).length) + 1}ch;background:none;border:0;color:inherit;font:inherit;padding:0;text-align:right;outline:none`} />{amtOf(e).u}</label>
        <span class="mono" style="width:44px;text-align:right;font-size:13px;color:#9a9ca1">{E(macrosOf(e).kcal).replace(/ .*/, "")}</span>
        <button aria-label={`Remove ${e.name}`} onClick={() => setMeal("items", (l) => l.filter((_, j) => j !== i()))} style="color:#6f7176;font-size:16px;width:16px">×</button>
      </div>}</For>
      <button class="af-open" onClick={go} style="display:block;width:100%;text-align:left;padding:10px 0;border-top:1px solid rgba(255,255,255,.06);font-size:14px;color:#9a9ca1">+ Add food</button>
    </div>
    <div style="margin:12px 20px 0;padding:16px;border-radius:16px;background:rgba(255,255,255,.05)">
      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;text-align:center">
        <div><div class="mono" style="font-size:18px">{E(tot().kcal).replace(/ .*/, "")}</div><div class="lbl" style="margin-top:3px">{unit()}</div></div>
        <div><div class="mono" style="font-size:18px;color:#ef7d62">{Math.round(tot().p)}</div><div class="lbl" style="margin-top:3px">P g</div></div>
        <div><div class="mono" style="font-size:18px;color:#e6b84a">{Math.round(tot().c)}</div><div class="lbl" style="margin-top:3px">C g</div></div>
        <div><div class="mono" style="font-size:18px;color:#b493f0">{Math.round(tot().f)}</div><div class="lbl" style="margin-top:3px">F g</div></div>
      </div>
    </div>
    <Show when={!meal.items.length && recent().length}>
      <div class="lbl" style="margin:20px 20px 4px">Again? · one tap adds it</div>
      <div style="padding:0 20px"><For each={recent()}>{(m, i) => <button onClick={() => addFrom(m)} style={`display:flex;justify-content:space-between;width:100%;text-align:left;padding:9px 0;font-size:14px;${i() ? "border-top:1px solid rgba(255,255,255,.06)" : ""}`}><span>{m.items.map((x) => x.name).join(", ")} <span style="color:#6f7176">· {bandOf(m.at).name.toLowerCase()}</span></span><span class="mono" style="color:#9a9ca1;font-size:12px">{E(mealTotal(m).kcal).replace(/ .*/, "")}</span></button>}</For></div>
    </Show>
    </div>
    <div style="padding:12px 20px calc(20px + var(--safe-b))">
      <Show when={left()}>{(l) => <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-top:1px solid rgba(255,255,255,.06);font-size:14px"><span>Left today <span style="font-size:11px;color:#9a9ca1">· with this meal</span></span><span class="mono" style={`font-size:13px;${l().kcal < 0 ? "color:#e0b04a" : ""}`}>{E(Math.abs(l().kcal))}{l().kcal < 0 ? " over" : ""}</span></div>}</Show>
      <button onClick={save} disabled={!meal.items.length && !existing()} style={`width:100%;margin-top:8px;height:52px;border-radius:12px;background:#f2f2f4;color:#16171a;font-size:14px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;${!meal.items.length && !existing() ? "opacity:.45" : ""}`}><span>{existing() ? "Save meal" : "Log meal"}</span><Show when={meal.items.length}><span style="font-size:10px;font-weight:400;color:#55575c">{meal.items.length} item{meal.items.length > 1 ? "s" : ""} · {E(tot().kcal)} · {band().toLowerCase()}</span></Show></button>
    </div>
  </div>;
}
