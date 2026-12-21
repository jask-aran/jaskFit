import { Match, Switch, createSignal } from "solid-js";
import { ChevronLeft } from "lucide-solid";
import { Page, Seg } from "../ui/kit";
import { range, setRange, type Range } from "./trends/data";
import { Home, type View } from "./trends/Home";
import { EnergyView, HabitsView, MacrosView, TrainingView, WeightView } from "./trends/Views";
import "../ui/trends.css";

const TITLES: Record<View, string> = { home: "Trends", weight: "Weight & goal", energy: "Energy", macros: "Macros", training: "Training", habits: "Habits" };

// Trends (design page, V2): a home with the hero timeline and one card per question, each opening its own screen.
// Every number comes from the core (src/domain) through store/derived; this file only lays them out.
export default function Trends() {
  const [view, setView] = createSignal<View>("home");
  return <Page title={TITLES[view()]} right={view() === "home" ? undefined : <button class="tr-back" onClick={() => setView("home")}><ChevronLeft size={18} />Trends</button>}>
    <div class="tr">
      <Switch>
        <Match when={view() === "home"}><Home go={setView} /></Match>
        <Match when={view() === "weight"}><WeightView /></Match>
        <Match when={view() === "energy"}><EnergyView /></Match>
        <Match when={view() === "macros"}><MacrosView /></Match>
        <Match when={view() === "training"}><TrainingView /></Match>
        <Match when={view() === "habits"}><HabitsView /></Match>
      </Switch>
      <Seg class="jf-fill" label="Range" value={range()} onChange={(v) => setRange(v as Range)} options={(["1M", "3M", "6M", "1Y"] as Range[]).map(v => ({ v, label: v }))} />
    </div>
  </Page>;
}
