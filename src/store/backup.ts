import { readBackup } from "../domain/codec";
import { savedLog, transact } from "./session";

export function exportData() {
  const { settings, events, foods, recipes } = savedLog();
  return JSON.stringify({ version: 1, settings, events, foods, recipes }, null, 1);
}
export function importData(value: unknown) {
  return transact(current => {
    const changes = readBackup(value, current.settings);
    const result = { events: changes.events?.length ?? 0, foods: changes.foods?.length ?? 0, recipes: changes.recipes?.length ?? 0 };
    return { changes, result };
  }, true);
}
