import { backFromSettings } from "../ctx";
import { Note } from "@/components/ui/state";
import { ChevronRight } from "lucide-solid";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { state, saveSettings, saveProfile, importData as mergeBackup, exportData, storeStatus } from "../store/store";
import { messageOf } from "../services/host";
import { activeGoal, diary, energyOn, weightTrend } from "../store/derived";
import { createSettingField, openProfile, type NumericSetting } from "../machines/profile";
import Ingredients from "./Ingredients";
import type { SettingsPart } from "../machines/app";
import { goals, goalTo, parseKey } from "../domain/calc";
import { back, close, open, E, unit, today, replace } from "../ctx";
import { labelsOn, setLabelsOn } from "../services/labelScans";
import { BUNDLE, applyUpdate, checkWeb, webUpdate } from "../services/updates";
import { appUpdate, canUpdateApp, installApp, updateApp } from "../services/apkUpdates";
import { listBackups, restoreBackup, type Backup } from "../services/backups";
import { Full, NumInput, Seg, Switch, toast, Page, reportSaveError } from "../ui/kit";
import { createSheetSubmission } from "./submit";
import type { Activity, BodyFatMethod, GoalPeriod, Settings } from "../domain/types";
import { startingBodyFat } from "../domain/expenditure";
import { MEAL_TIMES, on, type Meal } from "../domain/notify";
import { equipLabel, partLabel } from "../domain/exercises";

const ACT: { v: Activity; t: string; s: string; short: string }[] = [
  { v: 1.2, t: "Desk, little exercise", s: "× 1.2", short: "Desk" }, { v: 1.375, t: "Light: 1–3 sessions a week", s: "× 1.375", short: "Light" },
  { v: 1.55, t: "Moderate: 3–5 a week", s: "× 1.55", short: "Moderate" }, { v: 1.725, t: "Hard: 6–7 a week", s: "× 1.725", short: "Hard" },
  { v: 1.9, t: "Athlete or physical job", s: "× 1.9", short: "Athlete" }];
const save = (patch: Partial<Settings>) => { saveSettings(patch).catch(reportSaveError); };
const day = (at: number, year = false) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });

// Validate the entire backup before the first write.
const importData = async (file: File) => {
  try {
    const result = await mergeBackup(JSON.parse(await file.text()));
    toast(`Imported ${result.events} entries, ${result.foods} foods`);
  } catch (error) { toast("Import failed: " + messageOf(error)); }
};
// The copy kept before this update, as the exact saved text.
const restore = (b: Backup) => {
  if (confirm(`Replace everything saved since ${day(b.at)} with the copy from before the update?`)) restoreBackup(b);
};
const copyBackup = async (b: Backup) => {
  try { await navigator.clipboard.writeText(b.raw); toast("Copied the earlier copy of your log"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};
const copyData = async () => {
  try { await navigator.clipboard.writeText(exportData()); toast("Copied all data as JSON"); }
  catch (error) { toast("Copy failed: " + messageOf(error)); }
};

// First run (About you): every field on one screen, saved together with Next.
export default function Settings(p: { first?: boolean }) {
  const { busy, submit } = createSheetSubmission();
  const editor = openProfile(state.events, state.settings, !!p.first);
  const done = () => submit(() => saveProfile(editor.build()), () => {
    if (p.first) replace({ name: "goals" });
    else { back(); toast("Saved"); }
  });
  const exit = () => p.first ? submit(() => saveProfile(editor.build("skip")), close) : back();
  const s = editor.settings, change = editor.change;
  return <Full title={p.first ? "About you" : "Settings"} onBack={exit} close={p.first} pane
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || editor.invalid() || (p.first && !(editor.kg()! > 0))} onClick={done}>{p.first ? !(editor.kg()! > 0) ? "Enter your weight" : "Next: set a goal" : "Done"}</Button>}>
    <div class="grid2">
      <Cell label="Sex"><Seg label="Sex" value={s().sex} onChange={(v) => change({ sex: v })} options={[{ v: "m", label: "Male" }, { v: "f", label: "Female" }]} /></Cell>
      <Cell label="Age"><NumInput label="Age" value={s().age} onInput={(v) => change({ age: v })} /></Cell>
      <Cell label="Height"><NumInput label="Height" value={s().heightCm} unit="cm" onInput={(v) => change({ heightCm: v })} /></Cell>
      <Cell label="Weight"><NumInput label="Weight" value={editor.kg()} unit="kg" step={0.1} onInput={v => editor.measure(v)} /></Cell>
      <Cell label="Energy"><Seg label="Energy unit" value={s().unit} onChange={(v) => change({ unit: v })} options={[{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }]} /></Cell>
    </div>
    <BodyFat s={s()} change={change} />
    <Activity s={s()} change={change} />
  </Full>;
}

const Cell = (p: { label: string; children: any }) => <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>{p.label}</div>{p.children}</div>;
const Head = (p: { children: any; first?: boolean }) => <div class="lbl" style={{ "margin-top": p.first ? "var(--space-md)" : "var(--space-2xl)" }}>{p.children}</div>;

// Typed numbers save when you leave the field, leave the page or put the app away.
function numberFields() {
  const fields: ReturnType<typeof createSettingField>[] = [];
  const field = (key: NumericSetting) => {
    const f = createSettingField(key, () => state.settings, saveProfile);
    fields.push(f);
    return { ...f, commit: () => f.commit().catch(reportSaveError) };
  };
  const flush = () => { void Promise.all(fields.map(f => f.commit())).catch(reportSaveError); };
  const hidden = () => { if (document.visibilityState === "hidden") flush(); };
  document.addEventListener("visibilitychange", hidden);
  onCleanup(() => { document.removeEventListener("visibilitychange", hidden); flush(); });
  return field;
}

function Activity(p: { s: Settings; change: (patch: Partial<Settings>) => unknown }) {
  return <>
    <Head>Activity</Head>
    <div class="rows">{ACT.map((a) => <Row element="button" class="jf-row" current={p.s.activity === a.v} onClick={() => p.change({ activity: a.v })} label={a.t} meta={a.s} />)}</div>
  </>;
}

function AboutYou() {
  const field = numberFields(), age = field("age"), height = field("heightCm");
  const s = () => state.settings;
  return <>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Sex"><Seg label="Sex" value={s().sex} onChange={(v) => save({ sex: v })} options={[{ v: "m", label: "Male" }, { v: "f", label: "Female" }]} /></Cell>
      <Cell label="Age"><NumInput label="Age" value={age.value()} onInput={age.input} onCommit={age.commit} /></Cell>
      <Cell label="Height"><NumInput label="Height" value={height.value()} unit="cm" onInput={height.input} onCommit={height.commit} /></Cell>
    </div>
    <Activity s={s()} change={save} />
    <div class="rows"><Row label="Maintenance today" meta={`${E(energyOn()(today()).kcal)} ${unit()}`} /></div>
  </>;
}

// Body fat: a rough start is fine. Pick the closest description, enter your waist for a formula, or add a DEXA or
// smart-scale reading; the expenditure model holds it as a range and tracks it from there (Expenditure model board).
const GUIDE = [[10, "Visible abs"], [15, "Some definition"], [20, "Soft outline"], [25, "Little definition"], [30, "Rounder all over"]] as const;
function BodyFat(p: { s: Settings; change: (patch: Partial<Settings>) => unknown; live?: boolean }) {
  const [adding, setAdding] = createSignal<{ pct?: number; method: BodyFatMethod }>();
  const est = () => startingBodyFat(p.s, weightTrend().at(-1)?.trend ?? 75);
  const addReading = () => { const a = adding(); if (!a?.pct) return;
    saveSettings({ bodyFatReadings: [...(p.s.bodyFatReadings ?? []), { at: Date.now(), pct: a.pct, method: a.method }] }).then(() => { setAdding(undefined); toast("Reading saved"); }).catch(reportSaveError); };
  return <>
    <Head first={p.live}>Closest description · now about {est().pct.toFixed(0)}% ± {est().sd}</Head>
    <div class="rows">{GUIDE.map(([pct, label]) => <Row element="button" class="jf-row" current={p.s.bodyFatSource === "guide" && p.s.bodyFat === pct} onClick={() => p.change({ bodyFat: pct, bodyFatSource: "guide" })} label={label} meta={`about ${pct}%`} />)}</div>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Waist · optional"><NumInput label="Waist" value={p.s.waistCm} unit="cm" onInput={(v) => p.change({ waistCm: v })} /></Cell>
      <Show when={p.live}><Cell label="Measured"><Button variant="secondary" onClick={() => setAdding({ method: "dexa" })}>Add a reading</Button></Cell></Show>
    </div>
    <Show when={adding()}>{(a) => <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <div><Seg label="Method" value={a().method} onChange={(m) => setAdding({ ...a(), method: m })} options={[{ v: "dexa", label: "DEXA" }, { v: "scale", label: "Scale" }, { v: "tape", label: "Tape" }]} /></div>
      <div><NumInput label="Body fat reading" value={a().pct} unit="%" step={0.1} onInput={(v) => setAdding({ ...a(), pct: v })} onCommit={addReading} /></div>
    </div>}</Show>
    <Show when={p.live && p.s.bodyFatReadings?.length}>
      <Head>Readings</Head>
      <div class="rows"><For each={p.s.bodyFatReadings!.slice().reverse()}>{(r) => <Row quiet label={`${r.pct}%`} detail={(({ dexa: "DEXA", scale: "Smart scale", tape: "Tape" }) as Record<string, string>)[r.method] ?? r.method} meta={day(r.at, true)} />}</For></div>
    </Show>
  </>;
}

// Weigh-ins: your usual wake time tells morning readings from later ones.
function Weighing() {
  const s = () => state.settings;
  return <>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Usual wake time"><input class="mono jf-time" type="time" aria-label="Usual wake time" value={s().wakeTime ?? "07:00"} onChange={(e) => save({ wakeTime: e.currentTarget.value })} /></Cell>
    </div>
    <div class="rows" style={{ "margin-top": "var(--space-lg)" }}>
      <Row label="Morning reminder" end={<Switch label="Morning reminder" checked={on(s().weighNudge?.on)} onChange={(v) => save({ weighNudge: { ...s().weighNudge, on: v } })} />} />
    </div>
  </>;
}

// Notifications: each kind is on unless you switch it off. They need the latest app from the site; the web update
// alone can't show them.
function Notifications() {
  const s = () => state.settings, n = () => s().notify ?? {};
  const set = (patch: NonNullable<Settings["notify"]>) => save({ notify: { ...n(), ...patch } });
  const time = (m: Meal) => n().mealTimes?.[m] ?? MEAL_TIMES[m];
  const row = (label: string, checked: boolean, change: (v: boolean) => void) =>
    <Row label={label} end={<Switch label={label} checked={checked} onChange={change} />} />;
  return <>
    <div class="rows" style={{ "margin-top": "var(--space-md)" }}>
      {row("Meal reminders", on(n().meals), (v) => set({ meals: v }))}
      {row("Workout in progress", on(n().workout), (v) => set({ workout: v }))}
      {row("Morning weigh-in", on(s().weighNudge?.on), (v) => save({ weighNudge: { ...s().weighNudge, on: v } }))}
      {row("Budget changes", on(n().budget), (v) => set({ budget: v }))}
    </div>
    <Show when={on(n().meals)}>
      <Head>Meal times</Head>
      <div class="grid2" style={{ "margin-top": "var(--space-sm)" }}>
        <For each={Object.keys(MEAL_TIMES) as Meal[]}>{(m) => <Cell label={m}>
          <input class="mono jf-time" type="time" aria-label={`${m} time`} value={time(m)} onChange={(e) => set({ mealTimes: { ...n().mealTimes, [m]: e.currentTarget.value } })} />
        </Cell>}</For>
      </div>
    </Show>
  </>;
}

function Display() {
  const s = () => state.settings;
  return <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
    <Cell label="Energy"><Seg label="Energy unit" value={s().unit} onChange={(v) => save({ unit: v })} options={[{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }]} /></Cell>
    <Cell label="Similar foods"><Seg label="Similar foods" value={s().groupFoods === false ? "all" : "grouped"} onChange={(v) => save({ groupFoods: v === "grouped" })} options={[{ v: "grouped", label: "Grouped" }, { v: "all", label: "All" }]} /></Cell>
  </div>;
}

function Exercises() {
  const list = () => state.exercises.slice().sort((a, b) => b.createdAt - a.createdAt);
  return <>
    <div class="rows" style={{ "margin-top": "var(--space-md)" }}>
      <For each={list()} fallback={<Row quiet label="None yet" detail="Type a name in Add exercise that isn't listed to add your own." />}>
        {(e) => <Row element="button" onClick={() => open({ name: "exercisePage", exercise: e.name })} label={e.name} detail={`${partLabel(e.part)} · ${equipLabel(e.equip)}`}
          meta={e.submittedAt ? "Sent for review" : "Kept on this phone"} />}
      </For>
    </div>
  </>;
}

function Data() {
  const [send, setSend] = createSignal(labelsOn());
  const [backups, setBackups] = createSignal<Backup[]>([]);
  listBackups().then(setBackups);
  return <>
    <Note><span>{storeStatus().note ?? (storeStatus().backend === "claude-db" ? "Synced to your account, private to you." : "Saved on this phone only. Copy it now and then to keep it safe.")}</span></Note>
    <Row label="Send label photos" end={<Switch label="Send label photos" checked={send()} onChange={(v) => { setLabelsOn(v); setSend(v); }} />} />
    <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}>
      <Button variant="secondary" onClick={copyData}>Copy all data</Button>
      <Button variant="secondary" onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Import</Button><input type="file" accept="application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) importData(f); e.currentTarget.value = ""; }} />
    </div>
    <Show when={backups()[0]}>{(b) => <>
      <Head>Before the last update</Head>
      <Note><span>{`A copy of your log from ${day(b().at, true)}, taken before the update, is kept on this phone.`}</span></Note>
      <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}><Button variant="secondary" onClick={() => copyBackup(b())}>Copy it</Button><Button variant="secondary" onClick={() => restore(b())}>Restore it</Button></div>
    </>}</Show>
  </>;
}

const PARTS: Record<Exclude<SettingsPart, "foods">, { title: string; body: () => any }> = {
  you: { title: "About you", body: () => <AboutYou /> },
  body: { title: "Body fat", body: () => <BodyFat s={state.settings} change={save} live /> },
  weighing: { title: "Weigh-ins", body: () => <Weighing /> },
  notifications: { title: "Notifications", body: () => <Notifications /> },
  display: { title: "Units and lists", body: () => <Display /> },
  exercises: { title: "Your exercises", body: () => <Exercises /> },
  data: { title: "Data and backup", body: () => <Data /> },
};
export function SettingsPartPage(p: { part: SettingsPart }) {
  if (p.part === "foods") return <Ingredients />;
  return <Full title={PARTS[p.part].title} onBack={back}><div class="set-part">{PARTS[p.part].body()}</div></Full>;
}

// The Settings tab: your goal, then a short list of sections, each line saying how it's set now.
// The app itself (APK): check, download and install in place. Android's own installer asks before it replaces the app.
// One row for both kinds of update: a new app to install, or a new interface to restart into. A new app comes first.
function AppUpdateRow() {
  const app = appUpdate, release = () => { const x = app(); return "release" in x ? x.release : undefined; };
  const busy = () => ["checking", "downloading"].includes(app().phase) || webUpdate() === "checking";
  const word = () => release() ? { waiting: "Download", downloading: "Downloading…", ready: "Install" }[app().phase as "waiting" | "downloading" | "ready"]
    : busy() ? "Checking…" : webUpdate() === "ready" ? "Restart" : app().phase === "failed" || webUpdate() === "failed" ? "Try again" : webUpdate() === "current" ? "Up to date" : "Check";
  const go = async () => {
    if (app().phase === "ready") return installApp();
    if (!release() && webUpdate() === "ready") return applyUpdate();
    await updateApp(); if (!release()) await checkWeb(true);
  };
  return <Row element="button" class="jf-row" disabled={busy()} label="App update" detail={release() && (release()!.notes || release()!.version)} meta={word()} onClick={() => void go()} />;
}

export function SettingsPage() {
  const all = () => goals(state.events).slice().reverse();
  const cur = () => activeGoal(today());
  const s = () => state.settings;
  const name = (g: GoalPeriod) => g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} ${unit()} a day`;
  const go = (part: SettingsPart) => () => open({ name: "settingsPart", part });
  const chev = () => <ChevronRight size={16} class="faint" />;
  const bf = () => startingBodyFat(s(), weightTrend().at(-1)?.trend ?? 75);
  const notes = () => { const n = s().notify ?? {}; const k = [on(n.meals), on(n.workout), on(s().weighNudge?.on), on(n.budget)].filter(Boolean).length; return k === 4 ? "All on" : k ? `${k} of 4 on` : "All off"; };
  const mine = () => state.exercises.length;
  return <Page title="Settings" onBack={backFromSettings}>
    <div class="set-body">
      <div class="lbl">Goal</div>
      <div class="rows">
        <Row element="button" onClick={() => open({ name: "goals" })} label={cur() ? name(cur()!) : "Set a goal"} detail={cur() ? `${E(diary().budget(cur()!, today()))} ${unit()} today · P ${cur()!.split.p} · C ${cur()!.split.c} · F ${cur()!.split.f}` : undefined} end={chev()} />
        <Show when={all().length > 1}>
          <Row element="button" quiet onClick={() => open({ name: "pastGoals" })} label="Past goals" meta={String(all().length)} end={chev()} />
        </Show>
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>You</div>
      <div class="rows">
        <Row element="button" onClick={go("you")} label="About you" detail={`${s().sex === "m" ? "Male" : "Female"} · ${s().age} · ${s().heightCm} cm · ${ACT.find(a => a.v === s().activity)?.short ?? ""}`} end={chev()} />
        <Row element="button" onClick={go("body")} label="Body fat" detail={`About ${bf().pct.toFixed(0)}%${s().bodyFatReadings?.length ? " · from your reading" : s().bodyFatSource === "guide" ? " · from the description" : ""}`} end={chev()} />
        <Row element="button" onClick={go("weighing")} label="Weigh-ins" detail={`Wake ${s().wakeTime ?? "07:00"} · morning reminder ${on(s().weighNudge?.on) ? "on" : "off"}`} end={chev()} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>App</div>
      <div class="rows">
        <Row element="button" onClick={go("notifications")} label="Notifications" detail={notes()} end={chev()} />
        <Row element="button" onClick={go("display")} label="Units and lists" detail={`${s().unit} · similar foods ${s().groupFoods === false ? "all shown" : "grouped"}`} end={chev()} />
        <Row element="button" onClick={go("exercises")} label="Your exercises" detail={mine() ? `${mine()} added` : "None yet"} end={chev()} />
        <Row element="button" onClick={go("foods")} label="Ingredients" detail={state.foods.length ? `${state.foods.length} saved` : "None yet"} end={chev()} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>Data</div>
      <div class="rows">
        <Row element="button" onClick={go("data")} label="Data and backup" detail={storeStatus().backend === "claude-db" ? "Synced to your account" : "On this phone only"} end={chev()} />
        <Row quiet label="Version" meta={BUNDLE} />
        <Show when={canUpdateApp()}><AppUpdateRow /></Show>
      </div>
    </div>
  </Page>;
}
