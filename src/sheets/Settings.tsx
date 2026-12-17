import { Check, ChevronRight } from "lucide-solid";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createSignal } from "solid-js";
import { state, saveSettings, completeOnboarding, importData as mergeBackup, exportData, storeStatus } from "../store/store";
import { messageOf } from "../services/host";
import { diary, energyOn } from "../store/derived";
import { currentKg, goals, goalOn, goalTo, parseKey } from "../domain/calc";
import { back, close, open, E, unit, today, replace } from "../ctx";
import { BUNDLE } from "../services/updates";
import { Full, NumInput, Seg, toast, Page } from "../ui/kit";
import { createSheetSubmission } from "./submit";
import type { Activity, GoalPeriod } from "../domain/types";

const ACT: { v: Activity; t: string; s: string }[] = [
  { v: 1.2, t: "Desk, little exercise", s: "× 1.2" }, { v: 1.375, t: "Light: 1–3 sessions a week", s: "× 1.375" }, { v: 1.55, t: "Moderate: 3–5 a week", s: "× 1.55" },
  { v: 1.725, t: "Hard: 6–7 a week", s: "× 1.725" }, { v: 1.9, t: "Athlete or physical job", s: "× 1.9" }];

// Validate the entire backup before the first write.
const importData = async (file: File) => {
  try {
    const result = await mergeBackup(JSON.parse(await file.text()));
    toast(`Imported ${result.events} entries, ${result.foods} foods`);
  } catch (error) { toast("Import failed: " + messageOf(error)); }
};
const copyData = async () => {
  try { await navigator.clipboard.writeText(exportData()); toast("Copied all data as JSON"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};

export default function Settings(p: { first?: boolean }) {
  const { busy, submit } = createSheetSubmission();
  const previous = currentKg(state.events);
  const [kg, setKg] = createSignal<number | undefined>(previous === undefined ? undefined : Math.round(previous * 10) / 10);
  const done = () => submit(() => completeOnboarding(kg()), () => {
    if (p.first) replace({ name: "goals" });
    else { back(); toast("Saved"); }
  });
  const exit = () => p.first ? submit(() => completeOnboarding(), close) : back();
  const invalid = () => kg() !== undefined && (!Number.isFinite(kg()) || (kg() ?? 0) <= 0);
  return <Full title={p.first ? "About you" : "Settings"} onBack={exit} close={p.first}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || invalid()} onClick={done}>{p.first ? "Next: set a goal" : "Done"}</Button>}>
    <Fields first={p.first} kg={kg()} setKg={setKg} copy={copyData} importData={importData} />
  </Full>;
}

function Fields(p: { first?: boolean; kg?: number; setKg?: (v: number | undefined) => void; copy: () => void; importData: (f: File) => void }) {
  const s = () => state.settings;
  const kg = () => p.kg; const setKg = (v: number | undefined) => p.setKg?.(v); const copy = p.copy; const importData = p.importData;
  return <>
    <Show when={p.first}><div class="muted" style={{ "font-size": "var(--text-row)", margin: "var(--space-xs) 0 var(--space-xl)" }}>Used to estimate maintenance until your meals and weigh-ins provide enough evidence.</div></Show>
    <div class="grid2">
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Sex</div><Seg label="Sex" value={s().sex} onChange={(v) => saveSettings({ sex: v })} options={[{ v: "m", label: "Male" }, { v: "f", label: "Female" }]} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Age</div><NumInput label="Age" value={s().age} onInput={(v) => v && saveSettings({ age: v })} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Height</div><NumInput label="Height" value={s().heightCm} unit="cm" onInput={(v) => v && saveSettings({ heightCm: v })} /></div>
      <Show when={p.setKg}><div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Weight</div><NumInput label="Weight" value={kg()} unit="kg" step={0.1} onInput={setKg} /></div></Show>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Body fat · optional</div><NumInput label="Body fat" value={s().bodyFat} unit="%" onInput={(v) => saveSettings({ bodyFat: v })} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Energy</div><Seg label="Energy unit" value={s().unit} onChange={(v) => saveSettings({ unit: v })} options={[{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }]} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Similar foods</div><Seg label="Similar foods" value={s().groupFoods === false ? "all" : "grouped"} onChange={(v) => saveSettings({ groupFoods: v === "grouped" })} options={[{ v: "grouped", label: "Grouped" }, { v: "all", label: "All" }]} /></div>
    </div>
    <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>Activity</div>
    <div class="list">{ACT.map((a) => <Row element="button" current={s().activity === a.v} onClick={() => saveSettings({ activity: a.v })} label={a.t} meta={a.s} end={<span class="set-tick">{s().activity === a.v ? <Check size={16} /> : null}</span>} />)}</div>
    <div class="list"><Row label="Maintenance" meta={`${E(energyOn()(today()).kcal)} ${unit()}`} /></div>
    <Show when={!p.first}>
      <div class="lbl" style={{ "margin-top": "var(--space-3xl)" }}>Data</div>
      <div class="notice"><span class={`dot ${storeStatus().backend === "claude-db" ? "live" : "warn"}`} /><span>{storeStatus().phase === "error" ? storeStatus().note : storeStatus().backend === "claude-db" ? "Synced to your account, private to you." : storeStatus().note ?? "Saved on this device only."}</span></div>
      <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}>
        <Button variant="secondary" onClick={copy}>Copy all data</Button>
        <label class="btn secondary" style={{ cursor: "pointer" }}>Import<input type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) importData(f); e.currentTarget.value = ""; }} /></label>
      </div>
      <div class="muted" style={{ "font-size": "var(--text-caption)", "margin-top": "var(--space-lg)" }}>Version {BUNDLE}</div>
    </Show>
  </>;
}

// The Settings tab: your goal first (tap to change it, earlier goals under it), then you, then your data.
export function SettingsPage() {
  const all = () => goals(state.events).slice().reverse();
  const cur = () => goalOn(state.events, today());
  const name = (g: GoalPeriod) => g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} ${unit()} a day`;
  const span = (g: GoalPeriod) => { const to = goalTo(state.events, g); const f = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); return to ? `${f(g.from)} – ${f(to)}` : `since ${f(g.from)}`; };
  return <Page title="Settings">
    <div class="set-body">
      <div class="lbl">Goal</div>
      <div class="list">
        <Row element="button" onClick={() => open({ name: "goals" })} label={cur() ? name(cur()!) : "—"} detail={cur() ? `${E(diary().budget(cur()!, today()))} ${unit()} · P ${cur()!.split.p} · C ${cur()!.split.c} · F ${cur()!.split.f}` : undefined} end={<ChevronRight size={16} class="faint" />} />
        <For each={all().filter((g) => g !== cur())}>{(g) => <Row quiet label={name(g)} meta={span(g)} />}</For>
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-3xl)" }}>You</div>
      <div style={{ "margin-top": "var(--space-md)" }}><Fields copy={copyData} importData={importData} /></div>
    </div>
  </Page>;
}
