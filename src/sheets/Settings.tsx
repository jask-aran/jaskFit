import { Note } from "@/components/ui/state";
import { ChevronRight } from "lucide-solid";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { state, saveSettings, saveProfile, importData as mergeBackup, exportData, storeStatus } from "../store/store";
import { messageOf } from "../services/host";
import { diary, energyOn } from "../store/derived";
import { createSettingField, openProfile, type NumericSetting } from "../machines/profile";
import { goals, goalOn, goalTo, parseKey } from "../domain/calc";
import { back, close, open, E, unit, today, replace, view } from "../ctx";
import { BUNDLE } from "../services/updates";
import { listBackups, restoreBackup, type Backup } from "../services/backups";
import { Full, NumInput, Seg, toast, Page, reportSaveError } from "../ui/kit";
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
// The copy kept before this update, as the exact saved text.
const restore = (b: Backup) => {
  const when = new Date(b.at).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  if (confirm(`Replace everything saved since ${when} with the copy from before the update?`)) restoreBackup(b);
};
const copyBackup = async (b: Backup) => {
  try { await navigator.clipboard.writeText(b.raw); toast("Copied the earlier copy of your log"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};
const copyData = async () => {
  try { await navigator.clipboard.writeText(exportData()); toast("Copied all data as JSON"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};

export default function Settings(p: { first?: boolean }) {
  const { busy, submit } = createSheetSubmission();
  const editor = openProfile(state.events, state.settings, !!p.first);
  const done = () => submit(() => saveProfile(editor.build()), () => {
    if (p.first) replace({ name: "goals" });
    else { back(); toast("Saved"); }
  });
  const exit = () => p.first ? submit(() => saveProfile(editor.build("skip")), close) : back();
  return <Full title={p.first ? "About you" : "Settings"} onBack={exit} close={p.first}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || editor.invalid()} onClick={done}>{p.first ? "Next: set a goal" : "Done"}</Button>}>
    <Fields first={p.first} editor={editor} copy={copyData} importData={importData} />
  </Full>;
}

function Fields(p: { first?: boolean; editor?: ReturnType<typeof openProfile>; copy: () => void; importData: (f: File) => void }) {
  const s = () => p.editor ? p.editor.settings() : state.settings;
  const change = p.editor?.change ?? saveSettings;
  const fields: ReturnType<typeof createSettingField>[] = [];
  function numberField(key: NumericSetting) {
    if (p.editor) return { value: () => s()[key], input: (v: number | undefined) => change({ [key]: v }), commit: undefined };
    const field = createSettingField(key, s, saveProfile);
    fields.push(field);
    return { ...field, commit: () => field.commit().catch(reportSaveError) };
  }
  const age = numberField("age"), height = numberField("heightCm"), bodyFat = numberField("bodyFat");
  const finish = () => Promise.all(fields.map(f => f.commit()));
  const flush = () => { void finish().catch(reportSaveError); };
  if (!p.editor) {
    const suspend = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", suspend);
    onCleanup(() => { document.removeEventListener("visibilitychange", suspend); flush(); });
    createEffect(() => { if (view() !== "settings") untrack(flush); });
  }
  const copy = () => finish().then(p.copy).catch(reportSaveError);
  const [backups, setBackups] = createSignal<Backup[]>([]);
  if (!p.first) listBackups().then(setBackups);
  const importData = (file: File) => finish().then(() => p.importData(file)).catch(reportSaveError);
  return <>
    <Show when={p.first}><div class="muted" style={{ "font-size": "var(--text-row)", margin: "var(--space-xs) 0 var(--space-xl)" }}>Used to estimate maintenance until your meals and weigh-ins provide enough evidence.</div></Show>
    <div class="grid2">
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Sex</div><Seg label="Sex" value={s().sex} onChange={(v) => change({ sex: v })} options={[{ v: "m", label: "Male" }, { v: "f", label: "Female" }]} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Age</div><NumInput label="Age" value={age.value()} onInput={age.input} onCommit={age.commit} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Height</div><NumInput label="Height" value={height.value()} unit="cm" onInput={height.input} onCommit={height.commit} /></div>
      <Show when={p.editor}><div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Weight</div><NumInput label="Weight" value={p.editor?.kg()} unit="kg" step={0.1} onInput={v => p.editor?.measure(v)} /></div></Show>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Body fat · optional</div><NumInput label="Body fat" value={bodyFat.value()} unit="%" onInput={bodyFat.input} onCommit={bodyFat.commit} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Energy</div><Seg label="Energy unit" value={s().unit} onChange={(v) => change({ unit: v })} options={[{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }]} /></div>
      <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>Similar foods</div><Seg label="Similar foods" value={s().groupFoods === false ? "all" : "grouped"} onChange={(v) => change({ groupFoods: v === "grouped" })} options={[{ v: "grouped", label: "Grouped" }, { v: "all", label: "All" }]} /></div>
    </div>
    <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>Activity</div>
    <div class="rows">{ACT.map((a) => <Row element="button" class="jf-row" current={s().activity === a.v} onClick={() => change({ activity: a.v })} label={a.t} meta={a.s} />)}</div>
    <div class="rows"><Row label="Maintenance" meta={`${E(energyOn()(today()).kcal)} ${unit()}`} /></div>
    <Show when={!p.first}>
      <div class="lbl" style={{ "margin-top": "var(--space-3xl)" }}>Data</div>
      <Note><span>{storeStatus().note ?? (storeStatus().backend === "claude-db" ? "Synced to your account, private to you." : "Saved on this device only.")}</span></Note>
      <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}>
        <Button variant="secondary" onClick={copy}>Copy all data</Button>
        <Button variant="secondary" onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Import</Button><input type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) importData(f); e.currentTarget.value = ""; }} />
      </div>
      <Show when={backups()[0]}>{(b) => <>
        <Note><span>{`A copy of your log from ${new Date(b().at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}, before this update, is kept on this phone.`}</span></Note>
        <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}><Button variant="secondary" onClick={() => copyBackup(b())}>Copy it</Button><Button variant="secondary" onClick={() => restore(b())}>Restore it</Button></div>
      </>}</Show>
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
      <div class="rows">
        <Row element="button" onClick={() => open({ name: "goals" })} label={cur() ? name(cur()!) : "—"} detail={cur() ? `${E(diary().budget(cur()!, today()))} ${unit()} · P ${cur()!.split.p} · C ${cur()!.split.c} · F ${cur()!.split.f}` : undefined} end={<ChevronRight size={16} class="faint" />} />
        <For each={all().filter((g) => g !== cur())}>{(g) => <Row quiet label={name(g)} meta={span(g)} />}</For>
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-3xl)" }}>You</div>
      <div style={{ "margin-top": "var(--space-md)" }}><Fields copy={copyData} importData={importData} /></div>
    </div>
  </Page>;
}
