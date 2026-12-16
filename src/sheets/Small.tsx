import { Row } from "@/components/ui/row";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Trash2, Camera, X, Minus, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { state, reconcileCook, deleteEvents, saveWeighIn } from "../store/store";
import { fromCook } from "../domain/entry";
import { allocation, cookPer100, cookRemaining, grams, ofGrams, goalOn, dateKey, parseKey, addDays, daysBetween, type Disposition } from "../domain/calc";
import { addItem } from "./mealDraft";
import type { Target } from "../machines/app";
import { back, close, open, E, unit, logTime, currentSheet, today } from "../ctx";
import { Full, NumInput, Sheet, toast, Spinner } from "../ui/kit";
import { PhotoInput } from "./PhotoButton";
import { savePhoto, createPhotoUrl } from "../services/photos";
import { diary, weightTrend } from "../store/derived";
import { createSheetSubmission } from "./submit";
import { createWeighIn } from "../machines/weigh";
import type { Cook } from "../domain/types";

export function EatCook(p: { cookId: string; target?: Target }) {
  const { busy, submit } = createSheetSubmission();
  const cook = () => state.events.find((e): e is Cook => e.kind === "cook" && e.id === p.cookId);
  const left = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const [g, setG] = createSignal<number | undefined>();
  const per = () => cook() ? cookPer100(cook()!) : { kcal: 0, p: 0, c: 0, f: 0 };
  const valid = () => !busy() && Number.isFinite(g()) && (g() ?? 0) > 0 && (g() ?? 0) <= left();
  const log = () => {
    const c = cook(), amount = g();
    if (!c || !amount || !valid()) return;
    if (p.target === "meal") return submit(async () => fromCook(c, amount), item => { addItem(item); back(); });
    const expected = left(), now = Date.now();
    return submit(() => reconcileCook(c, expected, grams(expected - amount), { kind: "ate", day: dateKey(now) }, now), made => {
      close();
      toast(`Logged ${amount} g ${c.name}`, () => deleteEvents(made));
    });
  };
  return <Sheet label="Eat from fridge" onClose={close} foot={<Commit onClick={log} disabled={!valid()} label={p.target === "meal" ? "Add to meal" : "Log it"} sub={g() ? `${g()} g · ${E(ofGrams(per(), g()!).kcal)} · ${Math.max(0, grams(left() - g()!))} g stays` : undefined} />}><Show when={cook()}>
    <div class="lbl" style={{ "margin-bottom": "12px" }}>{cook()!.name} · {left()} g left</div>
    <div class="chips"><For each={[0.25, 0.5, 1].map((k) => ({ l: k === 1 ? "All" : k === .5 ? "Half" : "Quarter", g: grams(left() * k) }))}>{(o) => <button class="chip" aria-pressed={g() === o.g} onClick={() => setG(o.g)}>{o.l} · {o.g} g</button>}</For></div>
    <div style={{ display: "flex", gap: "12px", "align-items": "center", "margin-top": "14px" }}>
      <div style={{ width: "140px" }}><NumInput label="Grams" value={g()} unit="g" onInput={setG} autofocus /></div>
      <div style={{ flex: 1, "text-align": "right" }}><span class="mono" style={{ "font-size": "28px" }}>{E(ofGrams(per(), g() ?? 0).kcal)}</span><span class="muted"> {unit()}</span></div>
    </div>
  </Show></Sheet>;
}

// After not tracking exactly: weigh what's actually left, then say where the difference went.
export function Reconcile(p: { cookId: string }) {
  const { busy, submit } = createSheetSubmission();
  const cook = () => state.events.find((e): e is Cook => e.kind === "cook" && e.id === p.cookId);
  const thinks = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const [actual, setActual] = createSignal<number | undefined>();
  const [choice, setChoice] = createSignal<Disposition>({ kind: "ate", day: today() });
  const day = () => { const c = choice(); return c.kind === "threw" ? today() : c.day; };
  const setDay = (day: string) => setChoice(c => c.kind === "threw" ? c : { ...c, day });
  const ate = () => { const c = choice(); return c.kind === "split" ? c.eaten : undefined; };
  const setAte = (eaten?: number) => setChoice({ kind: "split", day: day(), eaten });
  const days = () => {
    const c = cook();
    if (!c) return [];
    const n = Math.min(6, Math.max(0, daysBetween(dateKey(c.at), today())));
    return Array.from({ length: n + 1 }, (_, i) => addDays(today(), -i));
  };
  const dayName = (k: string) => k === today() ? "Today" : k === addDays(today(), -1) ? "Yesterday" : parseKey(k).toLocaleDateString("en-AU", { weekday: "short" });
  const amounts = createMemo(() => allocation(thinks(), actual(), choice()));
  const gone = () => amounts().gone;
  const per = () => cook() ? cookPer100(cook()!) : { kcal: 0, p: 0, c: 0, f: 0 };
  const valid = () => !busy() && !!cook() && amounts().phase === "ready";
  const apply = () => {
    const c = cook(), remaining = actual();
    if (!c || remaining === undefined || !valid()) return;
    const expected = thinks(), decision = choice();
    return submit(() => reconcileCook(c, expected, remaining, decision), made => {
      close();
      toast(`Fridge updated · ${remaining} g left`, () => deleteEvents(made));
    });
  };
  const label = () => {
    const { phase, eaten, discarded } = amounts();
    switch (phase) {
      case "weigh": return "Weigh what's left";
      case "excess": return "More than expected";
      case "unchanged": return "Nothing missing";
      case "split": return "Some of each";
      case "ready": return eaten ? `Log ${E(ofGrams(per(), eaten).kcal)} to ${dayName(day())}` : `Throw out ${discarded} g`;
    }
  };
  const sub = () => {
    const { eaten, discarded } = amounts();
    return actual() === undefined ? undefined : `${actual()} g stays${eaten && discarded ? ` · ${discarded} g thrown out` : ""}`;
  };
  return <Sheet label="Weigh what's left" onClose={close} foot={<Commit onClick={apply} disabled={!valid()} label={label()} sub={sub()} />}><Show when={cook()}>
    <div class="lbl" style={{ "margin-bottom": "12px" }}>{cook()!.name} · app thinks {thinks()} g</div>
    <Row label="Actually left" detail="put it on the scale" end={<label class="mono pot-g"><input inputmode="decimal" aria-label="Actually left" autofocus value={actual() ?? ""} placeholder={String(thinks())} onInput={(e) => setActual(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} />
    <Show when={actual() !== undefined && gone() > 0}>
      <div class="rc-q">{gone()} g is gone. Where did it go?</div>
      <div class="rc-pick">
        <button aria-pressed={choice().kind === "ate"} onClick={() => setChoice({ kind: "ate", day: day() })}>I ate it<small class="mono">a meal</small></button>
        <button aria-pressed={choice().kind === "threw"} onClick={() => setChoice({ kind: "threw" })}>Threw out<small class="mono">waste, no kcal</small></button>
        <button aria-pressed={choice().kind === "split"} onClick={() => setAte(ate())}>Some of each<small class="mono">split</small></button>
      </div>
      <Show when={choice().kind !== "threw"}>
        <div class="lbl" style={{ margin: "16px 0 8px" }}>Eaten on</div>
        <div class="chips"><For each={days()}>{(k) => <button class="chip" aria-pressed={day() === k} onClick={() => setDay(k)}>{dayName(k)}</button>}</For></div>
      </Show>
      <Show when={choice().kind === "split"}><Row label="I ate" detail="the rest was thrown out" end={<label class="mono it-amt"><input inputmode="decimal" aria-label="Ate grams" value={ate() ?? ""} placeholder="0" style={{ width: "5ch" }} onInput={(e) => setAte(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} /></Show>
    </Show>
    <Show when={actual() !== undefined && actual()! > thinks()}><div class="notice"><span class="dot warn" />More than the app thought. Edit the cook's pot weight instead.</div></Show>
  </Show></Sheet>;
}

export function Weigh() {
  const active = currentSheet();
  const at = logTime();
  const editor = createWeighIn({ at, existing: diary().day(dateKey(at)).weigh, today, savePhoto, save: saveWeighIn });
  const { kg, measure: setKg, photos, attach: add } = editor;
  const uploading = () => editor.phase() === "saving";
  const [camOn, setCamOn] = createSignal(false);
  let cam: { shot: () => Promise<Blob | null> } | undefined;
  const goal = () => goalOn(state.events, editor.date);
  const save = async () => {
    if (!active()) return;
    const w = await editor.save();
    if (w && active()) { close(); toast(`${w.kg.toFixed(1)} kg saved`); }
  };
  const tr = createMemo(() => weightTrend().filter(w => w.date <= editor.date && w.date <= today()));
  const hint = () => tr().at(-1)?.kg;
  const dl = (days: number) => {
    const last = tr().at(-1);
    if (!last) return 0;
    const since = addDays(last.date, -days);
    const first = tr().find(x => x.date >= since);
    return last.trend - (first?.trend ?? last.trend);
  };
  const fmtD = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
  const step = (d: number) => setKg(Math.round(((kg() ?? hint() ?? 70) + d) * 10) / 10);
  // A change is good when it heads toward the goal weight (down when losing, up when gaining); otherwise plain.
  const good = (d: number) => { const t = goal()?.targetKg, now = tr()[tr().length - 1]?.trend; return t === undefined || now === undefined || Math.abs(d) < 0.05 ? undefined : (t < now ? d < 0 : d > 0) ? "" : undefined; };
  return <Sheet label={`Weigh-in · ${parseKey(editor.date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}`} onClose={close} foot={<Commit onClick={save} disabled={!editor.canSave()} label={editor.date !== today() ? "Save to this day" : "Save to today"} sub={kg() ? `${kg()!.toFixed(1)} kg${photos().length ? ` · ${photos().length} photo${photos().length > 1 ? "s" : ""}` : ""}` : undefined} />}>
    <div class="wg-num"><input class="mono" type="number" inputmode="decimal" step="0.1" value={kg() ?? ""} placeholder={hint()?.toFixed(1) ?? "0.0"} onInput={(e) => setKg(e.currentTarget.value ? Number(e.currentTarget.value) : undefined)} aria-label="Weight in kg" /><span>kg</span></div>
    <div class="wg-line">
      <Show when={goal()?.targetKg}><button onClick={() => open({ name: "goals" })}>Goal {goal()!.targetKg} kg{goal()!.targetDate ? ` by ${parseKey(goal()!.targetDate!).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}</button></Show>
      <Show when={tr().length > 1}><span> · trend {tr()[tr().length - 1].trend.toFixed(1)} kg · </span><span class="mono" data-good={good(dl(7))}>{fmtD(dl(7))}/wk</span></Show>
    </div>
    <div class="wg-step"><button aria-label="Minus 0.1" onClick={() => step(-0.1)}><Minus size={20} /></button><button aria-label="Plus 0.1" onClick={() => step(0.1)}><Plus size={20} /></button></div>
    <div class="lbl" style={{ margin: "26px 0 8px" }}>Progress photo · attached to this day</div>
    <Show when={camOn()}>
      <LiveCam class="wg-cam" front={true} ref={(h) => (cam = h)}>
        <div class="scan-ctl">
          <PhotoInput label="Choose from gallery" capture={false} class="frost scan-side" onPhoto={(f) => { add(f); setCamOn(false); }}><ImagePlus size={18} /></PhotoInput>
          <button class="scan-shutter" aria-label="Take progress photo" onClick={async () => { const b = await cam?.shot(); if (b && active() && camOn()) { add(b); setCamOn(false); } }}><span><Camera size={22} /></span></button>
          <button class="frost scan-side" aria-label="Close camera" onClick={() => setCamOn(false)}><X size={18} /></button>
        </div>
      </LiveCam>
    </Show>
    <div style={{ display: "flex", gap: "8px", "overflow-x": "auto" }}>
      <For each={photos()}>{(id) => { const url = createPhotoUrl(() => id); return <div style={{ position: "relative", width: "88px", height: "116px", flex: "none", "border-radius": "12px", overflow: "hidden", background: "#2a2b2f" }}><img src={url()} alt="Progress photo" style={{ width: "100%", height: "100%", "object-fit": "cover" }} />
        <button aria-label="Remove photo" onClick={() => editor.remove(id)} class="frost" style={{ position: "absolute", top: "4px", right: "4px", width: "24px", height: "24px", "border-radius": "999px", display: "grid", "place-items": "center" }}><X size={13} /></button></div>; }}</For>
      <Show when={!camOn()}><button aria-label="Add progress photo" onClick={() => setCamOn(true)} class="wg-add"><Show when={!uploading()} fallback={<Spinner />}><Plus size={22} /></Show></button></Show>
    </div>
  </Sheet>;
}
