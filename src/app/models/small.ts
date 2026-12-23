import { createSheetSubmission } from "../submit";
import { state, weightTrend } from "../log";
import { type Cook, type WeighContext, type WeighIn } from "../../domain/types";
import { addDays, allocation, cookPer100, cookRemaining, dateKey, daysBetween, goalOn, ofGrams, parseKey, type Disposition } from "../../domain/calc";
import { createMemo, createSignal } from "solid-js";
import { E, close, logTime, today } from "../nav";
import { deleteEvents, reconcileCook, saveWeighIn } from "../../store/store";
import { toast } from "../../port";
import { useEditors } from "../editors";
import { createWeighIn } from "../../machines/weigh";
import { savePhoto } from "../../services/photos";

export function guessContext(at: number, wakeTime = "07:00"): WeighContext {
  const d = new Date(at), h = d.getHours() + d.getMinutes() / 60, [wh, wm] = wakeTime.split(":").map(Number);
  return h < wh + wm / 60 + 3 ? "wake" : h >= 20 ? "bed" : "day";
}

export function reconcileModel(p: { cookId: string }) {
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
  return { cook, thinks, actual, setActual, choice, setChoice, day, setDay, ate, setAte, days, dayName, gone, valid, apply, label, sub };
}

export function weighModel() {
  const at = logTime();
  const [context, setContext] = createSignal<WeighContext>(guessContext(at, state.settings.wakeTime));
  return { at, context, setContext };
}

export function weighForModel(p: { at: number; context: WeighContext; setContext: (c: WeighContext) => void }) {
  const { active } = useEditors();
  const at = p.at;
  const existing = state.events.filter((e): e is WeighIn => e.kind === "weigh" && dateKey(e.at) === dateKey(at) && (e.context ?? "wake") === p.context).sort((a, b) => b.at - a.at)[0];
  const editor = createWeighIn({ at: existing?.at ?? at, existing, context: p.context, today, savePhoto, save: saveWeighIn });
  const { kg, measure: setKg, photos, attach: add } = editor;
  const uploading = () => editor.phase() === "saving";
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
  const step = (d: number) => setKg(Math.round(((kg() ?? hint() ?? 70) + d) * 10) / 10);
  // A change is good when it heads toward the goal weight (down when losing, up when gaining); otherwise plain.
  const good = (d: number) => { const t = goal()?.targetKg, now = tr()[tr().length - 1]?.trend; return t === undefined || now === undefined || Math.abs(d) < 0.05 ? undefined : (t < now ? d < 0 : d > 0) ? "" : undefined; };
  const fmtDay = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // The last 30 days, with the number being entered at the end, so an odd reading shows before it's saved.
  const from = addDays(editor.date, -30), W = 340, H = 96;
  return { active, editor, kg, setKg, photos, add, uploading, goal, save, tr, hint, dl, step, good, fmtDay, from, W, H };
}
