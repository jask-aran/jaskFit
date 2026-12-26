import * as core from "../core/training";
import type { Sheet } from "../machines/app";
import { screen } from "../ui/screen";
import { Show } from "solid-js";
import { ClipboardList, Copy, Play, Plus, Trash2 } from "lucide-solid";
import { Full } from "../ui/kit";
import { Btn, DropMenu, MoreButton, type MenuItem } from "../ui/food";
import { AddRow } from "../ui/kitchen";
import { Blocks } from "./Workout";

// A template, made the way a recipe is: its name in the header, then its exercises as a workout has them, with nothing to
// tick. While it's being made the one big button adds an exercise; a saved one being changed saves; one saved as it stands starts.
export default function Template(p: Omit<Extract<Sheet, { name: "template" }>, "name">) {
  const s = screen(core.template({ name: "template", ...p })), d = () => s.data, existing = () => d().id !== null, some = () => d().blocks.length > 0, settled = () => existing() && !d().changed;
  const menu = (): MenuItem[] => existing() ? [{ label: "Duplicate", icon: <Copy />, run: () => s.act("duplicate") }, { label: "Delete template", icon: <Trash2 />, danger: true, run: () => s.act("delete") }] : [];
  const add = () => s.act("add"), save = () => s.act("save");
  return <Full title={existing() ? "Template" : "New template"} name={{ label: "Template name", value: d().name, icon: <ClipboardList aria-hidden="true" />, onInput: (text) => s.act("name", { text }) }} onBack={() => s.act("leave")} close={!existing()} pane class="wo wo-template"
    action={<Show when={menu().length}><DropMenu label="Template actions" items={menu} trigger={(o, isOpen) => <MoreButton onClick={o} open={isOpen} />} /></Show>}
    foot={<div class="wo-foot"><Show when={settled()} fallback={<Show when={existing()} fallback={<><Show when={some()}><Btn small onClick={save} disabled={!d().canSave}>Save</Btn></Show><Btn onClick={add}><Plus size={18} />Add exercise</Btn></>}>
        <Btn small onClick={add}><Plus size={18} />Add exercise</Btn><Btn onClick={save} disabled={!d().canSave}>Save</Btn></Show>}>
      <Btn onClick={() => s.act("start")} disabled={!d().canStart}><Play size={16} fill="currentColor" stroke-width={0} />Start it</Btn></Show></div>}>
    <Blocks s={s} of={d().blocks} recent={d().recent} edits><Show when={settled()}><AddRow onClick={add}>Add exercise</AddRow></Show></Blocks>
  </Full>;
}
