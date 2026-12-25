import * as core from "../core/settings";
import { screen } from "../ui/screen";
import { messageOf, toast } from "../port";
import { back, backFromSettings, open, E, unit } from "../app/nav";
import { Note } from "@/components/ui/state";
import { Check, ChevronRight } from "lucide-solid";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/controls";
import { For, Show, createSignal, onCleanup } from "solid-js";
import { canSaveFiles, saveFile } from "../app/device";
import { createSettingField, type NumericSetting } from "../machines/profile";
import Ingredients from "./Ingredients";
import type { Access } from "../domain/access";
import type { SettingsPart } from "../machines/app";
import { Account } from "./Account";
import { Subscribe } from "./Subscribe";
import { Full, NumInput, Seg, Switch, Page } from "../ui/kit";
import type { Activity, Settings } from "../domain/types";
import "../ui/goal.css";
import { ACT, GUIDE, activityOptions } from "../ui/about";

const parts = core.settingsParts;
const day = (at: number) => new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
type You = ReturnType<ReturnType<typeof parts.you>["show"]>;
type Fat = ReturnType<ReturnType<typeof parts.body>["show"]>;
const SEXES = [{ v: "m", label: "Male" }, { v: "f", label: "Female" }] as const, UNITS = [{ v: "kcal", label: "kcal" }, { v: "kJ", label: "kJ" }] as const, METHODS = [{ v: "dexa", label: "DEXA" }, { v: "scale", label: "Scale" }, { v: "tape", label: "Tape" }] as const;

// First run (About you): every field on one screen, saved together with Next.
export default function Settings(p: { first?: boolean }) {
  const s = screen(core.settings({ name: "settings", ...p })), d = () => s.data;
  return <Full title={p.first ? "About you" : "Settings"} onBack={() => s.act("leave")} close={p.first} pane
    foot={<Button variant="primary" size="lg" class="block" disabled={!d().canGoOn} onClick={() => s.act("done")}>{p.first ? d().needsWeight ? "Enter your weight" : "Next: set a goal" : "Done"}</Button>}>
    <section class="pn-sec">
      <Line label="Sex"><Seg label="Sex" value={d().sex} onChange={(sex) => s.act("you", { sex })} options={[...SEXES]} /></Line>
      <Line label="Age"><NumInput label="Age" value={d().age ?? undefined} unit="yr" onInput={(v) => s.act("you", { age: v ?? null })} /></Line>
      <Line label="Height"><NumInput label="Height" value={d().heightCm ?? undefined} unit="cm" onInput={(v) => s.act("you", { heightCm: v ?? null })} /></Line>
      <Line label="Weight"><NumInput label="Weight" value={d().weightKg ?? undefined} unit="kg" onInput={(v) => s.act("weight", { kg: v ?? null })} /></Line>
      <Line label="Energy"><Seg label="Energy unit" value={d().unit} onChange={(to) => s.act("you", { unit: to })} options={[...UNITS]} /></Line>
    </section>
  </Full>;
}

const Cell = (p: { label: string; children: any }) => <div><div class="lbl" style={{ "margin-bottom": "var(--space-sm)" }}>{p.label}</div>{p.children}</div>;
// A figure to give: what it is on the left, where it's given on the right.
const Line = (p: { label: string; children: any }) => <div class="ab-line"><span>{p.label}</span><span class="ab-c">{p.children}</span></div>;
// Set when a goal is started, so here it only says what it is; a tap goes there.
const Set = (p: { label: string; value: string }) => <button class="ab-line" aria-label={p.label} onClick={() => open({ name: "goals" })}><span>{p.label}</span><span class="ab-value">{p.value}<ChevronRight /></span></button>;
// One of a few, each with what it means under it; the one that's on is ticked.
const Choice = (p: { label: string; detail?: string; on: boolean; pick: () => void }) => <button class="pn-row" aria-pressed={p.on} onClick={p.pick}>
  <span class="pn-two"><b>{p.label}</b><Show when={p.detail}><span class="ab-detail">{p.detail}</span></Show></span><Show when={p.on}><Check class="ab-on" /></Show></button>;
const Head = (p: { children: any; first?: boolean }) => <div class="lbl" style={{ "margin-top": p.first ? "var(--space-md)" : "var(--space-2xl)" }}>{p.children}</div>;

// Typed numbers save when you leave the field, leave the page or put the app away.
function numberFields(saved: () => You, save: (v: Partial<Record<"age" | "heightCm", number | null>>) => Promise<unknown>) {
  const fields: ReturnType<typeof createSettingField>[] = [];
  const field = (key: Extract<NumericSetting, "age" | "heightCm">) => {
    const f = createSettingField(key, () => ({ [key]: saved()[key] ?? undefined } as Partial<Settings> as Settings), async (change) => { await save({ [key]: change.patch[key] ?? null }); });
    fields.push(f); return f;
  };
  const flush = () => { for (const f of fields) void f.commit(); };
  const hidden = () => { if (document.visibilityState === "hidden") flush(); };
  document.addEventListener("visibilitychange", hidden);
  onCleanup(() => { document.removeEventListener("visibilitychange", hidden); flush(); });
  return field;
}

function AboutYou() {
  const s = screen(parts.you()), d = () => s.data, field = numberFields(d, (v) => s.ask("you", v)), age = field("age"), height = field("heightCm");
  return <>
    <section class="pn-sec"><span class="lbl">Maintenance today</span><div><span class="goal-fig">{E(d().burn)} <small>{unit()}</small></span></div></section>
    <section class="pn-sec">
      <Line label="Sex"><Seg label="Sex" value={d().sex} onChange={(sex) => s.act("you", { sex })} options={[...SEXES]} /></Line>
      <Line label="Age"><NumInput label="Age" value={age.value()} unit="yr" onInput={age.input} onCommit={age.commit} /></Line>
      <Line label="Height"><NumInput label="Height" value={height.value()} unit="cm" onInput={height.input} onCommit={height.commit} /></Line>
    </section>
    <section class="pn-sec"><span class="lbl">Set with your goal</span>
      <Set label="Weight" value={d().weightKg ? `${d().weightKg!.toFixed(1)} kg` : "Weigh in"} />
      <Set label="Activity" value={ACT.find(a => a.v === d().activity)?.t ?? "—"} />
      <Set label="Body fat" value={`About ${d().bodyFat.toFixed(0)}%`} />
    </section>
  </>;
}

// Body fat: a rough start is fine. Pick the closest description, enter your waist for a formula, or add a DEXA or
// smart-scale reading; the expenditure model holds it as a range and tracks it from there (Expenditure model board).
type Reading = { pct: number; method: "dexa" | "scale" | "tape" };
function BodyFat(p: { of: Fat; onGuide: (pct: number) => void; onWaist: (cm: number | null) => void; onReading?: (r: Reading) => void }) {
  const [adding, setAdding] = createSignal<Partial<Reading> & { method: Reading["method"] }>();
  const save = () => { const a = adding(); if (!a?.pct) return; setAdding(undefined); p.onReading!({ pct: a.pct, method: a.method }); };
  return <>
    <Head first>Closest description · now about {p.of.about.toFixed(0)}% ± {p.of.give}</Head>
    <For each={GUIDE}>{([pct, label]) => <Choice label={label} detail={`About ${pct}%`} on={p.of.from === "guide" && p.of.pct === pct} pick={() => p.onGuide(pct)} />}</For>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Waist · optional"><NumInput label="Waist" value={p.of.waistCm ?? undefined} unit="cm" onInput={(v) => p.onWaist(v ?? null)} /></Cell>
      <Show when={p.onReading}><Cell label="Measured"><Button variant="secondary" onClick={() => setAdding({ method: "dexa" })}>Add a reading</Button></Cell></Show>
    </div>
    <Show when={adding()}>{(a) => <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <div><Seg label="Method" value={a().method} onChange={(method) => setAdding({ ...a(), method })} options={[...METHODS]} /></div>
      <div><NumInput label="Body fat reading" value={a().pct} unit="%" onInput={(pct) => setAdding({ ...a(), pct })} onCommit={save} /></div>
    </div>}</Show>
    <Show when={p.onReading && p.of.readings.length}>
      <Head>Readings</Head>
      <div class="rows"><For each={[...p.of.readings].reverse()}>{(r) => <Row quiet label={`${r.pct}%`} detail={(({ dexa: "DEXA", scale: "Smart scale", tape: "Tape" }) as Record<string, string>)[r.method] ?? r.method} meta={day(r.at)} />}</For></div>
    </Show>
  </>;
}
function BodyFatPart() {
  const s = screen(parts.body());
  return <BodyFat of={s.data} onGuide={(pct) => s.act("bodyFat", { pct })} onWaist={(cm) => s.act("waist", { cm })} onReading={(r) => s.act("reading", r)} />;
}

// Weigh-ins: your usual wake time tells morning readings from later ones.
function Weighing() {
  const s = screen(parts.weighing());
  return <>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Usual wake time"><input class="mono jf-time" type="time" aria-label="Usual wake time" value={s.data.wakeTime} onChange={(e) => { if (e.currentTarget.value) s.act("wake", { at: e.currentTarget.value }); }} /></Cell>
    </div>
    <div class="rows" style={{ "margin-top": "var(--space-lg)" }}>
      <Row label="Morning reminder" end={<Switch label="Morning reminder" checked={s.data.reminder} onChange={(on) => s.act("reminder", { on })} />} />
    </div>
  </>;
}

// Notifications: each kind is on unless you switch it off. They need the latest app from the site; the web update
// alone can't show them.
function Notifications() {
  const s = screen(parts.notifications()), d = () => s.data;
  const row = (label: string, checked: () => boolean, change: (on: boolean) => void) => <Row label={label} end={<Switch label={label} checked={checked()} onChange={change} />} />;
  return <>
    <div class="rows" style={{ "margin-top": "var(--space-md)" }}>
      {row("Meal reminders", () => d().meals, (on) => s.act("notify", { of: "meals", on }))}
      {row("Workout in progress", () => d().workout, (on) => s.act("notify", { of: "workout", on }))}
      {row("Morning weigh-in", () => d().weighIn, (on) => s.act("reminder", { on }))}
      {row("Budget changes", () => d().budget, (on) => s.act("notify", { of: "budget", on }))}
    </div>
    <Show when={d().meals}>
      <Head>Meal times</Head>
      <div class="grid2" style={{ "margin-top": "var(--space-sm)" }}>
        <For each={d().mealTimes}>{(m) => <Cell label={m.meal}>
          <input class="mono jf-time" type="time" aria-label={`${m.meal} time`} value={m.at} onChange={(e) => { if (e.currentTarget.value) s.act("mealTime", { meal: m.meal, at: e.currentTarget.value }); }} />
        </Cell>}</For>
      </div>
    </Show>
  </>;
}

function Display() {
  const s = screen(parts.display());
  return <>
    <div class="grid2" style={{ "margin-top": "var(--space-md)" }}>
      <Cell label="Energy"><Seg label="Energy unit" value={s.data.energy} onChange={(is) => s.act("unit", { is })} options={[...UNITS]} /></Cell>
    </div>
    <Head>Font</Head>
    <div class="rows"><For each={s.data.fonts}>{(f) => <Row element="button" class="jf-row" current={s.data.font === f.v} onClick={() => s.act("font", { is: f.v })} label={<span class="font-pick" data-face={f.v}>{f.label}</span>} meta={<span class="font-pick" data-face={f.v}>Fri 25 · 1,480</span>} />}</For></div>
  </>;
}

function Exercises() {
  const s = screen(parts.exercises());
  return <>
    <div class="rows" style={{ "margin-top": "var(--space-md)" }}>
      <For each={s.data.exercises} fallback={<Row quiet label="None yet" detail="Type a name in Add exercise that isn't listed to add your own." />}>
        {(e) => <Row element="button" onClick={() => open({ name: "exercisePage", exercise: e.name })} label={e.name} detail={`${e.part} · ${e.gear}`}
          meta={e.sent ? "Sent for review" : "Kept on this phone"} />}
      </For>
    </div>
  </>;
}

function Data() {
  const s = screen(parts.data()), d = () => s.data;
  const [busy, setBusy] = createSignal(false), hold = async (run: () => Promise<unknown>) => { setBusy(true); try { await run(); } finally { setBusy(false); } };
  const backUp = () => hold(async () => { const b = await s.ask("backup") as { name: string; file: Blob; photos: number; missing: number } | undefined; if (!b) return;
    try { if (await saveFile(b.name, b.file)) toast(b.missing ? `Saved. ${b.missing} ${b.missing === 1 ? "photo isn't" : "photos aren't"} on this phone` : b.photos ? `Saved with ${b.photos} ${b.photos === 1 ? "photo" : "photos"}` : "Saved"); } catch (error) { toast("Couldn't save: " + messageOf(error)); } });
  const copy = async (what: "export" | "exportEarlier", said: string) => { const got = await s.ask(what) as { json: string | null } | undefined; if (!got?.json) return;
    try { await navigator.clipboard.writeText(got.json); toast(said); } catch (error) { toast("Copy failed: " + messageOf(error)); } };
  return <>
    <Note><span>{d().note ?? (d().kept === "claude-db" ? "Synced to your account, private to you." : "Saved on this phone only. Back it up now and then, somewhere else.")}</span></Note>
    <Row label="Send label photos" end={<Switch label="Send label photos" checked={d().sendsLabels} onChange={(on) => s.act("sendLabels", { on })} />} />
    <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}>
      <Show when={canSaveFiles()} fallback={<Button variant="secondary" onClick={() => copy("export", "Copied all data as JSON")}>Copy all data</Button>}><Button variant="secondary" disabled={busy()} onClick={backUp}>Back up</Button></Show>
      <Button variant="secondary" onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()} disabled={busy()}>Restore</Button><input type="file" accept="application/zip,.zip,application/json,.json,text/plain" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void hold(() => s.ask("restoreFile", { file: f })); e.currentTarget.value = ""; }} />
    </div>
    <Show when={d().earlier}>{(b) => <>
      <Head>Before the last update</Head>
      <Note><span>{`A copy of your log from ${day(b().at)}, taken before the update, is kept on this phone.`}</span></Note>
      <div class="row-btns" style={{ "margin-top": "var(--space-sm)" }}><Button variant="secondary" onClick={() => copy("exportEarlier", "Copied the earlier copy of your log")}>Copy it</Button><Button variant="secondary" onClick={() => s.act("restoreEarlier")}>Restore it</Button></div>
    </>}</Show>
  </>;
}

// The development copy's own: every state the subscription can be in, without paying or waiting.
function Testing() {
  const s = screen(parts.testing()), d = () => s.data;
  return <div class="sub">
    <Cell label="jaskFit Pro"><Seg label="jaskFit Pro" value={d().plan} onChange={(is) => s.act("plan", { is })} options={[{ v: "first", label: "7 days" }, { v: "last", label: "1 day" }, { v: "ended", label: "Ended" }, { v: "pro", label: "Pro" }]} /></Cell>
    <Cell label="Paying"><Seg label="Paying" value={d().payment} onChange={(is) => s.act("payment", { is })} options={[{ v: "works", label: "Works" }, { v: "fails", label: "Fails" }, { v: "waits", label: "Waits" }]} /></Cell>
    <Row element="button" onClick={() => open({ name: "settingsPart", part: "subscription" })} label="Subscribe page" end={<ChevronRight size={16} class="faint" />} />
  </div>;
}

const PARTS: Record<Exclude<SettingsPart, "foods">, { title: string; body: () => any }> = {
  you: { title: "About you", body: () => <AboutYou /> },
  body: { title: "Body fat", body: () => <BodyFatPart /> },
  weighing: { title: "Weigh-ins", body: () => <Weighing /> },
  notifications: { title: "Notifications", body: () => <Notifications /> },
  display: { title: "Display", body: () => <Display /> },
  exercises: { title: "Your exercises", body: () => <Exercises /> },
  data: { title: "Data and backup", body: () => <Data /> },
  subscription: { title: "jaskFit Pro", body: () => <Subscribe /> },
  account: { title: "Account", body: () => <Account /> },
  testing: { title: "Testing", body: () => <Testing /> },
};
export function SettingsPartPage(p: { part: SettingsPart }) {
  if (p.part === "foods") return <Ingredients />;
  if (p.part === "you") return <Full title={PARTS[p.part].title} onBack={back} pane><AboutYou /></Full>;
  return <Full title={PARTS[p.part].title} onBack={back}><div class="set-part">{PARTS[p.part].body()}</div></Full>;
}

// The Settings tab: your goal, then a short list of sections, each line saying how it's set now.
// The app itself (APK): check, download and install in place. Android's own installer asks before it replaces the app.
// One row for both kinds of update: a new app to install, or a new interface to restart into. A new app comes first.
const trendsLine = (a: Access) => a.is === "subscribed" ? "Subscribed" : "until" in a ? a.is === "trial" ? `Trends is free until ${day(a.until)}` : `Trends was free until ${day(a.until)}` : "";
export function SettingsPage() {
  const s = screen(core.settingsTab()), d = () => s.data, you = () => d().you, go = (part: SettingsPart) => () => open({ name: "settingsPart", part });
  const chev = () => <ChevronRight size={16} class="faint" />;
  return <Page title="Settings" onBack={backFromSettings}>
    <div class="set-body">
      <div class="lbl">Goal</div>
      <div class="rows">
        <Row element="button" onClick={() => open({ name: "goals" })} label={d().goal?.name ?? "Set a goal"} detail={d().goal ? `${E(d().goal!.today)} ${unit()} today · P ${d().goal!.split.p} · C ${d().goal!.split.c} · F ${d().goal!.split.f}` : undefined} end={chev()} />
        <Show when={d().goals > 1}>
          <Row element="button" quiet onClick={() => open({ name: "pastGoals" })} label="Past goals" meta={String(d().goals)} end={chev()} />
        </Show>
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>You</div>
      <div class="rows">
        <Row element="button" onClick={go("you")} label="About you" detail={`${you().sex === "m" ? "Male" : "Female"} · ${you().age} · ${you().heightCm} cm · ${ACT.find(a => a.v === you().activity)?.t ?? ""}`} end={chev()} />
        <Row element="button" onClick={go("body")} label="Body fat" detail={`About ${d().bodyFat.toFixed(0)}%${d().bodyFatFrom === "reading" ? " · from your reading" : d().bodyFatFrom === "guide" ? " · from the description" : ""}`} end={chev()} />
        <Row element="button" onClick={go("weighing")} label="Weigh-ins" detail={`Wake ${d().wakeTime} · morning reminder ${d().weighReminder ? "on" : "off"}`} end={chev()} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>App</div>
      <div class="rows">
        <Row element="button" onClick={go("notifications")} label="Notifications" detail={d().notifications} end={chev()} />
        <Row element="button" onClick={go("display")} label="Display" detail={you().unit} end={chev()} />
        <Show when={d().trends.is !== "free"}><Row element="button" onClick={go("subscription")} label="jaskFit Pro" detail={trendsLine(d().trends)} end={chev()} /></Show>
        <Row element="button" onClick={go("exercises")} label="Your exercises" detail={d().exercises ? `${d().exercises} added` : "None yet"} end={chev()} />
        <Row element="button" onClick={go("foods")} label="Ingredients" detail={d().foods ? `${d().foods} saved` : "None yet"} end={chev()} />
      </div>
      <div class="lbl" style={{ "margin-top": "var(--space-2xl)" }}>Data</div>
      <div class="rows">
        <Show when={d().account.is !== "none"}><Row element="button" onClick={go("account")} label="Account" detail={d().account.waiting ? "A phone is asking to be let in" : d().account.email ?? "Not signed in"} end={chev()} /></Show>
        <Row element="button" onClick={go("data")} label="Data and backup" detail={d().kept === "claude-db" ? "Synced to your account" : "On this phone only"} end={chev()} />
        <Row quiet label="Version" meta={d().version} />
        <Show when={d().testing}><Row element="button" onClick={go("testing")} label="Testing" end={chev()} /></Show>
        <Row quiet label="Food data: AUSNUT 2023" detail="© Food Standards Australia New Zealand, CC BY" />
        <Show when={d().canUpdate}><Row element="button" class="jf-row" disabled={d().update.busy} label="App update" detail={d().update.notes ?? undefined} meta={d().update.offers} onClick={() => s.act("update")} /></Show>
      </div>
    </div>
  </Page>;
}
