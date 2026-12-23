import * as core from "../core/food";
import { screen } from "../ui/screen";
import { numberField } from "../ui/NumberKeys";
import { HeaderButton } from "@/components/ui/header";
import { Button, Input, Field } from "@/components/ui/controls";
import { Commit } from "./Builder";
import { Show, Index } from "solid-js";
import { Camera, Trash2 } from "lucide-solid";
import { back, E, unit } from "../app/nav";
import type { Target } from "../machines/app";
import { LabelPhoto } from "../ui/LabelPhoto";
import { Full, NumInput } from "../ui/kit";
import type { Food } from "../domain/types";
import { LabelForm, LabelKeys, createLabelKeys } from "../ui/LabelForm";
import { AddRow, PaneName } from "../ui/kitchen";
import type { Label } from "../domain/label";
import { perLabel } from "../domain/entry";
import { Btn } from "../ui/food";

// Your own food: corrections here win over anything scanned, and a barcode maps to it for good.
export default function FoodEdit(p: { foodId?: string; found?: Food; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob }; scan?: string }) {
  const s = screen(core.food({ name: "food", ...p })), d = () => s.data, orig = () => d().id !== null, base = () => d().base;
  const label = () => d().label as Label, setL = (c: Partial<Label>) => s.act("label", Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? null])));
  const servings = (list: { label: string; amt: number }[]) => s.act("servings", { list }), servs = () => d().servings.map(({ label, amt }) => ({ label, amt }));
  // A blank one starts on the energy; one with figures shows them first.
  const keys = createLabelKeys(label, setL);
  return <Full title={orig() ? "Ingredient" : p.found ? "New ingredient" : "Custom ingredient"} pane class="wo kt fe" onBack={back} under={p.read?.photo ? <LabelPhoto photo={p.read.photo} /> : undefined} action={orig() ? <HeaderButton label="Delete ingredient" icon={<Trash2 />} onClick={() => s.act("delete")} tabIndex={0} /> : undefined}
    keys={<LabelKeys keys={keys} />} foot={<div class="wo-foot"><Show when={d().once}>{(once) => <Btn small disabled={!once().allowed} onClick={() => s.act("addOnce")}>Add once{once().allowed ? ` · ${E(once().kcal)}` : ""}</Btn>}</Show><Commit onClick={() => s.act("save")} disabled={!d().valid} label={d().adds ? "Save and add" : "Save"} sub={d().valid && !d().once ? `${E(d().per100.kcal)} ${unit()} per ${perLabel(base())}` : undefined} /></div>}>
    <section class="pn-sec"><Show when={!d().saved && !d().fromLabel}><button class="kn-cook fe-scan" onClick={() => s.act("scanLabel")}><span><Camera aria-hidden="true" /></span><b>Scan the label</b></button></Show><PaneName label="Name" value={d().name} onInput={(name) => s.act("set", { name })} />
    <Show when={d().fromLabel && !d().fromLabel!.sure}><div class="fe-warn"><span class="dot warn" />Check these against the label.</div></Show>
    <Show when={d().over !== null}><div class="fe-warn"><span class="dot warn" />{Math.round(d().over!)} g of protein, carbs and fat in 100 {base()}. Is this the serving column?</div></Show>
    <LabelForm value={label()} keys={keys} energy={d().energyIn} onInput={setL} />
    <Show when={d().disagree}>{(x) =>
      <div class="fe-warn"><span class="dot warn" />Macros add up to {Math.round(x().macros)} kcal, the label says {Math.round(x().says)}. Worth a second look.</div>}
    </Show></section>
    <section class="pn-sec"><div class="lf-form">
      <Field inline label="Brand"><Input class="lf-text" value={d().brand} placeholder="optional" onInput={(e) => s.act("set", { brand: e.currentTarget.value })} aria-label="Brand" /></Field>
      <Field inline label="Barcode"><Input class="lf-text" {...numberField("digits")} value={d().barcode} placeholder="none" onInput={(e) => s.act("set", { barcode: e.currentTarget.value })} aria-label="Barcode" /></Field>
    </div></section>
    <section class="pn-sec"><span class="lbl">Other units</span>
    <Index each={d().servings}>{(u, i) => <div style={{ display: "flex", gap: "var(--space-md)", "margin-top": "var(--space-md)" }}>
      <Input style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "slice, pack…"} value={u().label} onInput={(e) => servings(servs().map((x, j) => j === i ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "var(--size-5xl)" }}><NumInput label="Unit amount" value={u().amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => servings(servs().map((x, j) => j === i ? { ...x, amt: v ?? 0 } : x))} /></div>
      <Button variant="ghost" size="icon" aria-label="Remove serving" onClick={() => servings(servs().filter((_, j) => j !== i))}><Trash2 /></Button></div>}</Index>
    <AddRow onClick={() => servings([...servs(), { label: "pack", amt: 0 }])}>Add a unit</AddRow></section>
  </Full>;
}
