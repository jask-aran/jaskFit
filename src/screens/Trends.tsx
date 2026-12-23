import { Paced } from "../ui/Paced";
import { Match, Show, Switch, createSignal } from "solid-js";
import { Page, Seg } from "../ui/kit";
import { range, setRange, type Range } from "../app/trends";
import { Home, type View } from "./trends/Home";
import { EnergyView, HabitsView, MacrosView, TrainingView, WeightView } from "./trends/Views";
import "../ui/trends.css";

const TITLES: Record<View, string> = { home: "Trends", weight: "Weight & goal", energy: "Energy", macros: "Macros", training: "Training", habits: "Habits" };

// Trends (design page, V2): a home with the hero timeline and one card per question, each opening its own screen.
// Every number comes from the core (src/domain) through store/derived; this file only lays them out.
export default function Trends() {
  const [view, setView] = createSignal<View>("home");
  const ranges = () => <Seg class="jf-fill" label="Range" value={range()} onChange={(v) => setRange(v as Range)} options={(["1M", "3M", "6M", "1Y"] as Range[]).map(v => ({ v, label: v }))} />;
  return <Page title={TITLES[view()]} onBack={view() === "home" ? undefined : () => setView("home")}>
    <div class="tr" data-bleed><Paced>
      <Show when={view() !== "habits" && view() !== "home"}>{ranges()}</Show>
      <Switch>
        <Match when={view() === "home"}><Home go={setView} /></Match>
        <Match when={view() === "weight"}><WeightView /></Match>
        <Match when={view() === "energy"}><EnergyView /></Match>
        <Match when={view() === "macros"}><MacrosView /></Match>
        <Match when={view() === "training"}><TrainingView /></Match>
        <Match when={view() === "habits"}><HabitsView /></Match>
      </Switch>
    </Paced></div>
  </Page>;
}
