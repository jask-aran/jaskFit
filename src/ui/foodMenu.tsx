import { Refrigerator, Scale, Trash2, CookingPot } from "lucide-solid";
import { open } from "../app/nav";
import type { MenuItem } from "./food";

/** What a logged food offers when it's held. One from a pot goes back into it, and the pot is a tap away. */
export const foodMenu = (e: { fromPot: { id: string; there: boolean } | null }, much: () => void, out: () => void): MenuItem[] =>
  [{ label: "How much", icon: <Scale />, run: much }, ...(e.fromPot?.there ? [{ label: "See the pot", icon: <CookingPot />, run: () => open({ name: "eatCook", cookId: e.fromPot!.id }) }, { label: "Put back in the fridge", icon: <Refrigerator />, run: out }] : [{ label: "Remove", icon: <Trash2 />, danger: true, run: out }])];
