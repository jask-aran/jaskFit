import { Soup, BookOpen, Refrigerator, CalendarDays, TrendingUp, Plus, CookingPot, Apple, Dumbbell, Settings as Gear } from "lucide-solid";
import { DropMenu } from "./food";
import { PillBar, PillTabs, PillButton } from "./pill";
import { send, open, view, sheets } from "../ctx";

// The dock is a PillBar (ui/pill.tsx): Conduit's frosted page switcher and the plus as a pill button beside it.
// The plus is each page's own menu: on Home it opens the add overlay; elsewhere a short list of that page's actions.
const PAGES = [
  { v: "day", label: "Day", icon: CalendarDays },
  { v: "trends", label: "Trends", icon: TrendingUp },
  { v: "fridge", label: "Kitchen", icon: Refrigerator },
  { v: "workouts", label: "Workouts", icon: Dumbbell },
  { v: "settings", label: "Settings", icon: Gear },
] as const;
type Page = (typeof PAGES)[number]["v"];

const cook = () => open({ name: "cook" });
// Add food is the fastest way to log one thing: a meal in the band closest to now, with Add food already open on it.
const ADD = [
  { label: "Add food", icon: Apple, run: () => { open({ name: "meal", at: Date.now() }); open({ name: "add", target: "meal" }); } },
  { label: "Add meal", icon: Soup, run: () => open({ name: "meal", at: Date.now() }) },
  { label: "Add cook", icon: CookingPot, run: cook },
  { label: "Add recipe", icon: BookOpen, run: () => open({ name: "recipe" }) },
];
export default function Dock() {
  const page = (): Page => { const v = view(); return v === "week" || v === "month" ? "day" : v === "recipes" || v === "foods" ? "fridge" : v; };
  // The dock stays under a pushed screen (it moves with the tab page as the screen slides over), inert while covered.
  return <div class="dk-layer" inert={sheets().length ? true : undefined}>
    <PillBar label="Pages">
      <PillTabs label="Page" value={page()} onChange={(v) => send({ type: "VIEW", view: v })} onReselect={(v) => send({ type: "VIEW", view: v })} options={PAGES.map((p) => ({ value: p.v, label: p.label, icon: <p.icon /> }))} />
      <DropMenu label="Add" up items={() => ADD.map(m => ({ label: m.label, icon: <m.icon />, run: m.run }))}
        trigger={(toggle, isOpen) => <PillButton label="Add" icon={<Plus stroke-width={2.4} />} open={isOpen} button={{ "aria-expanded": isOpen, onClick: toggle }} />} />
    </PillBar>
  </div>;
}
