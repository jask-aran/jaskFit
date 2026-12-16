// Local timing diagnostic. Never reads or writes a real log.
import { performance } from "node:perf_hooks";
import { diary, energyOn } from "../src/store/derived.ts";
import { energyHistory } from "../src/domain/energy.ts";
import { DEFAULT_SETTINGS } from "../src/domain/types.ts";
import { day, localStore, meal, memoryStorage, range, weigh } from "./fixtures.mjs";

const days = 365 * 3;
const log = range(days, i => [
  weigh(i, 80 + 0.5 * Math.sin(i)), meal(i, 750, 8), meal(i, 880, 12), meal(i, 970 + i % 7 * 7, 19),
]).flat();
const disk = memoryStorage();
const store = await localStore(disk);
async function time(label, action, times = 5) {
  const samples = [];
  for (let i = 0; i < times; i++) {
    const start = performance.now();
    await action(i);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(label, "median", samples[Math.floor(times / 2)].toFixed(1), "ms", "range", samples[0].toFixed(1), "to", samples.at(-1).toFixed(1));
}
const refresh = () => { energyOn()(day(days)); diary().day(day(days)); };
console.log(days, "days,", log.length, "events. Includes local JSON encoding and derived state.");
await time("Full expenditure fit", () => energyHistory(log, DEFAULT_SETTINGS), 3);
await time("Initial import", async () => { await store.putEvents(log); refresh(); }, 1);
console.log(Buffer.byteLength(disk.getItem("cal.v1")), "bytes in the in-memory log");
await time("Append a meal", async i => { await store.putEvent(meal(days - 1, 10 + i)); refresh(); });
await time("Switch energy unit", async i => { await store.saveSettings({ unit: i % 2 === 0 ? "kJ" : "kcal" }); refresh(); });
await time("Add a weigh-in", async i => { await store.putEvent(weigh(days + i)); refresh(); });
await time("Correct a weight one month ago", async i => { await store.putEvent(weigh(days - 30, 80 + i / 10)); refresh(); });
