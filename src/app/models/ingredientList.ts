import { useEditors } from "../editors";
import { state } from "../log";

export function ingredientListModel() {
  const { kitchen: { draft, setDraft } } = useEditors();
  const lib = () => ({ foods: state.foods, recipes: state.recipes, events: state.events });
  return { draft, setDraft, lib };
}
