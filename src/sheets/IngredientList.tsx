import { For } from "solid-js";
import type { foodRow } from "../core/contract";
import { E, unit } from "../app/nav";
import { DropMenu, Ring, holdable, type MenuItem } from "../ui/food";

// What a recipe or a cook is made of, edited where it stands: − and + change an amount, a tap opens How much, a hold
// offers Remove.
export default function IngredientList(p: { of: ReturnType<typeof foodRow>[]; onOpen: (id: string) => void; onStep: (id: string, by: "more" | "less") => void; onRemove: (id: string) => void }) {
  return <For each={p.of}>{(e) => {
    const much = () => p.onOpen(e.id);
    const menu = (): MenuItem[] => [{ label: "How much", run: much }, { label: "Remove", danger: true, run: () => p.onRemove(e.id) }];
    return <DropMenu label={`${e.name} actions`} align="right" block items={menu} trigger={(show) => <div class="pn-row kt-row in-row">
      <button role="button" class="in-name" aria-label={`${e.name}, ${e.amount}`} {...holdable(show, much)}><Ring m={e} /><span class="pn-two"><b>{e.name}</b><span class="mono">{E(e.kcal)} {unit()}</span></span></button>
      <span class="in-amt"><button aria-label={`Less ${e.name}`} onClick={() => p.onStep(e.id, "less")}>−</button><button class="in-n" tabIndex={-1} aria-hidden="true" onClick={much}>{e.amount}</button><button aria-label={`More ${e.name}`} onClick={() => p.onStep(e.id, "more")}>+</button></span></div>} />;
  }}</For>;
}
