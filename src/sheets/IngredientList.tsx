import { For, Show } from "solid-js";
import type { recipe } from "../core/food";
import { E, unit } from "../app/nav";
import { DropMenu, Ring, holdable, type MenuItem } from "../ui/food";

type Row = ReturnType<ReturnType<typeof recipe>["show"]>["ingredients"][number];
// What a recipe or a cook is made of: a tap opens How much, a hold offers Remove.
export default function IngredientList(p: { of: Row[]; onOpen: (id: string) => void; onRemove: (id: string) => void }) {
  return <For each={p.of}>{(e) => {
    const much = () => p.onOpen(e.id);
    const menu = (): MenuItem[] => [{ label: "How much", run: much }, { label: "Remove", danger: true, run: () => p.onRemove(e.id) }];
    return <DropMenu label={`${e.name} actions`} align="right" block items={menu} trigger={(show) =>
      <button role="button" class="pn-row kt-row in-row" aria-label={`${e.name}, ${e.amount}`} {...holdable(show, much)}><Ring m={e} />
        <span class="pn-two"><b>{e.name}</b><span class="mono">{E(e.kcal)} {unit()}</span></span>
        <span class="kt-k"><span>{e.amount}</span><Show when={e.weighs}><span class="mono">{e.weighs}</span></Show></span></button>} />;
  }}</For>;
}
