import { Paced } from "../ui/Paced";
import { Match, Show, Switch } from "solid-js";
import * as core from "../core/trends";
import { Page, Seg } from "../ui/kit";
import { open } from "../app/nav";
import { screen } from "../ui/screen";
import { Home, RANGES, type View } from "./trends/Home";
import { EnergyView, HabitsView, MacrosView, TrainingView, WeightView } from "./trends/Views";
import { Subscribe } from "../sheets/Subscribe";
import "../ui/trends.css";

const TITLES: Record<View, string> = { home: "Trends", weight: "Weight & goal", energy: "Energy", macros: "Macros", training: "Training", habits: "Habits" };

// Trends (design page, V2): a home with the hero timeline and one card per question, each opening its own screen.
// Every number comes from the core; this file only lays them out.
export default function Trends() {
  const s = screen(core.trendsAt()), view = () => s.data.part, go = (to: View) => s.act("go", { to });
  const range = () => <Seg class="jf-fill" label="Range" value={s.data.range} onChange={(to) => s.act("range", { to })} options={[...RANGES]} />;
  const badge = () => <Show when={s.data.badge}>{(b) => <button class="pro-badge" data-pro={b().pro ? "" : undefined} data-soon={!b().pro && b().days! <= 3 ? "" : undefined} onClick={() => open({ name: "settingsPart", part: "subscription" })}>{b().pro ? "Pro" : `${b().days} ${b().days === 1 ? "day" : "days"} left`}</button>}</Show>;
  return <Page pro={false} right={badge()} title={s.data.locked ? "Trends" : TITLES[view()]} onBack={s.data.locked || view() === "home" ? undefined : () => go("home")}>
    <Show when={!s.data.locked} fallback={<div class="full-pane pn-tab"><Subscribe /></div>}><div class="tr" data-bleed><Paced>
      <Show when={view() !== "habits" && view() !== "home"}>{range()}</Show>
      <Switch>
        <Match when={view() === "home"}><Home go={go} range={range} /></Match>
        <Match when={view() === "weight"}><WeightView /></Match>
        <Match when={view() === "energy"}><EnergyView /></Match>
        <Match when={view() === "macros"}><MacrosView /></Match>
        <Match when={view() === "training"}><TrainingView /></Match>
        <Match when={view() === "habits"}><HabitsView /></Match>
      </Switch>
    </Paced></div></Show>
  </Page>;
}
