import { Row } from "@/components/ui/row";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Trash2, Camera, X, Minus, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { state, putEvent, deleteEvent, putFood } from "../store/store";
import { fromCook } from "../domain/entry";
import { cookPer100, cookRemaining, ofGrams, uid, currentKg, goalOn, dateKey, parseKey, addDays, oneItemMeal, trend, weighIns } from "../domain/calc";
import { addItem } from "./mealDraft";
import type { Target } from "../machines/app";
import { back, close, open, E, unit, logTime, date } from "../ctx";
import { Full, NumInput, Sheet, toast, Spinner, Spark } from "../ui/kit";
import { PhotoInput } from "./PhotoButton";
import { savePhoto, photoUrl } from "../services/photos";
import type { Cook, Discard, Meal, WeighIn } from "../domain/types";

const hhmm = (t: number) => new Date(t).toTimeString().slice(0, 5);
const withTime = (t: number, v: string) => { const d = new Date(t); const [h, m] = v.split(":").map(Number); d.setHours(h, m); return d.getTime(); };

export function EatCook(p: { cookId: string; target?: Target }) {
  const cook = () => state.events.find((e) => e.id === p.cookId) as Cook | undefined;
  const left = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const [g, setG] = createSignal<number | undefined>();
  const per = () => cook() ? cookPer100(cook()!) : { kcal: 0, p: 0, c: 0, f: 0 };
  const log = async () => { const c = cook()!; const item = fromCook(c, g()!);
    if (p.target === "meal") { addItem(item); back(); return; }
    const m = oneItemMeal(logTime(), item); await putEvent(m); close(); toast(`Logged ${item.amt} g ${c.name}`, () => deleteEvent(m)); };
  return <Sheet label="Eat from fridge" onClose={close} foot={<Commit onClick={log} disabled={!g()} label={p.target === "meal" ? "Add to meal" : "Log it"} sub={g() ? `${g()} g · ${E(ofGrams(per(), g()!).kcal)} · ${Math.max(0, left() - g()!)} g stays` : undefined} />}><Show when={cook()}>
    <div class="lbl" style={{ "margin-bottom": "12px" }}>{cook()!.name} · {left()} g left</div>
    <div class="chips"><For each={[0.25, 0.5, 1].map((k) => ({ l: k === 1 ? "All" : k === .5 ? "Half" : "Quarter", g: Math.round(left() * k) }))}>{(o) => <button class="chip" aria-pressed={g() === o.g} onClick={() => setG(o.g)}>{o.l} · {o.g} g</button>}</For></div>
    <div style={{ display: "flex", gap: "12px", "align-items": "center", "margin-top": "14px" }}>
      <div style={{ width: "140px" }}><NumInput label="Grams" value={g()} unit="g" onInput={setG} autofocus /></div>
      <div style={{ flex: 1, "text-align": "right" }}><span class="mono" style={{ "font-size": "28px" }}>{E(ofGrams(per(), g() ?? 0).kcal)}</span><span class="muted"> {unit()}</span></div>
    </div>
  </Show></Sheet>;
}

// After not tracking exactly: weigh what's actually left, then say where the difference went.
export function Reconcile(p: { cookId: string }) {
  const cook = () => state.events.find((e) => e.id === p.cookId) as Cook | undefined;
  const thinks = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const [actual, setActual] = createSignal<number | undefined>();
  const gone = () => Math.max(0, thinks() - (actual() ?? thinks()));
  const [where, setWhere] = createSignal<"ate" | "threw" | "split">("ate");
  const [ate, setAte] = createSignal<number | undefined>();
  // The day it was eaten: any day since the cook (today first). Today logs now; an earlier day logs at lunch.
  const days = () => { const c = cook(); if (!c) return []; const n = Math.min(6, Math.max(0, Math.floor((parseKey(dateKey(Date.now())).getTime() - parseKey(dateKey(c.at)).getTime()) / 864e5))); return Array.from({ length: n + 1 }, (_, i) => addDays(dateKey(Date.now()), -i)); };
  const [day, setDay] = createSignal(dateKey(Date.now()));
  const dayName = (k: string) => k === dateKey(Date.now()) ? "Today" : k === addDays(dateKey(Date.now()), -1) ? "Yesterday" : parseKey(k).toLocaleDateString("en-AU", { weekday: "short" });
  const ateG = () => where() === "ate" ? gone() : where() === "threw" ? 0 : Math.min(gone(), ate() ?? 0);
  const at = () => day() === dateKey(Date.now()) ? logTime() : parseKey(day()).getTime() + 12.5 * 36e5;
  const per = () => cook() ? cookPer100(cook()!) : { kcal: 0, p: 0, c: 0, f: 0 };
  const apply = async () => {
    const c = cook()!; const made: (Meal | Discard)[] = []; const a = ateG(), t = gone() - a;
    if (a > 0) made.push(oneItemMeal(at(), fromCook(c, a)));
    if (t > 0) made.push({ id: uid(), kind: "discard", at: Date.now(), cookId: c.id, g: t, reason: "reconcile" });
    for (const m of made) await putEvent(m); close(); toast(`Fridge updated · ${actual()} g left`, () => made.forEach((m) => deleteEvent(m)));
  };
  const label = () => actual() === undefined ? "Weigh what's left" : gone() === 0 ? (actual()! > thinks() ? "More than expected" : "Nothing missing") : ateG() ? `Log ${E(ofGrams(per(), ateG()).kcal)} to ${dayName(day())}` : `Throw out ${gone()} g`;
  const sub = () => actual() === undefined ? undefined : `${actual()} g stays${ateG() && gone() - ateG() ? ` · ${gone() - ateG()} g thrown out` : ""}`;
  return <Sheet label="Weigh what's left" onClose={close} foot={<Commit onClick={apply} disabled={actual() === undefined || gone() === 0} label={label()} sub={sub()} />}><Show when={cook()}>
    <div class="lbl" style={{ "margin-bottom": "12px" }}>{cook()!.name} · app thinks {thinks()} g</div>
    <Row label="Actually left" detail="put it on the scale" end={<label class="mono pot-g"><input inputmode="decimal" aria-label="Actually left" autofocus value={actual() ?? ""} placeholder={String(thinks())} onInput={(e) => setActual(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} />
    <Show when={actual() !== undefined && gone() > 0}>
      <div class="rc-q">{gone()} g is gone. Where did it go?</div>
      <div class="rc-pick">
        <button aria-pressed={where() === "ate"} onClick={() => setWhere("ate")}>I ate it<small class="mono">a meal</small></button>
        <button aria-pressed={where() === "threw"} onClick={() => setWhere("threw")}>Threw out<small class="mono">waste, no kcal</small></button>
        <button aria-pressed={where() === "split"} onClick={() => setWhere("split")}>Some of each<small class="mono">split</small></button>
      </div>
      <Show when={where() !== "threw"}>
        <div class="lbl" style={{ margin: "16px 0 8px" }}>Eaten on</div>
        <div class="chips"><For each={days()}>{(k) => <button class="chip" aria-pressed={day() === k} onClick={() => setDay(k)}>{dayName(k)}</button>}</For></div>
      </Show>
      <Show when={where() === "split"}><Row label="I ate" detail="the rest was thrown out" end={<label class="mono it-amt"><input inputmode="decimal" aria-label="Ate grams" value={ate() ?? ""} placeholder="0" style={{ width: "5ch" }} onInput={(e) => setAte(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} /></Show>
    </Show>
    <Show when={actual() !== undefined && actual()! > thinks()}><div class="notice"><span class="dot warn" />More than the app thought. Edit the cook's pot weight instead.</div></Show>
  </Show></Sheet>;
}

export function Weigh() {
  const existing = createMemo(() => state.events.filter((e): e is WeighIn => e.kind === "weigh" && dateKey(e.at) === date()).sort((a, b) => b.at - a.at)[0]);
  const [kg, setKg] = createSignal<number | undefined>(existing()?.kg ?? (currentKg(state.events) ? Math.round(currentKg(state.events)! * 10) / 10 : undefined));
  const [photos, setPhotos] = createSignal<string[]>(existing()?.photos ?? []);
  const [uploading, setUploading] = createSignal(false);
  const [camOn, setCamOn] = createSignal(false); let cam: { shot: () => Promise<Blob | null> } | undefined;
  const goal = () => goalOn(state.events, date());
  const add = async (f: File) => { setUploading(true); try { const id = await savePhoto(f); setPhotos((l) => [...l, id]); } catch (e: any) { toast(e?.message ?? "Couldn't save photo"); } setUploading(false); };
  const save = async () => { const w: WeighIn = { id: existing()?.id ?? uid(), kind: "weigh", at: existing()?.at ?? logTime(), kg: kg()!, photos: photos() }; await putEvent(w); close(); toast(`${w.kg.toFixed(1)} kg saved`); };
  const tr = createMemo(() => trend(weighIns(state.events)));
  const dl = (days: number) => { const t = tr(); const last = t[t.length - 1]; const a = t.find((x) => x.at >= last.at - days * 864e5) ?? t[0]; return last.trend - a.trend; };
  const fmtD = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
  const step = (d: number) => setKg((k) => Math.round(((k ?? 70) + d) * 10) / 10);
  // A change is good when it heads toward the goal weight (down when losing, up when gaining); otherwise plain.
  const good = (d: number) => { const t = goal()?.targetKg, now = tr()[tr().length - 1]?.trend; return t === undefined || now === undefined || Math.abs(d) < 0.05 ? undefined : (t < now ? d < 0 : d > 0) ? "" : undefined; };
  return <Sheet label="Weigh-in" onClose={close} foot={<Commit onClick={save} disabled={!kg()} label={date() !== dateKey(Date.now()) ? "Save to this day" : "Save weigh-in"} sub={kg() ? `${kg()!.toFixed(1)} kg${photos().length ? ` · ${photos().length} photo${photos().length > 1 ? "s" : ""}` : ""}` : undefined} />}>
    <div class="lbl" style={{ display: "flex", "justify-content": "flex-end", "margin-bottom": "8px" }}><Show when={goal()?.targetKg}><button class="muted" style={{ "font-size": "13px" }} onClick={() => open({ name: "goals" })}>Goal {goal()!.targetKg} kg</button></Show></div>
    <div style={{ display: "flex", "align-items": "center", "justify-content": "center", gap: "14px", margin: "8px 0 4px" }}>
      <button class="round lg" aria-label="Minus 0.1" onClick={() => step(-0.1)}><Minus size={20} /></button>
      <input class="mono" type="number" inputmode="decimal" step="0.1" value={kg() ?? ""} onInput={(e) => setKg(e.currentTarget.value ? Number(e.currentTarget.value) : undefined)} aria-label="Weight in kg" style={{ width: "150px", background: "none", border: 0, "text-align": "center", "font-size": "52px", outline: "none" }} />
      <button class="round lg" aria-label="Plus 0.1" onClick={() => step(0.1)}><Plus size={20} /></button>
    </div>
    <div class="muted" style={{ "text-align": "center", "font-size": "13px" }}>kg</div>
    <Show when={tr().length > 1}>
      <div class="wg-chart"><Spark vals={tr().slice(-30).map((x) => x.trend)} h={56} /></div>
      <div class="wg-stats">
        <div><span class="lbl">Trend</span><b class="mono">{tr()[tr().length - 1].trend.toFixed(1)}</b></div>
        <div><span class="lbl">7 days</span><b class="mono" data-good={good(dl(7))}>{fmtD(dl(7))}</b></div>
        <div><span class="lbl">30 days</span><b class="mono" data-good={good(dl(30))}>{fmtD(dl(30))}</b></div>
      </div>
    </Show>
    <div class="lbl" style={{ margin: "18px 0 8px" }}>Progress photos</div>
    <Show when={camOn()}>
      <LiveCam class="wg-cam" front={true} ref={(h) => (cam = h)}>
        <div class="scan-ctl">
          <PhotoInput label="Choose from gallery" capture={false} class="frost scan-side" onPhoto={(f) => { add(f); setCamOn(false); }}><ImagePlus size={18} /></PhotoInput>
          <button class="scan-shutter" aria-label="Take progress photo" onClick={async () => { const b = await cam?.shot(); if (b) { add(new File([b], "progress.jpg", { type: "image/jpeg" })); setCamOn(false); } }}><span><Camera size={22} /></span></button>
          <button class="frost scan-side" aria-label="Close camera" onClick={() => setCamOn(false)}><X size={18} /></button>
        </div>
      </LiveCam>
    </Show>
    <div style={{ display: "flex", gap: "8px", "overflow-x": "auto" }}>
      <For each={photos()}>{(id) => <div style={{ position: "relative", width: "88px", height: "116px", flex: "none", "border-radius": "12px", overflow: "hidden", background: "#2a2b2f" }}><img src={photoUrl(id)} alt="Progress photo" style={{ width: "100%", height: "100%", "object-fit": "cover" }} />
        <button aria-label="Remove photo" onClick={() => setPhotos((l) => l.filter((x) => x !== id))} class="frost" style={{ position: "absolute", top: "4px", right: "4px", width: "24px", height: "24px", "border-radius": "999px", display: "grid", "place-items": "center" }}><X size={13} /></button></div>}</For>
      <Show when={!camOn()}><button aria-label="Add progress photo" onClick={() => setCamOn(true)} class="wg-add"><Show when={!uploading()} fallback={<Spinner />}><Plus size={22} /></Show></button></Show>
    </div>
  </Sheet>;
}
