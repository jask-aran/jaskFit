import { createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { state } from "../log";
import { back, open, replace } from "../nav";
import { haptic, reportSaveError, sure, toast } from "../../port";
import { deletePreset, putPreset } from "../../store/store";
import { exerciseOrder, planFromPreset, presetOfPlan } from "../../domain/training";
import { sameName } from "../../domain/exercises";
import { sameJson } from "../../domain/parse";
import { uid } from "../../domain/id";
import type { Preset } from "../../domain/types";
import { draftOf, dropDraft, nameDraft, openDraft } from "../draftWorkout";
import { planOf } from "../plan";
import { begin } from "../start";
import { twoPart } from "../names";
import { workoutModel } from "./workout";

export type TemplateDraft = Pick<Preset, "name" | "exercises">;
/** A template, made or changed the way a recipe is: named in its header, saved when you say so, and closed without saving
    it says so and can come back. */
export function templateModel(p: { templateId?: string; start?: TemplateDraft }) {
  const opened = untrack(() => state.presets.find(x => x.id === p.templateId)), id = opened?.id ?? uid(), key = `template-${uid()}`, from = p.start ?? opened;
  // Laid out once, however often what opens the page runs.
  untrack(() => openDraft(key, from?.name ?? "", from ? planFromPreset({ ...from, id }) : { ex: [], rows: {}, rest: {} }));
  onCleanup(() => untrack(() => dropDraft(key)));
  const [existing, setExisting] = createSignal(opened), [busy, setBusy] = createSignal(false);
  const edit = workoutModel({ workoutId: key }), name = () => draftOf(key)?.name ?? "";
  const now = createMemo((): TemplateDraft => { const w = draftOf(key); return { name: name(), exercises: w ? presetOfPlan(w, planOf(key)) : [] }; });
  const some = () => { const w = draftOf(key); return !!w && exerciseOrder(w, planOf(key)).length > 0; };
  // Unnamed, it goes by its first exercises, as a recipe goes by what's in it.
  const called = () => name().trim() || [...new Set(now().exercises.map(e => twoPart(e.name).move))].slice(0, 2).join(" and ");
  const is = (x: TemplateDraft) => ({ name: x.name, exercises: x.exercises.map(e => ({ name: e.name, rest: e.rest ?? null, sets: e.sets.map(s => ({ ...s })) })) });
  const changed = () => { const o = existing(); return !o || !sameJson(is(o), is({ ...now(), name: called() })); };
  const ok = () => !busy() && now().exercises.length > 0;
  const save = async () => {
    if (!ok()) return;
    // Another with this name keeps it, and this one takes a number: saving never replaces a template you didn't open.
    const others = state.presets.filter(x => x.id !== id).map(x => x.name), want = called(); let as = want; for (let n = 2; others.some(x => sameName(x, as)); n++) as = `${want} ${n}`;
    const old = existing(), next: Preset = { ...old, id, name: as, exercises: now().exercises };
    setBusy(true);
    try { await putPreset(next); haptic("confirm"); setExisting(next); nameDraft(key, as); if (!old) replace({ name: "template", templateId: id }); } catch (e) { reportSaveError(e); } finally { setBusy(false); }
  };
  const leave = () => {
    const kept = now(), lost = some() && changed();
    back();
    if (lost) toast(existing() ? "Changes not saved" : "Template not saved", () => open({ name: "template", templateId: existing()?.id, start: kept }));
  };
  const start = () => { const t = existing(); if (t && !changed()) { haptic("confirm"); back(); begin(t); } };
  const duplicate = () => replace({ name: "template", start: { name: `${called()} copy`, exercises: now().exercises } });
  const drop = async () => { const t = existing(); if (t && await sure(`Delete the ${t.name} template?`, "Delete")) deletePreset(t.id).then(() => { back(); toast(`Deleted ${t.name}`, () => putPreset(t)); }).catch(reportSaveError); };
  return { key, edit, existing, name, rename: (text: string) => nameDraft(key, text), some, changed, ok, save, leave, start, duplicate, drop };
}
