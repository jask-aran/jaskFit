import { ChevronLeft, ChevronRight } from "lucide-solid";
import { Show } from "solid-js";
import { send, today } from "../app/nav";
import { Seg } from "./kit";

export function FoodLogPeriod(p: { value: "week" | "month" }) {
  return <Seg label="Food log period" value={p.value} onChange={(v) => send({ type: "VIEW", view: v })}
    options={[{ v: "week", label: "Week" }, { v: "month", label: "Month" }]} />;
}

export function AnalysisPeriod(p: { value: "week" | "month"; label: string; current: boolean; go: (n: -1 | 1) => void }) {
  return <div class="analysis-period">
    <div class="analysis-date">
      <button aria-label={`Previous ${p.value}`} onClick={() => p.go(-1)}><ChevronLeft /></button>
      <b>{p.label}</b>
      <button aria-label={`Next ${p.value}`} onClick={() => p.go(1)}><ChevronRight /></button>
    </div>
    <Show when={!p.current}><button class="pg-today lbl" onClick={() => send({ type: "DATE", date: today() })}>Today</button></Show>
  </div>;
}

