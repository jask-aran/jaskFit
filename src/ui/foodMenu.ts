import { open } from "../app/nav";
import type { MenuItem } from "./food";

/** What a logged food offers when it's held. One from a pot goes back into it, and the pot is a tap away. */
export const foodMenu = (e: { fromPot: { id: string; there: boolean } | null }, much: () => void, out: () => void): MenuItem[] =>
  [{ label: "How much", run: much }, ...(e.fromPot?.there ? [{ label: "See the pot", run: () => open({ name: "eatCook", cookId: e.fromPot!.id }) }, { label: "Put back in the fridge", run: out }] : [{ label: "Remove", danger: true, run: out }])];
