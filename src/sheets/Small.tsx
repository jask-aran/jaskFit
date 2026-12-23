import * as kitchen from "../core/kitchen";
import { screen } from "../ui/screen";
import * as food from "../core/food";
import { useEditors } from "../app/editors";
import { haptic } from "../port";
import { Btn } from "../ui/food";
import { PlanChart, type Lane } from "../ui/PlanChart";
import { numberField } from "../ui/NumberKeys";
import { PillButton } from "@/components/ui/pill";
import { Note } from "@/components/ui/state";
import { Commit } from "./Builder";
import { Button } from "@/components/ui/controls";
import { For, Show, createMemo, createSignal } from "solid-js";
import { Camera, ChevronRight, X, Plus, ImagePlus } from "lucide-solid";
import { LiveCam } from "../ui/LiveCam";
import { signed } from "../ui/charts";
import { fmt } from "../domain/amount";
import { parseKey } from "../domain/calc";
import { close, open } from "../app/nav";
import { Full, Spinner, Seg } from "../ui/kit";
import "../ui/kitchen.css";
import "../ui/trends.css";
import { PhotoInput } from "./PhotoButton";
import { createPhotoUrl } from "../app/device";

// After not tracking exactly: weigh what's actually left, then say where the difference went.
export function Reconcile(p: { cookId: string }) {
  const s = screen(kitchen.reconcile({ name: "reconcile", ...p })), d = () => s.data, grams = (v: string) => v === "" ? null : Number(v);
  return <Full title="Weigh what's left" sub={d().name ?? undefined} onBack={close} pane class="wo kt" foot={<Commit onClick={() => s.act("apply")} disabled={!d().valid} label={d().will} sub={d().note ?? undefined} />}><Show when={d().name !== null}>
    <section class="pn-sec"><label class="fline"><span>Actually left</span><input class="quiet" {...numberField()} aria-label="Actually left" autofocus value={d().leftG ?? ""} placeholder={String(d().expectedG)} onInput={(e) => s.act("left", { g: grams(e.currentTarget.value) })} /><span class="muted">g</span></label>
      <div class="fline"><span>By the log</span><span class="quiet">{fmt(d().expectedG)} g</span></div></section>
    <Show when={d().leftG !== null && d().goneG > 0}><section class="pn-sec">
      <span class="lbl">{fmt(d().goneG)} g gone</span>
      <div class="rc-pick"><For each={[["ate", "I ate it"], ["threw", "Threw out"], ["split", "Some of each"]] as const}>{([how, label]) =>
        <button aria-pressed={d().went === how} onClick={() => s.act("went", { how })}>{label}</button>}</For></div>
      <Show when={d().went !== "threw"}>
        <div class="lbl" style={{ margin: "var(--space-xl) 0 var(--space-md)" }}>Eaten on</div>
        <Seg label="Day" value={d().day} onChange={(date) => s.act("day", { date })} options={d().days.map((x) => ({ v: x.date, label: x.name }))} />
      </Show>
      <Show when={d().went === "split"}><label class="fline" style={{ "margin-top": "var(--space-md)" }}><span>I ate</span><input class="quiet" {...numberField()} aria-label="Ate grams" value={d().eatenG ?? ""} placeholder="0" onInput={(e) => s.act("eaten", { g: grams(e.currentTarget.value) })} /><span class="muted">g</span></label></Show>
    </section></Show>
    <Show when={d().leftG !== null && d().leftG! > d().expectedG}><section class="pn-sec"><Note>More than the log has. Edit the cook's weight instead.</Note></section></Show>
  </Show></Full>;
}

const PHASE = { lose: "Cut to", gain: "Gain to", maintain: "Hold" } as const;
const clock = (at: number) => new Date(at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }), shortDay = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
/** Weighing in: the number, where it leaves your trend against the goal, and a photo. Which weigh-in of the day it is goes
    by the time, so there's nothing to pick; the day's others are listed to open. */
export function Weigh() {
  const s = screen(food.weigh(), "trend", "plan"), d = () => s.data, { active } = useEditors();
  const [camOn, setCamOn] = createSignal(false), [day, setDay] = createSignal<string>();
  // Photos added here are shown from the file until they're saved.
  const [taken, setTaken] = createSignal<Blob[]>([]), fresh = (i: number) => d().photos.slice(0, i).filter(p => p.id === null).length;
  const add = (f: Blob) => { setTaken(l => [...l, f]); s.act("addPhoto", { dataUrl: f }); setCamOn(false); }, remove = (i: number, id: string | null) => { if (id === null) { const k = fresh(i); setTaken(l => l.filter((_, j) => j !== k)); } s.act("removePhoto", { i }); };
  let cam: { shot: () => Promise<Blob | null> } | undefined;
  const typed = () => d().kg?.toString() ?? "", shown = () => typed() || (d().hintKg?.toFixed(1) ?? "0.0");
  // The number being entered is a dot at the end, so an odd reading shows before it's saved. One far off is still being typed.
  const lanes = createMemo((): Lane[] => { const t = s.line("trend"), { kg, trendKg, weekKg, goal, date } = d(), at = day() ? t.filter(w => w.date <= day()!).at(-1) : undefined, near = kg !== null && trendKg !== null && Math.abs(kg - trendKg) < 5;
    return [{ name: "Trend", tone: "var(--c-weight)", h: 132, step: 1, fmt: String, value: at ? at.trend.toFixed(1) : trendKg?.toFixed(1) ?? "—", unit: "kg", aim: day() ? shortDay(day()!) : goal?.kg != null ? `${PHASE[goal.phase]} ${goal.kg}` : "", note: at ? at.date === day() ? `weighed ${at.kg.toFixed(1)}` : "" : weekKg !== null ? `${signed(weekKg)} in 7 days` : "",
      you: t.map(w => ({ date: w.date, v: w.trend })), dots: [...t.filter(w => !near || w.date < date).map(w => ({ date: w.date, v: w.kg })), ...(near ? [{ date, v: kg }] : [])], plan: s.line("plan").map(q => ({ date: q.date < d().from ? d().from : q.date > date ? date : q.date, v: q.kg })) }]; });
  return <Full title="Weigh-in" sub={`${parseKey(d().date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}${d().at ? ` · ${clock(d().at!)}` : ""}`} onBack={close} pane class="wo kt wg"
    foot={<div class="wo-foot"><Btn onClick={() => { haptic("confirm"); s.act("save"); }} disabled={!d().canSave}>{d().isToday ? "Save" : "Save to this day"}</Btn></div>}>
    <section class="pn-sec kt-amt"><div class="amt-row"><button class="amt-pm" aria-label="Minus 0.1" onClick={() => s.act("less")}>−</button>
      <div class="amt-mid"><div class="amt-num"><input {...numberField()} value={typed()} placeholder={shown()} style={{ width: `${Math.max(1.4, shown().length * 0.62)}em` }} onInput={(e) => s.act("kg", { to: e.currentTarget.value ? Number(e.currentTarget.value) : null })} aria-label="Weight in kg" /></div><div class="amt-g">kg</div></div>
      <button class="amt-pm" aria-label="Plus 0.1" onClick={() => s.act("more")}>+</button></div></section>
    <Show when={d().others.length}><section class="pn-sec"><span class="lbl">Also {d().isToday ? "today" : "that day"}</span><For each={d().others}>{(w) => <button class="pn-row" onClick={() => { setTaken([]); s.act("context", { is: w.context }); }}><span>{clock(w.at)}</span><span class="pn-lead mono">{w.kg.toFixed(1)} kg<ChevronRight /></span></button>}</For></section></Show>
    <Show when={d().trendKg !== null}><section class="pn-sec"><PlanChart from={d().from} today={d().date} lanes={lanes()} cursor={day()} onPick={setDay} label="Weight over the last 30 days" />
      <div class="tr-key"><span><i data-line style={{ background: "var(--c-weight)" }} />Trend</span><Show when={s.line("plan").length}><span><i data-dash style={{ color: "var(--c-plan)" }} />Plan</span></Show></div></section></Show>
    <Show when={d().goal?.kg != null && d().goal}>{(g) => <section class="pn-sec"><button class="pn-row" onClick={() => open({ name: "goals" })}><span>Goal</span><span class="pn-lead">{g().kg} kg{g().date ? ` by ${shortDay(g().date!)}` : ""}<ChevronRight /></span></button></section>}</Show>
    <section class="pn-sec"><span class="lbl">Progress photo</span>
      <Show when={camOn()}>
        <div ref={(el) => requestAnimationFrame(() => el.scrollIntoView({ block: "end" }))}><LiveCam class="wg-cam" inPage ref={(h) => (cam = h)}>
          <div class="scan-ctl">
            <PhotoInput label="Choose from gallery" capture={false} onPhoto={add}><ImagePlus /></PhotoInput>
            <button class="scan-shutter" aria-label="Take progress photo" onClick={async () => { const b = await cam?.shot(); if (b && active() && camOn()) add(b); }}><span><Camera size={22} /></span></button>
            <PillButton label="Close camera" icon={<X />} button={{ onClick: () => setCamOn(false) }} />
          </div>
        </LiveCam></div>
      </Show>
      <Show when={!camOn() || d().photos.length}><div class="wg-photos">
        <For each={d().photos}>{(p) => { const url = createPhotoUrl(() => p.id ?? taken()[fresh(p.i)]); return <div class="wg-photo"><img src={url()} alt="Progress photo" />
          <Button variant="secondary" size="icon-xs" aria-label="Remove photo" onClick={() => remove(p.i, p.id)}><X /></Button></div>; }}</For>
        <Show when={!camOn()}><button aria-label="Add progress photo" onClick={() => setCamOn(true)} class="wg-add"><Show when={!d().saving} fallback={<Spinner />}><Plus size={22} /></Show></button></Show>
      </div></Show></section>
  </Full>;
}
