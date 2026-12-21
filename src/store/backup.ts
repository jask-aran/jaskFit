import { readBackup } from "../domain/codec";
import { savedLog, transact } from "./session";

export function exportData() {
  const { settings, events, foods, recipes, presets, exercises } = savedLog();
  return JSON.stringify({ version: 1, settings, events, foods, recipes, presets, ...(exercises?.length ? { exercises } : {}) }, null, 1);
}
export async function importData(value: unknown) {
  const backup = structuredClone(value);
  return transact(current => {
    const changes = readBackup(backup, current.settings);
    const result = { events: changes.events?.length ?? 0, foods: changes.foods?.length ?? 0, recipes: changes.recipes?.length ?? 0 };
    return { changes, result };
  }, true);
}
