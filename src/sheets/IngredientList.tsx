import { ingredientListModel } from "../app/models/ingredientList";
import { haptic } from "../port";
import { For } from "solid-js";
import { macrosOf } from "../domain/entry";
import { amountText, stepped } from "../domain/amount";
import type { Entry } from "../domain/types";
import { E, open, unit } from "../app/nav";
import { DropMenu, Ring, holdable, type MenuItem } from "../ui/food";

// What a recipe or a cook is made of, edited where it stands: − and + change an amount, a tap opens How much, a hold
// offers Remove.
export default function IngredientList() {
  const { draft, setDraft, lib } = ingredientListModel();
  return <For each={draft.ingredients}>{(e) => {
    const much = () => open({ name: "amount", entry: e, target: "cook", editing: true });
    const step = (dir: 1 | -1) => { haptic("select"); setDraft("ingredients", x => x.id === e.id, "amt", stepped(e, lib(), dir)); };
    const menu = (): MenuItem[] => [{ label: "How much", run: much }, { label: "Remove", danger: true, run: () => setDraft("ingredients", (l: Entry[]) => l.filter(x => x.id !== e.id)) }];
    return <DropMenu label={`${e.name} actions`} align="right" block items={menu} trigger={(show) => <div class="pn-row kt-row in-row">
      <button role="button" class="in-name" aria-label={`${e.name}, ${amountText(e, lib())}`} {...holdable(show, much)}><Ring m={macrosOf(e)} /><span class="pn-two"><b>{e.name}</b><span class="mono">{E(macrosOf(e).kcal)} {unit()}</span></span></button>
      <span class="in-amt"><button aria-label={`Less ${e.name}`} onClick={() => step(-1)}>−</button><button class="in-n" tabIndex={-1} aria-hidden="true" onClick={much}>{amountText(e, lib())}</button><button aria-label={`More ${e.name}`} onClick={() => step(1)}>+</button></span></div>} />;
  }}</For>;
}
