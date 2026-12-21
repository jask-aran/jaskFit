import { PillButton } from "@/components/ui/pill";
import { Note } from "@/components/ui/state";
import { Row } from "@/components/ui/row";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Trash2, Camera, X, Minus, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { state, reconcileCook, deleteEvents, saveWeighIn } from "../store/store";
import { macrosOf } from "../domain/entry";
import { amountText, fmt, potEntry, potServes } from "../domain/amount";
import { Bar, Big, Btn, DropMenu, FoodRow, Foot, Macros, MoreButton, Section, type MenuItem } from "../ui/food";
import { allocation, cookPer100, cookRemaining, grams, ofGrams, goalOn, dateKey, parseKey, addDays, daysBetween, bandOf, type Disposition } from "../domain/calc";
import type { Target } from "../machines/app";
import { back, close, open, E, unit, logTime, today } from "../ctx";
import { Full, NumInput, Sheet, toast, Spinner, Seg } from "../ui/kit";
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
  return <div class="full fpot" role="dialog" aria-label={cook()?.name ?? "Pot"}><Show when={cook()}>
    <Bar onBack={back} right={<DropMenu label="Pot actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} />} />
    <div class="fscroll">
      <div class="fhead"><div class="lbl">In the fridge · {age() === 0 ? "today" : `${age()} day${age() === 1 ? "" : "s"}`}</div><h1>{cook()!.name}</h1></div>
      <Big n={fmt(left())} unit={`/ ${fmt(cook()!.cookedG)} g`} />
      <Macros m={ofGrams(per(), left())} lead={<span style={{ color: "var(--fg)" }}>{E(ofGrams(per(), left()).kcal)} {unit()}</span>} />
      <div class="fbars" aria-hidden="true"><For each={Array.from({ length: Math.min(n() ?? 4, 12) })}>{(_, i) => <i data-on={(i() + 0.5) / (n() ?? 4) > 1 - left() / cook()!.cookedG ? "" : undefined} />}</For></div>
      <div class="fpad"><Section>{history().length ? `Eaten · ${history().length}` : "Not eaten yet"}</Section></div>
      <div class="flist"><For each={history()}>{(h) => <FoodRow name={new Date(h.at).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} sub={bandOf(h.at).name}
        amount={amountText(h.item, lib())} kcal={E(macrosOf(h.item).kcal)} m={macrosOf(h.item)} />}</For></div>
      <Show when={left() > 0}><div class="fpad"><Section>The rest</Section></div>
        <div class="fpair"><button disabled={busy()} onClick={() => finish("ate")}>Ate it, not logged</button><button disabled={busy()} onClick={() => finish("threw")}>Threw it out</button></div></Show>
    </div>
    <Foot><Btn onClick={eat} disabled={busy() || !(left() > 0)}>{n() ? "Eat a portion" : "Eat some"}</Btn></Foot>
  </Show></div>;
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
    <div class="lbl" style={{ "margin-bottom": "var(--space-lg)" }}>{cook()!.name} · app thinks {thinks()} g</div>
    <Row label="Actually left" detail="put it on the scale" end={<label class="mono pot-g"><input inputmode="decimal" aria-label="Actually left" autofocus value={actual() ?? ""} placeholder={String(thinks())} onInput={(e) => setActual(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} />
    <Show when={actual() !== undefined && gone() > 0}>
      <div class="rc-q">{gone()} g is gone. Where did it go?</div>
      <div class="rc-pick">
        <button aria-pressed={choice().kind === "ate"} onClick={() => setChoice({ kind: "ate", day: day() })}>I ate it<small class="mono">a meal</small></button>
        <button aria-pressed={choice().kind === "threw"} onClick={() => setChoice({ kind: "threw" })}>Threw out<small class="mono">waste, no kcal</small></button>
        <button aria-pressed={choice().kind === "split"} onClick={() => setAte(ate())}>Some of each<small class="mono">split</small></button>
      </div>
      <Show when={choice().kind !== "threw"}>
        <div class="lbl" style={{ margin: "var(--space-xl) 0 var(--space-md)" }}>Eaten on</div>
        <Seg label="Day" value={day()} onChange={setDay} options={days().map((k) => ({ v: k, label: dayName(k) }))} />
      </Show>
      <Show when={choice().kind === "split"}><Row label="I ate" detail="the rest was thrown out" end={<label class="mono it-amt"><input inputmode="decimal" aria-label="Ate grams" value={ate() ?? ""} placeholder="0" style={{ width: "5ch" }} onInput={(e) => setAte(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} />g</label>} /></Show>
    </Show>
    <Show when={actual() !== undefined && actual()! > thinks()}><Note>More than the app thought. Edit the cook's pot weight instead.</Note></Show>
  </Show></Sheet>;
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
  return <Sheet label={`Weigh-in · ${parseKey(editor.date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}`} onClose={close} foot={<Commit onClick={save} disabled={!editor.canSave()} label={editor.date !== today() ? "Save to this day" : "Save to today"} sub={kg() ? `${kg()!.toFixed(1)} kg${photos().length ? ` · ${photos().length} photo${photos().length > 1 ? "s" : ""}` : ""}` : undefined} />}>
    <Seg class="jf-fill" label="When" value={p.context} onChange={p.setContext} options={CONTEXTS} />
    <Show when={p.context !== "wake"}><div class="muted" style={{ "font-size": "var(--text-caption)", margin: "var(--space-sm) 0 0" }}>Counted with less weight than a morning reading, corrected by your usual difference.</div></Show>
    <div class="wg-num"><input class="mono" type="number" inputmode="decimal" step="0.1" value={kg() ?? ""} placeholder={hint()?.toFixed(1) ?? "0.0"} onInput={(e) => setKg(e.currentTarget.value ? Number(e.currentTarget.value) : undefined)} aria-label="Weight in kg" /><span>kg</span></div>
    <div class="wg-line">
      <Show when={goal()?.targetKg}><button onClick={() => open({ name: "goals" })}>Goal {goal()!.targetKg} kg{goal()!.targetDate ? ` by ${parseKey(goal()!.targetDate!).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}</button></Show>
      <Show when={tr().length > 1}><span> · trend {tr()[tr().length - 1].trend.toFixed(1)} kg · </span><span class="mono" data-good={good(dl(7))}>{fmtD(dl(7))}/wk</span></Show>
    </div>
    <div class="wg-step"><button aria-label="Minus 0.1" onClick={() => step(-0.1)}><Minus size={20} /></button><button aria-label="Plus 0.1" onClick={() => step(0.1)}><Plus size={20} /></button></div>
    <div class="lbl" style={{ margin: "var(--space-3xl) 0 var(--space-md)" }}>Progress photo · attached to this day</div>
    <Show when={camOn()}>
      <LiveCam class="wg-cam" front={true} ref={(h) => (cam = h)}>
        <div class="scan-ctl">
          <PhotoInput label="Choose from gallery" capture={false} onPhoto={(f) => { add(f); setCamOn(false); }}><ImagePlus /></PhotoInput>
          <button class="scan-shutter" aria-label="Take progress photo" onClick={async () => { const b = await cam?.shot(); if (b && active() && camOn()) { add(b); setCamOn(false); } }}><span><Camera size={22} /></span></button>
          <PillButton label="Close camera" icon={<X />} button={{ onClick: () => setCamOn(false) }} />
        </div>
      </LiveCam>
    </Show>
    <div style={{ display: "flex", gap: "var(--space-md)", "overflow-x": "auto" }}>
      <For each={photos()}>{(id) => { const url = createPhotoUrl(() => id); return <div style={{ position: "relative", width: "var(--size-4xl)", height: "var(--measure-2xs)", flex: "none", "border-radius": "var(--radius-field)", overflow: "hidden", background: "var(--raise)" }}><img src={url()} alt="Progress photo" style={{ width: "100%", height: "100%", "object-fit": "cover" }} />
        <Button variant="secondary" size="icon-xs" aria-label="Remove photo" onClick={() => editor.remove(id)} style={{ position: "absolute", top: "var(--space-xs)", right: "var(--space-xs)" }}><X /></Button></div>; }}</For>
      <Show when={!camOn()}><button aria-label="Add progress photo" onClick={() => setCamOn(true)} class="wg-add"><Show when={!uploading()} fallback={<Spinner />}><Plus size={22} /></Show></button></Show>
    </div>
  </Sheet>;
}
