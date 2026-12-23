import { Apple, BookOpen, CookingPot, Dumbbell, Plus, Scale, ScanBarcode, Target } from "lucide-solid";
import { Dynamic } from "solid-js/web";
import type { bar } from "../core/bar";
import type { MenuItem } from "./food";

type Row = ReturnType<ReturnType<typeof bar>["show"]>["plus"][number];
const ICONS: Record<Row["icon"], typeof Plus> = { food: Apple, scan: ScanBarcode, weigh: Scale, workout: Dumbbell, cook: CookingPot, add: Plus, goal: Target, recipe: BookOpen };
/** The plus menu's rows as this UI draws them; what they are comes from the core's bar. */
export const plusItems = (rows: Row[], run: (label: string) => void): MenuItem[] => rows.map(a => ({ label: a.label, detail: a.detail ?? undefined, icon: <Dynamic component={ICONS[a.icon]} />, run: () => run(a.label) }));
