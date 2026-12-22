import { PillButton } from "@/components/ui/pill";
import { Note } from "@/components/ui/state";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Camera, ChevronRight, X, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { dateScale, line, linear } from "../ui/charts";
import { state, reconcileCook, deleteEvents, saveWeighIn } from "../store/store";
import { macrosOf } from "../domain/entry";
import { amountText, fmt, potEntry, potServes } from "../domain/amount";
import { Btn, DropMenu, MoreButton, type MenuItem } from "../ui/food";
import { Macros, Figure, PaneRow, Parts } from "../ui/kitchen";
import { allocation, cookPer100, cookRemaining, grams, ofGrams, goalOn, dateKey, parseKey, addDays, daysBetween, bandOf, type Disposition } from "../domain/calc";
import type { Target } from "../machines/app";
import { back, close, open, E, unit, logTime, today } from "../ctx";
import { Full, NumInput, toast, Spinner, Seg } from "../ui/kit";
import { PhotoInput } from "./PhotoButton";
import { savePhoto, createPhotoUrl } from "../services/photos";
import { diary, weightTrend } from "../store/derived";
import { useEditors } from "./editors";
import { createSheetSubmission } from "./submit";
import { createWeighIn } from "../machines/weigh";
import type { Cook, WeighContext, WeighIn } from "../domain/types";

// A pot in the fridge (canvas 6): what's left of it, what you've eaten from it, and what to do with the rest.
// Eat a portion opens How much on the pot; the rest can be logged as eaten or thrown out in one tap.
export function EatCook(p: { cookId: string; target?: Target }) {
  const { busy, submit } = createSheetSubmission();
  const cook = () => state.events.find((e): e is Cook => e.kind === "cook" && e.id === p.cookId);
  const left = () => cook() ? cookRemaining(cook()!, state.events) : 0;
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  const per = () => cook() ? cookPer100(cook()!) : { kcal: 0, p: 0, c: 0, f: 0 };
  const n = () => cook() ? potServes(cook()!, state.recipes) : undefined;
  const history = createMemo(() => state.events.flatMap(e => e.kind === "meal" ? e.items.filter(i => i.src.kind === "cook" && i.src.id === p.cookId).map(i => ({ at: e.at, item: i })) : []).sort((a, b) => a.at - b.at));
  const age = () => cook() ? daysBetween(dateKey(cook()!.at), today()) : 0;
  const finish = (kind: "ate" | "threw") => {
    const c = cook(), l = left();
    if (!c || !(l > 0)) return;
    const now = Date.now(), choice: Disposition = kind === "ate" ? { kind, day: dateKey(now) } : { kind };
    return submit(() => reconcileCook(c, l, 0, choice, now), made => {
      close();
      toast(kind === "threw" ? `Threw out ${fmt(l)} g ${c.name}` : `Logged the rest of ${c.name} · ${E(ofGrams(per(), l).kcal)} ${unit()}`, () => deleteEvents(made));
    });
  };
  const eat = () => { const c = cook(); if (c && left() > 0) open({ name: "amount", entry: potEntry(c, lib()), target: p.target === "meal" ? "meal" : "log" }); };
  const menu = (): MenuItem[] => [{ label: "Weigh what's left", run: () => open({ name: "reconcile", cookId: p.cookId }) }, { label: "Edit the cook", run: () => open({ name: "cook", cookId: p.cookId }) }];
  const parts = () => n() ?? 4;
  return <Full title={cook()?.name ?? "Pot"} sub={`In the fridge · ${age() === 0 ? "today" : `${age()} day${age() === 1 ? "" : "s"}`}`} onBack={back} pane class="wo kt"
    action={<DropMenu label="Pot actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />}
    foot={<div class="wo-foot"><Btn onClick={eat} disabled={busy() || !(left() > 0)}>{n() ? "Eat a portion" : "Eat some"}</Btn></div>}><Show when={cook()}>
    <section class="pn-sec"><Figure n={fmt(left())} of={`/ ${fmt(cook()!.cookedG)} g`}><span class="kt-side mono"><b>{E(ofGrams(per(), left()).kcal)}</b>{unit()}</span></Figure>
      <Macros m={ofGrams(per(), left())} /><Parts n={parts()} on={(i) => (i + 0.5) / parts() < left() / cook()!.cookedG} />
      </section>
    <Show when={history().length}><section class="pn-sec"><span class="lbl">Eaten · {history().length}</span>
      <For each={history()}>{(h) => <PaneRow name={new Date(h.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={`${bandOf(h.at).name} · ${amountText(h.item, lib())}`}
        kcal={macrosOf(h.item).kcal} m={macrosOf(h.item)} />}</For></section></Show>
    <Show when={left() > 0}><section class="pn-sec"><span class="lbl">The rest</span>
      <div class="kt-two"><button disabled={busy()} onClick={() => finish("ate")}>Ate it, not logged</button><button disabled={busy()} onClick={() => finish("threw")}>Threw it out</button></div></section></Show>
  </Show></Full>;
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
  return <Full title="Weigh what's left" sub={cook()?.name} onBack={close} pane class="wo kt" foot={<Commit onClick={apply} disabled={!valid()} label={label()} sub={sub()} />}><Show when={cook()}>
    <section class="pn-sec"><label class="fline"><span>Actually left</span><input class="quiet" inputmode="decimal" aria-label="Actually left" autofocus value={actual() ?? ""} placeholder={String(thinks())} onInput={(e) => setActual(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><span class="muted">g</span></label>
      <div class="fline"><span>By the log</span><span class="quiet">{fmt(thinks())} g</span></div></section>
    <Show when={actual() !== undefined && gone() > 0}><section class="pn-sec">
      <span class="lbl">{fmt(gone())} g gone</span>
      <div class="rc-pick">
        <button aria-pressed={choice().kind === "ate"} onClick={() => setChoice({ kind: "ate", day: day() })}>I ate it</button>
        <button aria-pressed={choice().kind === "threw"} onClick={() => setChoice({ kind: "threw" })}>Threw out</button>
        <button aria-pressed={choice().kind === "split"} onClick={() => setAte(ate())}>Some of each</button>
      </div>
      <Show when={choice().kind !== "threw"}>
        <div class="lbl" style={{ margin: "var(--space-xl) 0 var(--space-md)" }}>Eaten on</div>
        <Seg label="Day" value={day()} onChange={setDay} options={days().map((k) => ({ v: k, label: dayName(k) }))} />
      </Show>
      <Show when={choice().kind === "split"}><label class="fline" style={{ "margin-top": "var(--space-md)" }}><span>I ate</span><input class="quiet" inputmode="decimal" aria-label="Ate grams" value={ate() ?? ""} placeholder="0" onInput={(e) => setAte(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><span class="muted">g</span></label></Show>
    </section></Show>
    <Show when={actual() !== undefined && actual()! > thinks()}><section class="pn-sec"><Note>More than the log has. Edit the cook's weight instead.</Note></section></Show>
  </Show></Full>;
}

// When you stepped on: after waking and the bathroom is the reading the expenditure model trusts most; day and bed
// readings are welcome and used with your own learned offset. Guessed from the time and your usual wake time.
const CONTEXTS: { v: WeighContext; label: string }[] = [{ v: "wake", label: "Morning" }, { v: "day", label: "Day" }, { v: "bed", label: "Bed" }];
export function guessContext(at: number, wakeTime = "07:00"): WeighContext {
  const d = new Date(at), h = d.getHours() + d.getMinutes() / 60, [wh, wm] = wakeTime.split(":").map(Number);
  return h < wh + wm / 60 + 3 ? "wake" : h >= 20 ? "bed" : "day";
}
export function Weigh() {
  const at = logTime();
  const [context, setContext] = createSignal<WeighContext>(guessContext(at, state.settings.wakeTime));
  return <Show when={context()} keyed>{(c) => <WeighFor at={at} context={c} setContext={setContext} />}</Show>;
}
function WeighFor(p: { at: number; context: WeighContext; setContext: (c: WeighContext) => void }) {
  const { active } = useEditors();
  const at = p.at;
  const existing = state.events.filter((e): e is WeighIn => e.kind === "weigh" && dateKey(e.at) === dateKey(at) && (e.context ?? "wake") === p.context).sort((a, b) => b.at - a.at)[0];
  const editor = createWeighIn({ at: existing?.at ?? at, existing, context: p.context, today, savePhoto, save: saveWeighIn });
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
  const fmtDay = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // The last 30 days, with the number being entered at the end, so an odd reading shows before it's saved.
  const from = addDays(editor.date, -30), W = 340, H = 96;
  const chart = createMemo(() => {
    const pts = tr().filter(w => w.date >= from); if (pts.length < 2) return;
    const typed = kg(), near = typed !== undefined && Math.abs(typed - pts.at(-1)!.trend) < 5 ? typed : undefined;
    const all = [...pts.flatMap(w => [w.kg, w.trend]), ...(near === undefined ? [] : [near])], lo = Math.floor(Math.min(...all) * 2) / 2, hi = Math.ceil(Math.max(...all) * 2) / 2;
    const x = dateScale(from, editor.date, 0, W - 36), y = linear(lo, hi === lo ? lo + 0.5 : hi, H - 20, 8);
    return { lo, hi, y, dots: pts.filter(w => near === undefined || w.date < editor.date).map(w => ({ x: x(w.date), y: y(w.kg) })), line: line(pts.map(w => [x(w.date), y(w.trend)] as [number, number])), now: near === undefined ? undefined : { x: x(editor.date), y: y(near) } };
  });
  return <Full title="Weigh-in" sub={parseKey(editor.date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} onBack={close} pane class="wo kt wg"
    foot={<Commit onClick={save} disabled={!editor.canSave()} label={editor.date !== today() ? "Save to this day" : "Save"} sub={kg() ? `${kg()!.toFixed(1)} kg${photos().length ? ` · ${photos().length} photo${photos().length > 1 ? "s" : ""}` : ""}` : undefined} />}>
    <section class="pn-sec"><Seg class="kt-fill" label="When" value={p.context} onChange={p.setContext} options={CONTEXTS} />
      <div class="amt-row"><button class="amt-pm" aria-label="Minus 0.1" onClick={() => step(-0.1)}>−</button>
        <div class="wg-num"><input type="number" inputmode="decimal" step="0.1" value={kg() ?? ""} placeholder={hint()?.toFixed(1) ?? "0.0"} onInput={(e) => setKg(e.currentTarget.value ? Number(e.currentTarget.value) : undefined)} aria-label="Weight in kg" /><span class="mono">kg</span></div>
        <button class="amt-pm" aria-label="Plus 0.1" onClick={() => step(0.1)}>+</button></div></section>
    <Show when={tr().length}><section class="pn-sec"><span class="lbl">Trend</span>
      <Figure n={tr().at(-1)!.trend.toFixed(1)} of="kg"><Show when={tr().length > 1}><span class="kt-side mono"><b data-good={good(dl(7))}>{fmtD(dl(7))} kg</b>7 days</span></Show></Figure>
      <Show when={chart()}>{(c) => <svg class="tr-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weight over the last 30 days">
        <For each={[c().hi, c().lo]}>{(v) => <><line class="g" x1={0} x2={W - 30} y1={c().y(v)} y2={c().y(v)} /><text class="ax" x={W} y={c().y(v) + 3} text-anchor="end">{v}</text></>}</For>
        <For each={c().dots}>{(d) => <circle class="w-dot" cx={d.x} cy={d.y} r={2} />}</For><path class="w-line" d={c().line} />
        <Show when={c().now}>{(n) => <circle class="w-ring" cx={n().x} cy={n().y} r={4} />}</Show>
        <text class="ax" x={0} y={H - 2}>{fmtDay(from)}</text><text class="ax" x={W - 36} y={H - 2} text-anchor="end">{editor.date === today() ? "Today" : fmtDay(editor.date)}</text>
      </svg>}</Show></section></Show>
    <Show when={goal()?.targetKg}><section class="pn-sec"><button class="pn-row" onClick={() => open({ name: "goals" })}><span>Goal</span><span class="pn-lead">{goal()!.targetKg} kg{goal()!.targetDate ? ` by ${fmtDay(goal()!.targetDate!)}` : ""}<ChevronRight /></span></button></section></Show>
    <section class="pn-sec"><span class="lbl">Progress photo</span>
      <Show when={camOn()}>
        <div ref={(el) => requestAnimationFrame(() => el.scrollIntoView({ block: "end" }))}><LiveCam class="wg-cam" front={true} ref={(h) => (cam = h)}>
          <div class="scan-ctl">
            <PhotoInput label="Choose from gallery" capture={false} onPhoto={(f) => { add(f); setCamOn(false); }}><ImagePlus /></PhotoInput>
            <button class="scan-shutter" aria-label="Take progress photo" onClick={async () => { const b = await cam?.shot(); if (b && active() && camOn()) { add(b); setCamOn(false); } }}><span><Camera size={22} /></span></button>
            <PillButton label="Close camera" icon={<X />} button={{ onClick: () => setCamOn(false) }} />
          </div>
        </LiveCam></div>
      </Show>
      <Show when={!camOn() || photos().length}><div class="wg-photos">
        <For each={photos()}>{(id) => { const url = createPhotoUrl(() => id); return <div class="wg-photo"><img src={url()} alt="Progress photo" />
          <Button variant="secondary" size="icon-xs" aria-label="Remove photo" onClick={() => editor.remove(id)}><X /></Button></div>; }}</For>
        <Show when={!camOn()}><button aria-label="Add progress photo" onClick={() => setCamOn(true)} class="wg-add"><Show when={!uploading()} fallback={<Spinner />}><Plus size={22} /></Show></button></Show>
      </div></Show></section>
  </Full>;
}
