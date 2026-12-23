import { foodEditModel } from "../app/models/foodEdit";
import { sure } from "../port";
import { numberField } from "../ui/NumberKeys";
import { HeaderButton } from "@/components/ui/header";
import { Button, Input, Field } from "@/components/ui/controls";
import { Commit } from "./Builder";
import { Show, Index } from "solid-js";
import { Camera, Trash2 } from "lucide-solid";
import { back, unit } from "../app/nav";
import type { Target } from "../machines/app";
import { LabelPhoto } from "../ui/LabelPhoto";
import { Full, NumInput } from "../ui/kit";
import type { Food } from "../domain/types";
import { LabelForm, LabelKeys, createLabelKeys } from "../ui/LabelForm";
import { AddRow, PaneName } from "../ui/kitchen";
import { type Label } from "../domain/label";
import { perLabel } from "../domain/entry";
import { Btn } from "../ui/food";

// Your own food: corrections here win over anything scanned, and a barcode maps to it for good.
export default function FoodEdit(p: { foodId?: string; found?: Food; barcode?: string; then?: Target; name0?: string; read?: { label: Label; sure: boolean; photo?: Blob }; scan?: string }) {
  const { orig, from, name, setName, brand, setBrand, barcode, setBarcode, k, l, setL, servs, setServs, saved, base, ok, per100, over, save, once, canOnce, addOnce, scanLabel, del } = foodEditModel(p);
  // A blank one starts on the energy; one with figures shows them first.
  const keys = createLabelKeys(() => l, (c) => setL(c));
  return <Full title={orig ? "Ingredient" : p.found ? "New ingredient" : "Custom ingredient"} pane class="wo kt fe" onBack={back} under={p.read?.photo ? <LabelPhoto photo={p.read.photo} /> : undefined} action={orig ? <HeaderButton label="Delete ingredient" icon={<Trash2 />} onClick={del} tabIndex={0} /> : undefined}
    keys={<LabelKeys keys={keys} />} foot={<div class="wo-foot"><Show when={p.then && !from}><Btn small disabled={!canOnce()} onClick={addOnce}>Add once{canOnce() ? ` · ${Math.round(once().kcal * k)}` : ""}</Btn></Show><Commit onClick={save} disabled={!ok()} label={p.then && !orig ? "Save and add" : "Save"} sub={ok() && !(p.then && !from) ? `${Math.round(per100().kcal)} ${unit()} per ${perLabel(base())}` : undefined} /></div>}>
    <section class="pn-sec"><Show when={!from && !p.read}><button class="kn-cook fe-scan" onClick={scanLabel}><span><Camera aria-hidden="true" /></span><b>Scan the label</b></button></Show><PaneName label="Name" value={name()} onInput={setName} />
    <Show when={p.read && !p.read.sure}><div class="fe-warn"><span class="dot warn" />Check these against the label.</div></Show>
    <Show when={saved().base !== "serving" && over() > 103}><div class="fe-warn"><span class="dot warn" />{Math.round(over())} g of protein, carbs and fat in 100 {base()}. Is this the serving column?</div></Show>
    <LabelForm value={l} keys={keys} energy={unit()} onInput={(c) => setL(c)} />
    <Show when={ok() && l.p !== undefined && l.c !== undefined && l.f !== undefined && Math.abs((l.p * 4 + l.c * 4 + l.f * 9) - (l.kcal! / k)) > Math.max(25, (l.kcal! / k) * 0.15)}>
      <div class="fe-warn"><span class="dot warn" />Macros add up to {Math.round(l.p! * 4 + l.c! * 4 + l.f! * 9)} kcal, the label says {Math.round(l.kcal! / k)}. Worth a second look.</div>
    </Show></section>
    <section class="pn-sec"><div class="lf-form">
      <Field inline label="Brand"><Input class="lf-text" value={brand()} placeholder="optional" onInput={(e) => setBrand(e.currentTarget.value)} aria-label="Brand" /></Field>
      <Field inline label="Barcode"><Input class="lf-text" {...numberField("digits")} value={barcode()} placeholder="none" onInput={(e) => setBarcode(e.currentTarget.value)} aria-label="Barcode" /></Field>
    </div></section>
    <section class="pn-sec"><span class="lbl">Other units</span>
    <Index each={servs()}>{(s, i) => <div style={{ display: "flex", gap: "var(--space-md)", "margin-top": "var(--space-md)" }}>
      <Input style={{ flex: 1 }} placeholder={base() === "serving" ? "pack" : "slice, pack…"} value={s().label} onInput={(e) => setServs((l) => l.map((x, j) => j === i ? { ...x, label: e.currentTarget.value } : x))} aria-label="Unit name" />
      <div style={{ width: "var(--size-5xl)" }}><NumInput label="Unit amount" value={s().amt} unit={base() === "serving" ? "serv" : base()} onInput={(v) => setServs((l) => l.map((x, j) => j === i ? { ...x, amt: v ?? 0 } : x))} /></div>
      <Button variant="ghost" size="icon" aria-label="Remove serving" onClick={() => setServs((l) => l.filter((_, j) => j !== i))}><Trash2 /></Button></div>}</Index>
    <AddRow onClick={() => setServs((x) => [...x, { label: "pack", amt: 0 }])}>Add a unit</AddRow></section>
  </Full>;
}
