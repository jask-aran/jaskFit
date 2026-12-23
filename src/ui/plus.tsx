import { Apple, BookOpen, CookingPot, Dumbbell, Plus, Scale, ScanBarcode, Target } from "lucide-solid";
import { Dynamic } from "solid-js/web";
import { plusActions, type PlusIcon } from "../app/models/plus";
import type { MenuItem } from "./food";

const ICONS: Record<PlusIcon, typeof Plus> = { food: Apple, scan: ScanBarcode, weigh: Scale, workout: Dumbbell, cook: CookingPot, add: Plus, goal: Target, recipe: BookOpen };
/** The plus menu's rows as this UI draws them; what they are comes from app/models/plus.ts. */
export const plusItems = (): MenuItem[] => plusActions().map(a => ({ ...a, icon: <Dynamic component={ICONS[a.icon]} /> }));
