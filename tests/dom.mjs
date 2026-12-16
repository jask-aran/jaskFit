import { runChrome } from "./chrome.mjs";

async function ready() {
  const until = (test, description) => new Promise((resolve, reject) => {
    let observer, timeout;
    const finish = () => { observer?.disconnect(); clearTimeout(timeout); };
    const check = () => {
      try {
        const result = test();
        if (result) { finish(); resolve(result); }
      } catch (e) { finish(); reject(e); }
    };
    observer = new MutationObserver(check);
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    timeout = setTimeout(() => {
      finish();
      reject(new Error("Waiting for " + description + " in " + document.body.innerText.slice(-500)));
    }, 4000);
    check();
  });
  await until(() => document.querySelector(".dayscreen"), "Home");
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const top = () => [...document.querySelectorAll(".sheet-host:not([data-leaving])")].at(-1) ?? document;
  const byLabel = name => top().querySelector('[aria-label="' + name + '"]');
  const click = el => { assert(el && !el.disabled, "Missing or disabled " + el?.outerHTML?.slice(0, 120) + " in " + (top().innerText ?? document.body.innerText).slice(0, 360)); el.click(); };
  const type = (name, value) => {
    const el = byLabel(name);
    assert(el, "No input " + name);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const button = text => [...top().querySelectorAll("button")].find(el => el.textContent.trim().startsWith(text));
  const sheet = name => until(() => byLabel(name), name);
  const home = () => until(() => top() === document && byLabel("Home"), "no open sheets");
  const log = () => JSON.parse(localStorage.getItem("cal.v1"));
  const events = kind => Object.values(log().root).flatMap(d => d.events ?? []).filter(e => e.kind === kind);
  const open = sheet => window.__app.send({ type: "OPEN", sheet });
  window.fixture = { assert, until, top, byLabel, click, type, button, sheet, home, log, events, open };
  return { title: document.title, top: top().querySelector("[role=dialog]")?.ariaLabel, origin: location.origin };
}

async function onboard() {
  const { assert, type, click, button, sheet, home, log, events } = fixture;
  await sheet("About you");
  type("Weight", "81.2");
  const next = button("Next");
  click(next);
  next.click();
  await sheet("New goal");
  assert(events("weigh").length === 1, "Expected one onboarding weight");
  click(button("Set my intake"));
  type("Daily intake", "2250");
  const start = button("Start this goal");
  click(start);
  start.click();
  await home();
  assert(log().root.settings.onboarded, "Missing onboarding state");
  assert(log().root.goals.list[0].kcal === 2250, "Wrong goal budget");
  assert(events("weigh").length === 1, "Goal duplicated the weight");
  return "Saved a fixed goal and a single measurement";
}

async function meals() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, events } = fixture;
  click(byLabel("Add to Lunch"));
  await sheet("Add meal");
  click(top().querySelector(".it-add"));
  await sheet("Add food");
  click(button("Quick add"));
  type("Quick add name", "Lunch fixture");
  type("Quick add Energy", "520");
  click(button("Add 520"));
  click(await until(() => button("Done"), "Done after quick add"));
  await sheet("Add meal");
  const commit = button("Log meal");
  click(commit);
  commit.click();
  await home();
  assert(events("meal").length === 1, "Expected one saved meal");
  const initial = events("meal")[0];
  assert(initial.items[0].per.kcal === 520, "Quick add calories lost");
  click(document.querySelector(".dl-row"));
  await sheet("Meal");
  type("Lunch fixture amount", "0");
  assert(button("Save meal").disabled, "Clearing an amount could delete a meal");
  type("Lunch fixture amount", "0.5");
  click(button("Save meal"));
  window.__app.send({ type: "BACK" });
  window.__app.send({ type: "OPEN", sheet: { name: "weigh" } });
  // The commit can wait for an origin-wide Web Lock. Observe its
  // consequence instead of assuming a single task is enough.
  await until(() => document.querySelector(".bd-big")?.textContent.trim() === "260", "260 kcal on Day");
  assert(byLabel("Weight in kg"), "A late save closed a new editor");
  click(byLabel("Back"));
  await home();
  const edited = events("meal")[0];
  assert(events("meal").length === 1 && initial.id === edited.id, "Edit made a new record");
  assert(edited.items[0].amt === 0.5, "Edit was not saved");
  return "Logged a 520 kcal meal, edited it to half and checked the 260 kcal day total";
}

async function staleEdit() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, events, log } = fixture;
  click(document.querySelector(".dl-row"));
  await sheet("Meal");
  type("Lunch fixture amount", "0.75");
  const fromAnotherTab = log();
  const saved = Object.values(fromAnotherTab.root).flatMap(doc => doc.events ?? []).find(e => e.kind === "meal");
  saved.items[0].amt = 0.25;
  const newValue = JSON.stringify(fromAnotherTab);
  localStorage.setItem("cal.v1", newValue);
  window.dispatchEvent(new StorageEvent("storage", { key: "cal.v1", newValue }));
  click(button("Save meal"));
  await until(() => document.body.innerText.includes("meal has changed"), "edit conflict notice");
  assert(top() !== document && byLabel("Lunch fixture amount").value === "0.75", "Conflict lost the draft");
  assert(events("meal")[0].items[0].amt === 0.25, "Old draft overwrote the other tab");
  click(byLabel("Back"));
  await home();
  await until(() => document.querySelector(".bd-big")?.textContent.trim() === "130", "130 kcal after external edit");
  return "Simulated a storage event from a second tab. The open draft and newer saved meal both survived";
}

async function competingSave() {
  const { assert, until, byLabel, type, click, button, sheet, home, events, log } = fixture;
  click(document.querySelector(".dl-row"));
  await sheet("Meal");
  type("Lunch fixture amount", "0.75");
  await navigator.locks.request("cal.v1", async () => {
    click(button("Save meal"));
    await new Promise(resolve => setTimeout(resolve, 0));
    const { pending } = await navigator.locks.query();
    assert(pending.some(lock => lock.name === "cal.v1"), "Write bypassed the held Web Lock");
    const other = log();
    Object.values(other.root).flatMap(doc => doc.events ?? []).find(e => e.kind === "meal").items[0].amt = 0.5;
    const newValue = JSON.stringify(other);
    localStorage.setItem("cal.v1", newValue);
    window.dispatchEvent(new StorageEvent("storage", { key: "cal.v1", newValue }));
  });
  await until(() => document.body.innerText.includes("Data changed in another tab"), "queued save conflict");
  assert(events("meal")[0].items[0].amt === 0.5, "Queued write overwrote a newer save");
  click(byLabel("Back"));
  await home();
  return "Held the Web Lock, applied a competing update and verified queued writes recheck the original log";
}

async function repeatBand() {
  const { assert, until, byLabel, click, events, sheet, home } = fixture;
  click(byLabel("Next day"));
  const repeat = await until(() => document.querySelector(".dl-again"), "Repeat yesterday's lunch");
  click(repeat);
  repeat.click();
  const row = await until(() => document.querySelector(".dl-row"), "Repeated meal");
  assert(events("meal").length === 2, "Two taps repeated the same lunch twice");
  click(row);
  await sheet("Meal");
  assert(byLabel("Lunch fixture amount").value === "0.5", "Again changed the saved portion");
  click(byLabel("Delete meal"));
  await home();
  assert(events("meal").length === 1, "Deleting the repeat affected the original");
  click(byLabel("Previous day"));
  await until(() => document.querySelector(".dl-row"), "Original lunch");
  return "Double-tapped Again and removed the copy without changing the original meal";
}

async function goals() {
  const { assert, byLabel, type, click, button, sheet, home, log, events, open } = fixture;
  open({ name: "goals" });
  await sheet("New goal");
  assert(byLabel("Daily intake").value === "2250", "Existing fixed budget was lost");
  type("Daily intake", "");
  assert(button("Start this goal").disabled, "Empty intake accepted as a budget");
  click(button("Weight by date"));
  type("Current weight", "0");
  assert(button("Start this goal").disabled, "Invalid current weight accepted");
  type("Current weight", "81.2");
  type("Target weight", "");
  assert(button("Start this goal").disabled, "Cleared target became a holding goal");
  type("Target weight", "76");
  const by = new Date(log().root.goals.list[0].from + "T00:00:00Z");
  by.setUTCDate(by.getUTCDate() + 90);
  const date = by.toISOString().slice(0, 10);
  const control = byLabel("Target date");
  control.value = date;
  control.dispatchEvent(new Event("change", { bubbles: true }));
  type("Target weight", "77");
  assert(control.value === date, "Changing a weight shifted the chosen date");
  click(button("Start this goal"));
  await home();
  const saved = log().root.goals.list;
  assert(saved.length === 1 && saved[0].targetDate === date, "Missing or duplicate dated goal");
  assert(events("weigh").length === 1, "Editing a goal fabricated a weight");
  open({ name: "goals" });
  await sheet("New goal");
  assert(byLabel("Target date").value === date, "Reopening the editor recalculated the deadline");
  type("Pace, % of body weight per week", "1");
  assert(byLabel("Target date").value !== date, "Slider did not take control of the schedule");
  click(byLabel("Back"));
  await home();
  assert(log().root.goals.list[0].targetDate === date, "Discarded draft changed the saved goal");
  return "Selected and reopened an exact deadline, then discarded a pace change without altering the saved goal";
}

async function recipes() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, log, events, open } = fixture;
  open({ name: "recipe" });
  await sheet("Add recipe");
  type("Recipe name", "Porridge");
  click(top().querySelector(".it-add"));
  await sheet("Add ingredient");
  type("Search", "Rolled oats");
  click(button("Rolled oats, dry"));
  click(await until(() => button("Done"), "Done after adding oats"));
  await sheet("Add recipe");
  type("Expected yield grams", "400");
  type("Serves", "2");
  const create = button("Add recipe");
  click(create);
  create.click();
  await home();
  assert(Object.keys(log().recipes).length === 1, "Duplicate recipe");
  const r = Object.values(log().recipes)[0];
  assert(r.ingredients[0].per.kcal === 379 && r.serves === 2, "Incorrect recipe");
  open({ name: "recipe", recipeId: r.id });
  await sheet("Recipe");
  click(button("Cook it now"));
  await sheet("New cook");
  assert(byLabel("Cook name").value === "Porridge", "Lost recipe on Cook it now");
  type("Cooked weight", "400");
  type("Eat now grams", "100");
  const finish = top().querySelector(".commit");
  click(finish);
  finish.click();
  await home();
  assert(events("cook").length === 1, "Duplicate cook");
  const cook = events("cook")[0];
  const portion = events("meal").flatMap(m => m.items).find(e => e.src.id === cook.id);
  assert(cook.cookedG === 400 && portion.amt === 100, "Pot/meal save failed");
  assert(portion.per.kcal === 94.75, "Incorrect cooked portion");
  open({ name: "reconcile", cookId: cook.id });
  await sheet("Weigh what's left");
  type("Actually left", "275.5");
  click(button("Some of each"));
  assert(top().querySelector(".commit").disabled, "Unfilled split counted as a discard");
  type("Ate grams", "25");
  assert(top().querySelector(".commit").disabled, "Split exceeded the missing amount");
  type("Ate grams", "12");
  assert(!top().querySelector(".commit").disabled, "Valid split was blocked");
  click(button("Threw out"));
  click(top().querySelector(".commit"));
  await home();
  assert(events("discard")[0]?.g === 24.5, "Expected a 24.5 g discard");
  return "Created a recipe, cooked 400 g, ate 100 g and reconciled 24.5 g of waste";
}

async function unitConversions() {
  const { assert, byLabel, type, click, button, sheet, top, home, events, open } = fixture;
  open({ name: "meal" });
  await sheet("Add meal");
  click(top().querySelector(".it-add"));
  await sheet("Add food");
  const template = [...top().querySelectorAll("button")].find(el =>
    el.textContent.includes("Porridge") && el.textContent.includes("Recipe ·"));
  click(template);
  click(button("Done"));
  await sheet("Add meal");
  const quantity = () => Number(byLabel("Porridge amount").value);
  assert(quantity() === 1, "Expected one serving");
  type("Porridge amount", "0.75");
  for (const n of [150, 37.5, 0.75]) {
    click(byLabel("Porridge unit"));
    assert(quantity() === n, "Unit switch changed the amount, expected " + n + ", got " + quantity());
  }
  click(byLabel("Back"));
  await home();
  assert(events("meal").length === 2, "Discarded quantity draft was logged");
  return "Converted 0.75 serving to 150 g to 37.5% and back without loss";
}

async function cookForMeal() {
  const { assert, byLabel, type, click, button, sheet, top, home, events, until, open } = fixture;
  open({ name: "meal" });
  await sheet("Add meal");
  click(button("Cook something"));
  await sheet("New cook");
  click(button("Porridge"));
  type("Cook name", "Meal prep");
  type("Cooked weight", "300");
  type("Eat now grams", "75");
  click(top().querySelector(".commit"));
  await sheet("Add meal");
  const cook = events("cook").find(c => c.name === "Meal prep");
  assert(cook && byLabel("Meal prep amount").value === "75", "Lost portion in the parent draft");
  assert(events("meal").length === 2, "Draft portion already logged");
  click(byLabel("Back"));
  await home();
  click(byLabel("Fridge"));
  const card = await until(() => [...document.querySelectorAll(".kt-item")].find(row =>
    row.innerText.includes("Meal prep")), "Cooked pot in Fridge");
  assert(card.innerText.includes("300 / 300 g left"), "Cancelled meal deducted fridge inventory");
  const discard = [...card.querySelectorAll("button")].find(b => b.textContent.includes("Threw out"));
  click(discard);
  discard.click();
  await until(() => !card.isConnected, "Empty pot to leave Fridge");
  const waste = events("discard").filter(d => d.cookId === cook.id);
  assert(waste.length === 1 && waste[0].g === 300, "Double tap lost or duplicated waste");
  click(byLabel("Home"));
  await until(() => document.querySelector(".dayscreen"), "Day after checking Fridge");
  return "Cancelled a meal draft, kept all 300 g in the pot and verified double-tapping discard saved once";
}

async function weigh() {
  const { assert, until, byLabel, click, type, sheet, home, top, events } = fixture;
  click(byLabel("Previous day"));
  click(byLabel("Weight"));
  await sheet("Weight in kg");
  assert(!byLabel("Weight in kg").value && top().querySelector(".commit").disabled, "A hint counted as a measurement");
  click(byLabel("Back"));
  await home();
  click(byLabel("Next day"));
  click(byLabel("Weight"));
  await sheet("Weight in kg");
  assert(byLabel("Weight in kg").value === "81.2", "Previously observed weight lost");
  type("Weight in kg", "81.3");
  click(byLabel("Add progress photo"));
  const input = byLabel("Choose from gallery").querySelector("input");
  const files = new DataTransfer();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  files.items.add(new File([blob], "fixture.png", { type: blob.type }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => top().querySelector("img[alt='Progress photo']"), "Draft photo");
  click(top().querySelector(".commit"));
  await home();
  const w = events("weigh")[0];
  assert(w.kg === 81.3 && w.photos[0].startsWith("local-photo:"), "Missing local photo ref");
  return "Attached a synthetic 1×1 PNG to a corrected weigh-in";
}

async function training() {
  const { assert, events } = fixture;
  const api = window.jaskFit, w = api.workouts;
  const at = new Date(2026, 4, 1, 8).getTime(), day = "2026-05-01";
  const start = await w.start("Mixed", at);
  await w.addSet(start.id, { exercise: "Squat", kind: "strength", reps: 6, loadKg: 75 });
  await w.update(start.id, { type: "pause", at: at + 600000 });
  assert(w.active().durationMs === 600000 && events("workout").length === 1, "Clock or sets lost");
  assert(w.summary(day).sessions === 0, "Paused workout entered totals");
  await api.setIntakeStatus(day, "partial");
  assert(api.intake(day).status === "partial", "Missing explicit intake decision");
  return "Started and paused a workout through the production API";
}

async function finishTraining() {
  const { assert, events } = fixture;
  const api = window.jaskFit, w = api.workouts;
  const live = w.active(), day = "2026-05-01";
  assert(live.status === "paused" && live.sets.length === 1, "Reload lost paused state");
  assert(api.intake(day).status === "partial", "Reload lost intake coverage");
  await api.setIntakeStatus(day, "auto");
  const before = JSON.stringify(api.maintenance("2026-05-02"));
  await w.update(live.id, { type: "resume", at: live.at + 900000 });
  await w.addSet(live.id, { exercise: "Bike", kind: "cardio", durationSec: 600, distanceM: 3000 });
  await w.update(live.id, { type: "finish", at: live.at + 1500000, reportedKcal: 200 });
  await w.record({ name: "Walk", at: live.at + 3600000, durationSec: 900 });
  const totals = w.summary(day);
  assert(!w.active() && totals.sessions === 2 && totals.activeMs === 2100000, "Incorrect time or count");
  assert(w.records("Squat").heaviestKg === 75 && totals.volumeKg === 450, "Missing strength record");
  assert(w.history("Bike")[0].sets[0].distanceM === 3000 && totals.reportedKcal === 200, "Missing cardio totals");
  assert(events("meal").length === 2 && api.intake(day).status === "missing", "Training created food");
  assert(JSON.stringify(api.maintenance("2026-05-02")) === before, "Training energy counted twice");
  return "Resumed after reload, finished and backfilled training. The 200 kcal report left maintenance unchanged";
}

async function verifyReload() {
  const { assert, until, byLabel, click, events, log, home, top } = fixture;
  await home();
  const photo = await until(() => document.querySelector(".bd-pic img"), "Stored progress photo");
  await photo.decode();
  assert(photo.naturalWidth === 1, "Photo did not survive reload");
  assert(events("meal").length === 2 && events("weigh").length === 1, "Lost or duplicated events");
  assert(Object.keys(log().recipes).length === 1, "Missing recipe");
  for (const [name, key] of [["Week", "week"], ["Month", "month"], ["Day", "day"],
    ["Recipes", "recipes"], ["Fridge", "fridge"], ["Trends", "trends"], ["Settings", "settings"], ["Home", "day"]]) {
    const tab = byLabel(name) ?? document.querySelector('button[role=radio][title="' + name + '"]');
    assert(tab, "No control for " + name);
    click(tab);
    await until(() => window.__app.getSnapshot().value.view === key && document.querySelector(".page"), name);
    assert(top() === document, "Unexpected open sheet after " + name);
  }
  return "Reloaded the same IndexedDB photo and diary, and visited all seven views";
}

await runChrome(async ({ navigate, evaluate }) => {
  console.log(await evaluate(ready));
  for (const scenario of [onboard, meals, staleEdit, competingSave, repeatBand, goals, recipes, unitConversions, cookForMeal, weigh, training]) console.log(await evaluate(scenario));
  await navigate();
  await evaluate(ready);
  console.log(await evaluate(finishTraining));
  console.log(await evaluate(verifyReload));
});
