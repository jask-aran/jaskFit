import { For, Show, createEffect, on } from "solid-js";
import { arrivals, swell } from "../ui/arrive";
import { Replace, Scale, Trash2 } from "lucide-solid";
import type { recipe } from "../core/food";
import { E, unit } from "../app/nav";
import { DropMenu, Ring, holdable, type MenuItem } from "../ui/food";

type Row = ReturnType<ReturnType<typeof recipe>["show"]>["ingredients"][number] & { recipe?: string | null };
// What a recipe or a cook is made of: a tap opens How much, a hold offers Swap and Remove too. recipe: how the recipe has it,
// where a cook went another way.
export default function IngredientList(p: { of: Row[]; onOpen: (id: string) => void; onSwap: (id: string) => void; onRemove: (id: string) => void }) {
  const arrive = arrivals();
  return <For each={p.of}>{(e) => {
    // Swapped, the row is the same one with another food in it.
    let row!: HTMLElement; createEffect(on(() => e.name, () => swell(row, 1.04), { defer: true }));
    const much = () => p.onOpen(e.id);
    const menu = (): MenuItem[] => [{ label: "How much", icon: <Scale />, run: much }, { label: "Swap", icon: <Replace />, run: () => p.onSwap(e.id) }, { label: "Remove", icon: <Trash2 />, danger: true, run: () => p.onRemove(e.id) }];
    return <DropMenu label={`${e.name} actions`} align="right" block items={menu} trigger={(show) =>
      <button ref={(el) => { row = el; arrive(el); }} role="button" class="pn-row kt-row in-row" aria-label={`${e.name}, ${e.amount}`} {...holdable(show, much)}><Ring m={e} />
        <span class="pn-two"><b>{e.name}</b><span class="mono">{E(e.kcal)} {unit()}<Show when={e.recipe}> · <span class="in-was">{e.recipe}</span></Show></span></span>
        <span class="kt-k"><span>{e.amount}</span><Show when={e.weighs}><span class="mono">{e.weighs}</span></Show></span></button>} />;
  }}</For>;
}
