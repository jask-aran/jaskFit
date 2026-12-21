import { backFromSettings } from "../ctx";
import { Note } from "@/components/ui/state";
import { ChevronRight } from "lucide-solid";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { state, saveSettings, saveProfile, importData as mergeBackup, exportData, storeStatus } from "../store/store";
import { messageOf } from "../services/host";
import { diary, energyOn, weightTrend } from "../store/derived";
import { createSettingField, openProfile, type NumericSetting } from "../machines/profile";
import type { SettingsPart } from "../machines/app";
import { goals, goalOn, goalTo, parseKey } from "../domain/calc";
import { back, close, open, E, unit, today, replace } from "../ctx";
import { BUNDLE } from "../services/updates";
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
  return <Full title={p.first ? "About you" : "Settings"} onBack={exit} close={p.first}
    foot={<Button variant="primary" size="lg" class="block" disabled={busy() || editor.invalid()} onClick={done}>{p.first ? "Next: set a goal" : "Done"}</Button>}>
    <div class="muted" style={{ "font-size": "var(--text-row)", margin: "var(--space-xs) 0 var(--space-xl)" }}>Used to estimate maintenance until your meals and weigh-ins provide enough evidence.</div>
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
const Hint = (p: { children: any }) => <div class="muted" style={{ "font-size": "var(--text-caption)", "margin-top": "var(--space-sm)" }}>{p.children}</div>;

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
    <Hint>Only the first estimate uses this. Once you've logged a couple of weeks of meals and weigh-ins, your expenditure is learned from them.</Hint>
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
      <Hint>The newest reading sets the start. The budget barely moves with this: 5 points is about 15 to 25 {unit()} a day.</Hint>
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
    <Hint>Step on after waking and the bathroom, before food or drink. Readings later in the day are welcome; they count for less and teach the app your usual daytime offset.</Hint>
    <div class="rows" style={{ "margin-top": "var(--space-lg)" }}>
      <Row label="Morning reminder" detail="A reminder 15 minutes after you wake, skipped once you've weighed" end={<Switch label="Morning reminder" checked={on(s().weighNudge?.on)} onChange={(v) => save({ weighNudge: { ...s().weighNudge, on: v } })} />} />
    </div>
  </>;
}

// Notifications: each kind is on unless you switch it off. They need the latest app from the site; the web update
// alone can't show them.
function Notifications() {
  const s = () => state.settings, n = () => s().notify ?? {};
  const set = (patch: NonNullable<Settings["notify"]>) => save({ notify: { ...n(), ...patch } });
  const time = (m: Meal) => n().mealTimes?.[m] ?? MEAL_TIMES[m];
  const row = (label: string, detail: string, checked: boolean, change: (v: boolean) => void) =>
    <Row label={label} detail={detail} end={<Switch label={label} checked={checked} onChange={change} />} />;
  return <>
    <div class="rows" style={{ "margin-top": "var(--space-md)" }}>
      {row("Meal reminders", "At the start of each meal, skipped once it's logged", on(n().meals), (v) => set({ meals: v }))}
      {row("Workout in progress", "Stays in your notifications while a workout runs, with your next set and rest", on(n().workout), (v) => set({ workout: v }))}
      {row("Morning weigh-in", "15 minutes after you wake, skipped once you've weighed", on(s().weighNudge?.on), (v) => save({ weighNudge: { ...s().weighNudge, on: v } }))}
      {row("Budget changes", "When today's budget moves, with the reason", on(n().budget), (v) => set({ budget: v }))}
    </div>
    <Show when={on(n().meals)}>
      <Head>Meal times</Head>
      <div class="grid2" style={{ "margin-top": "var(--space-sm)" }}>
        <For each={Object.keys(MEAL_TIMES) as Meal[]}>{(m) => <Cell label={m}>
          <input class="mono jf-time" type="time" aria-label={`${m} time`} value={time(m)} onChange={(e) => set({ mealTimes: { ...n().mealTimes, [m]: e.currentTarget.value } })} />
        </Cell>}</For>
      </div>
    </Show>
    <Hint>Notifications need the latest app installed from the site. The phone asks once whether jaskFit may send them.</Hint>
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
    <Hint>Your own exercises count in the strength index with the rest. Once the catalog server is set up, each is sent once for review, with only its name, body part and equipment.</Hint>
  </>;
}

function Data() {
  const [backups, setBackups] = createSignal<Backup[]>([]);
  listBackups().then(setBackups);
  return <>
    <Note><span>{storeStatus().note ?? (storeStatus().backend === "claude-db" ? "Synced to your account, private to you." : "Saved on this phone only. Copy it now and then to keep it safe.")}</span></Note>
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

const PARTS: Record<SettingsPart, { title: string; body: () => any }> = {
  you: { title: "About you", body: () => <AboutYou /> },
  body: { title: "Body fat", body: () => <BodyFat s={state.settings} change={save} live /> },
  weighing: { title: "Weigh-ins", body: () => <Weighing /> },
  notifications: { title: "Notifications", body: () => <Notifications /> },
  display: { title: "Units and lists", body: () => <Display /> },
  exercises: { title: "Your exercises", body: () => <Exercises /> },
  data: { title: "Data and backup", body: () => <Data /> },
};
export function SettingsPartPage(p: { part: SettingsPart }) {
  return <Full title={PARTS[p.part].title} onBack={back}><div class="set-part">{PARTS[p.part].body()}</div></Full>;
}

// The Settings tab: your goal, then a short list of sections, each line saying how it's set now.
export function SettingsPage() {
  const all = () => goals(state.events).slice().reverse();
  const cur = () => goalOn(state.events, today());
  const s = () => state.settings;
  const name = (g: GoalPeriod) => g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} ${unit()} a day`;
  const span = (g: GoalPeriod) => { const to = goalTo(state.events, g); const f = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); return to ? `${f(g.from)} – ${f(to)}` : `since ${f(g.from)}`; };
  const go = (part: SettingsPart) => () => open({ name: "settingsPart", part });
  const chev = <ChevronRight size={16} class="faint" />;
  const bf = () => startingBodyFat(s(), weightTrend().at(-1)?.trend ?? 75);
  const notes = () => { const n = s().notify ?? {}; const k = [on(n.meals), on(n.workout), on(s().weighNudge?.on), on(n.budget)].filter(Boolean).length; return k === 4 ? "All on" : k ? `${k} of 4 on` : "All off"; };
  const mine = () => state.exercises.length;
  const [showPast, setShowPast] = createSignal(false);
  return <Page title="Settings" onBack={backFromSettings}>
    <div class="set-body">
      <div class="lbl">Goal</div>
      <div class="rows">
        <Row element="button" onClick={() => open({ name: "goals" })} label={cur() ? name(cur()!) : "Set a goal"} detail={cur() ? `${E(diary().budget(cur()!, today()))} ${unit()} today · P ${cur()!.split.p} · C ${cur()!.split.c} · F ${cur()!.split.f}` : undefined} end={chev} />
        <Show when={all().length > 1}>
          <Show when={showPast()} fallback={<Row element="button" quiet onClick={() => setShowPast(true)} label={`Earlier goals (${all().length - 1})`} end={chev} />}>
            <For each={all().filter((g) => g !== cur())}>{(g) => <Row quiet label={name(g)} meta={span(g)} />}</For>
          </Show>
        </Show>
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>You</div>
      <div class="rows">
        <Row element="button" onClick={go("you")} label="About you" detail={`${s().sex === "m" ? "Male" : "Female"} · ${s().age} · ${s().heightCm} cm · ${ACT.find(a => a.v === s().activity)?.short ?? ""}`} end={chev} />
        <Row element="button" onClick={go("body")} label="Body fat" detail={`About ${bf().pct.toFixed(0)}%${s().bodyFatReadings?.length ? " · from your reading" : s().bodyFatSource === "guide" ? " · from the description" : ""}`} end={chev} />
        <Row element="button" onClick={go("weighing")} label="Weigh-ins" detail={`Wake ${s().wakeTime ?? "07:00"} · morning reminder ${on(s().weighNudge?.on) ? "on" : "off"}`} end={chev} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>App</div>
      <div class="rows">
        <Row element="button" onClick={go("notifications")} label="Notifications" detail={notes()} end={chev} />
        <Row element="button" onClick={go("display")} label="Units and lists" detail={`${s().unit} · similar foods ${s().groupFoods === false ? "all shown" : "grouped"}`} end={chev} />
        <Row element="button" onClick={go("exercises")} label="Your exercises" detail={mine() ? `${mine()} added` : "None yet"} end={chev} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>Data</div>
      <div class="rows">
        <Row element="button" onClick={go("data")} label="Data and backup" detail={storeStatus().backend === "claude-db" ? "Synced to your account" : "On this phone only"} end={chev} />
        <Row quiet label="Version" meta={BUNDLE} />
      </div>
    </div>
  </Page>;
}
