import { reconcileModel, weighModel, weighForModel } from "../app/models/small";
import { numberField } from "../ui/NumberKeys";
import { PillButton } from "@/components/ui/pill";
import { Note } from "@/components/ui/state";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Camera, ChevronRight, X, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { dateScale, line, linear } from "../ui/charts";
import { fmt } from "../domain/amount";
import { Figure } from "../ui/kitchen";
import { parseKey } from "../domain/calc";
import { close, open, today } from "../app/nav";
import { Full, Spinner, Seg } from "../ui/kit";
import { PhotoInput } from "./PhotoButton";
import { createPhotoUrl } from "../app/device";
import type { WeighContext } from "../domain/types";

// After not tracking exactly: weigh what's actually left, then say where the difference went.
export function Reconcile(p: { cookId: string }) {
  const { cook, thinks, actual, setActual, choice, setChoice, day, setDay, ate, setAte, days, dayName, gone, valid, apply, label, sub } = reconcileModel(p);
  return <Full title="Weigh what's left" sub={cook()?.name} onBack={close} pane class="wo kt" foot={<Commit onClick={apply} disabled={!valid()} label={label()} sub={sub()} />}><Show when={cook()}>
    <section class="pn-sec"><label class="fline"><span>Actually left</span><input class="quiet" {...numberField()} aria-label="Actually left" autofocus value={actual() ?? ""} placeholder={String(thinks())} onInput={(e) => setActual(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><span class="muted">g</span></label>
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
      <Show when={choice().kind === "split"}><label class="fline" style={{ "margin-top": "var(--space-md)" }}><span>I ate</span><input class="quiet" {...numberField()} aria-label="Ate grams" value={ate() ?? ""} placeholder="0" onInput={(e) => setAte(e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value))} /><span class="muted">g</span></label></Show>
    </section></Show>
    <Show when={actual() !== undefined && actual()! > thinks()}><section class="pn-sec"><Note>More than the log has. Edit the cook's weight instead.</Note></section></Show>
  </Show></Full>;
}

// When you stepped on: after waking and the bathroom is the reading the expenditure model trusts most; day and bed
// readings are welcome and used with your own learned offset. Guessed from the time and your usual wake time.
const CONTEXTS: { v: WeighContext; label: string }[] = [{ v: "wake", label: "Morning" }, { v: "day", label: "Day" }, { v: "bed", label: "Bed" }];
export function Weigh() {
  const { at, context, setContext } = weighModel();
  return <Show when={context()} keyed>{(c) => <WeighFor at={at} context={c} setContext={setContext} />}</Show>;
}
function WeighFor(p: { at: number; context: WeighContext; setContext: (c: WeighContext) => void }) {
  const { active, editor, kg, setKg, photos, add, uploading, goal, save, tr, hint, dl, step, good, fmtDay, from, W, H } = weighForModel(p);
  const [camOn, setCamOn] = createSignal(false);
  let cam: { shot: () => Promise<Blob | null> } | undefined;
  const fmtD = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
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
        <div class="wg-num"><input {...numberField()} value={kg() ?? ""} placeholder={hint()?.toFixed(1) ?? "0.0"} onInput={(e) => setKg(e.currentTarget.value ? Number(e.currentTarget.value) : undefined)} aria-label="Weight in kg" /><span class="mono">kg</span></div>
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
export { guessContext } from "../app/models/small";
