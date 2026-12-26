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
  // Tabs once visited stay mounted, hidden: every lookup skips what isn't on screen ([hidden], [inert]).
  const visible = el => el && !el.closest("[hidden], [inert], .tab-slot[data-off]");
  const shown = sel => [...document.querySelectorAll(sel)].find(visible) ?? null;
  const byLabel = name => [...top().querySelectorAll('[aria-label="' + name + '"]')].find(visible) ?? null;
  const click = el => { assert(el && !el.disabled, "Missing or disabled (" + new Error().stack.split("\n")[2]?.trim() + ") " + el?.outerHTML?.slice(0, 120) + " in " + (top().innerText ?? document.body.innerText).slice(0, 360)); if (el.matches("[role^=menuitem]")) { for (const t of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: "mouse", button: 0 })); } el.click(); };
  const type = (name, value) => {
    const el = byLabel(name);
    assert(el, "No input " + name);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const menus = () => [...document.querySelectorAll("[data-slot=ui-menu-content] [role^=menuitem]")];
  const button = text => [...top().querySelectorAll("button, [role^=menuitem]"), ...menus()].find(el => visible(el) && el.textContent.trim().startsWith(text));
  // A page's sections arrive one a frame: it's there once they've stopped.
  const sheet = async name => { const el = await until(() => byLabel(name), name), size = () => top().querySelectorAll("*").length;
    for (let n = size(), still = 0; still < 3;) { await new Promise(r => requestAnimationFrame(r)); const now = size(); still = now === n ? still + 1 : 0; n = now; } return el; };
  const home = () => until(() => top() === document && byLabel("Day"), "no open sheets (" + new Error().stack.split("\n")[2]?.trim() + " · " + JSON.stringify(window.__app.getSnapshot().context.sheets?.map(s => s.name)) + ")");
  const log = () => JSON.parse(localStorage.getItem("cal.v1"));
  const events = kind => Object.values(log().root).flatMap(d => d.events ?? []).filter(e => e.kind === kind);
  const open = sheet => window.__app.send({ type: "OPEN", sheet });
  const itemRow = name => [...top().querySelectorAll('[role=button][aria-label^="' + name + ',"]')].find(visible) ?? null;
  const lunchToday = () => { const d = new Date(); d.setHours(12, 30, 0, 0); return d.getTime(); };
  // The question asked before something whole goes, answered yes.
  const yes = async label => { click(await until(() => [...document.querySelectorAll('[role=alertdialog] button')].find(b => b.textContent.trim() === label), "asked before " + label)); await until(() => !document.querySelector('[role=alertdialog]'), "the question gone"); };
  window.menus = menus; window.fixture = { yes, assert, until, top, byLabel, click, type, button, sheet, home, log, events, open, itemRow, lunchToday, visible, shown };
  return { title: document.title, top: top().querySelector("[role=dialog]")?.ariaLabel, origin: location.origin };
}

async function nestedEditors() {
  const { assert, open, sheet, type, byLabel, home, lunchToday, log } = fixture;
  const before = JSON.stringify(log());
  const back = () => window.__app.send({ type: "BACK" });
  const lunch = lunchToday();
  open({ name: "meal", at: lunch });
  await sheet("Lunch");
  open({ name: "meal", at: lunch + 7 * 3600000 });
  await sheet("Dinner");
  back();
  assert(byLabel("Lunch"), "Back lost the original Lunch selection");
  back();
  open({ name: "recipe" });
  await sheet("Recipe name");
  type("Recipe name", "Original recipe");
  open({ name: "cook" });
  await sheet("Cook name");
  type("Cook name", "Separate pot");
  back();
  assert(byLabel("Recipe name")?.value === "Original recipe", "A nested cook replaced the recipe draft");
  back();
  await home();
  assert(JSON.stringify(log()) === before, "Cancelled editors wrote a diary entry");
  return "Nested meals, recipes and cooks restored their own state on Back and left the log untouched";
}

async function onboard() {
  const { assert, byLabel, type, click, button, sheet, home, log, events } = fixture;
  await sheet("About you");
  type("Weight", "81.2");
  const next = button("Next");
  click(next);
  next.click();
  await sheet("New goal");
  assert(events("weigh").length === 1, "Expected one onboarding weight");
  // Maintain, whatever the default was: eat what you burn, until a date.
  click(button("Recomp"));
  const start = button("Start this goal");
  click(start);
  start.click();
  await sheet("Training");
  click(byLabel("Back"));
  await home();
  assert(log().root.settings.onboarded, "Missing onboarding state");
  assert(log().root.goals.list[0].phase === "maintain" && log().root.goals.list[0].until, "Wrong first goal");
  assert(events("weigh").length === 1, "Goal duplicated the weight");
  return "Saved a maintenance goal and a single measurement";
}

// Meals save as they change: a meal is its band of the day, and How much edits an item in place.

async function meals() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, events , itemRow, lunchToday } = fixture;
  click(byLabel("Add to Lunch"));
  await sheet("Add food");
  click(button("Custom ingredient"));
  await sheet("Custom ingredient");
  type("Name", "Lunch fixture");
  // The keys come up for the figure tapped, Next moves through the macros, and the name puts them away.
  assert(!byLabel("Label figures"), "The label keys were up before a tap"); click(byLabel("Energy kcal")); await until(() => byLabel("Label figures"), "Label keys");
  for (const k of ["5", "2", "0", "Next", "3", "0"]) click(byLabel(k) ?? button(k));
  assert(byLabel("Energy kcal").value === "520" && byLabel("Protein").value === "30", "The label keys typed into the wrong figure");
  byLabel("Name").focus(); await until(() => !byLabel("Label figures"), "Keys away for the name");
  type("Protein", "");
  click(button("Add once · 520"));
  await until(() => events("meal").length === 1, "Added once, straight into Lunch");
  await sheet("Lunch");
  const initial = events("meal")[0];
  assert(initial.items[0].per.kcal === 520, "Add once calories lost");
  click(await until(() => itemRow("Lunch fixture"), "Lunch fixture in the meal"));
  await sheet("How much Lunch fixture");
  type("Amount", "0");
  assert(button("Save").disabled, "Clearing an amount could save a zero");
  type("Amount", "0.5");
  click(button("Save"));
  window.__app.send({ type: "CLOSE" });
  // The write can wait for an origin-wide Web Lock. Observe its
  // consequence instead of assuming a single task is enough. The day's totals roll once it's in view.
  await until(() => fixture.shown(".bd-big")?.textContent.trim() === "260", "260 kcal on Day");
  window.__app.send({ type: "OPEN", sheet: { name: "weigh" } });
  assert(byLabel("Weight in kg"), "A late save closed a new editor");
  click(byLabel("Back"));
  await home();
  const edited = events("meal")[0];
  assert(events("meal").length === 1 && initial.id === edited.id, "Edit made a new record");
  assert(edited.items[0].amt === 0.5, "Edit was not saved");
  return "Quick-added 520 kcal into Lunch, edited it to half and checked the 260 kcal day total";
}

async function staleEdit() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, events, log , itemRow, lunchToday } = fixture;
  click(fixture.shown(".dl-row"));
  await sheet("Lunch");
  click(await until(() => itemRow("Lunch fixture"), "item"));
  await sheet("How much Lunch fixture");
  type("Amount", "0.75");
  const fromAnotherTab = log();
  const saved = Object.values(fromAnotherTab.root).flatMap(doc => doc.events ?? []).find(e => e.kind === "meal");
  saved.items[0].amt = 0.25;
  const newValue = JSON.stringify(fromAnotherTab);
  localStorage.setItem("cal.v1", newValue);
  window.dispatchEvent(new StorageEvent("storage", { key: "cal.v1", newValue }));
  click(button("Save"));
  await until(() => document.body.innerText.includes("meal has changed"), "edit conflict notice");
  assert(top() !== document && byLabel("Amount").value === "0.75", "Conflict lost the edit");
  assert(events("meal")[0].items[0].amt === 0.25, "Old edit overwrote the other tab");
  window.__app.send({ type: "CLOSE" });
  await home();
  await until(() => fixture.shown(".bd-big")?.textContent.trim() === "130", "130 kcal after external edit");
  return "Simulated a storage event from a second tab. The open edit and the newer saved meal both survived";
}

async function competingSave() {
  const { assert, until, byLabel, type, click, button, sheet, home, events, log , itemRow, lunchToday } = fixture;
  click(fixture.shown(".dl-row"));
  await sheet("Lunch");
  click(await until(() => itemRow("Lunch fixture"), "item"));
  await sheet("How much Lunch fixture");
  type("Amount", "0.75");
  await navigator.locks.request("cal.v1", async () => {
    click(button("Save"));
    await new Promise(resolve => setTimeout(resolve, 0));
    const { pending } = await navigator.locks.query();
    assert(pending.some(lock => lock.name === "cal.v1"), "Write bypassed the held Web Lock");
    const other = log();
    Object.values(other.root).flatMap(doc => doc.events ?? []).find(e => e.kind === "meal").items[0].amt = 0.5;
    const newValue = JSON.stringify(other);
    localStorage.setItem("cal.v1", newValue);
    window.dispatchEvent(new StorageEvent("storage", { key: "cal.v1", newValue }));
  });
  await until(() => /Data changed in another tab|meal has changed/.test(document.body.innerText), "queued save conflict");
  assert(events("meal")[0].items[0].amt === 0.5, "Queued write overwrote a newer save");
  window.__app.send({ type: "CLOSE" });
  await home();
  return "Held the Web Lock, applied a competing update and verified queued writes recheck the latest log";
}

async function repeatBand() {
  const { assert, until, byLabel, click, button, events, sheet, home, itemRow } = fixture;
  click(byLabel("Next day"));
  await until(() => fixture.shown(".dl-band") && !fixture.shown(".dl-row"), "Empty day");
  click(byLabel("Add to Lunch")); await sheet("Add food");
  window.__app.send({ type: "BACK" }); await sheet("Lunch");
  const add = await until(() => byLabel("Add Lunch fixture"), "Yesterday's lunch in the meal");
  click(add);
  await until(() => itemRow("Lunch fixture"), "Added from yesterday");
  assert(!byLabel("Add Lunch fixture"), "Yesterday still offered what is already in the meal");
  assert(events("meal").length === 2, "Adding from yesterday made more than one meal");
  click(itemRow("Lunch fixture"));
  await sheet("How much Lunch fixture");
  assert(byLabel("Amount").value === "0.5", "Yesterday's portion changed");
  click(byLabel("Back"));
  await sheet("Lunch");
  click(byLabel("More"));
  click(await until(() => button("Delete"), "Delete in the meal menu")); await fixture.yes("Delete");
  await home();
  assert(events("meal").length === 1, "Deleting the copy affected the original");
  click(byLabel("Previous day"));
  await until(() => fixture.shown(".dl-row"), "Original lunch");
  return "Added yesterday's lunch from the meal screen and removed the copy without changing the original";
}

async function goals() {
  const { assert, byLabel, type, click, button, sheet, home, log, events, open } = fixture;
  open({ name: "goals" });
  await sheet("New goal");
  assert(byLabel("Target weight").value === "81.2", "The maintenance goal was lost");
  type("Current weight", "0");
  assert(button("Enter your weight now").disabled, "Invalid current weight accepted");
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
  // Training comes next; leaving it keeps the goal.
  await sheet("Training");
  click(byLabel("Back"));
  await home();
  const saved = log().root.goals.list;
  assert(saved.length === 1 && saved[0].targetDate === date, "Missing or duplicate dated goal");
  assert(events("weigh").length === 1, "Editing a goal fabricated a weight");
  open({ name: "goals" });
  await sheet("New goal");
  assert(byLabel("Target date").value === date, "Reopening the editor recalculated the deadline");
  type("Pace, % of body weight per week", "-1");
  assert(byLabel("Target date").value !== date, "The pace did not move the date");
  assert(byLabel("Target weight").value === "77", "The pace moved a held weight");
  click(button("Hold date"));
  const held = byLabel("Target date").value;
  type("Pace, % of body weight per week", "-0.5");
  assert(byLabel("Target date").value === held && byLabel("Target weight").value !== "77", "Holding the date did not move the weight");
  click(byLabel("Back"));
  await home();
  assert(log().root.goals.list[0].targetDate === date, "Discarded draft changed the saved goal");
  return "Selected and reopened an exact deadline, then discarded a pace change without altering the saved goal";
}

// Plan a week from the Training page, change it by hand, and find both the change and your own workout intact.
async function trainingPlan() {
  const { assert, until, byLabel, click, button, sheet, home, log, open, visible } = fixture;
  const presets = () => log().root.presets?.list ?? [], pressed = n => byLabel(n).getAttribute("aria-pressed") === "true";
  open({ name: "training" });
  await sheet("Training");
  for (const d of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) if (pressed(d) !== ["Monday", "Thursday"].includes(d)) click(byLabel(d));
  assert(button("Full body").getAttribute("aria-pressed") === "true", "Two days did not suggest full body");
  click(button("Chest"));
  click([...document.querySelectorAll("button[aria-expanded]")].filter(visible).find(b => b.textContent.startsWith("Full body A")));
  const row = () => [...document.querySelectorAll(".tp-lifts > div")].find(e => e.textContent.startsWith("Bench press")), before = +row().querySelector(".tp-n").textContent;
  click(row().querySelector('[aria-label^="More sets"]')); click(row().querySelector('[aria-label^="More sets"]'));
  assert(+row().querySelector(".tp-n").textContent === before + 2, "The set count did not change");
  click(button("Save training"));
  await home();
  await until(() => presets().length === 2, "both workouts");
  const bench = () => presets().find(p => p.name === "Full body A").exercises.find(e => e.name.startsWith("Bench press")).sets.length;
  assert(presets().every(p => p.plan) && JSON.stringify(presets().map(p => p.days)) === "[[0],[3]]" && bench() === before + 2, "Wrong workouts: " + JSON.stringify(presets()));
  const goal = log().root.goals.list.at(-1);
  assert(goal.sessionsPerWeek === 2 && goal.strength && JSON.stringify(log().root.settings.training.focus) === '["Chest"]', "The plan was not saved with the goal");
  open({ name: "training" });
  await sheet("Training");
  click(byLabel("Friday")); click(byLabel("Saturday"));
  assert(button("Upper / lower").getAttribute("aria-pressed") === "true", "Four days did not suggest upper and lower");
  click(byLabel("Friday")); click(byLabel("Saturday"));
  click(button("Save training"));
  await home();
  assert(presets().length === 2 && bench() === before + 2, "Reopening lost a set changed by hand");
  for (const p of presets()) await until(() => p, "");
  return "Planned two full-body days, kept a hand-set count through a reopen, and saved it with the goal";
}

async function recipes() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, log, events, open } = fixture;
  open({ name: "recipe" });
  await sheet("New recipe");
  type("Recipe name", "Porridge");
  click(button("Add ingredient"));
  await sheet("Add ingredient");
  type("Search", "oats");
  click(await until(() => top().querySelector('[role=button][aria-label="Oats, rolled, uncooked"]'), "Oats, rolled, uncooked in common foods"));
  await sheet("How much Oats, rolled, uncooked");
  click(byLabel("Unit: g"));
  for (const k of ["1", "0", "0"]) click(byLabel(k));
  assert(byLabel("Amount").value === "100", "The keys typed " + byLabel("Amount").value);
  click(button("Add & done"));
  await sheet("New recipe");
  type("Cooked weight", "400");
  click(top().querySelector("[role=group][aria-label=servings] [aria-label=More]"));
  const create = button("Save");
  click(create);
  create.click();
  await sheet("Recipe");
  assert(Object.keys(log().recipes).length === 1, "Duplicate recipe");
  const r = Object.values(log().recipes)[0];
  assert(r.ingredients[0].per.kcal === 374 && r.ingredients[0].amt === 100 && r.serves === 2, "Incorrect recipe");
  click(await until(() => button("Cook it"), "Cook it on a saved recipe"));
  await sheet("Cooking");
  assert(byLabel("Cook name").value === "Porridge", "Lost recipe on Cook it");
  click(button("Done cooking"));
  for (const k of ["4", "0", "0"]) click(await until(() => byLabel(k), "key " + k));
  click(button("Next"));
  click(await until(() => top().querySelector("[role=group][aria-label=now] [aria-label=More]"), "Eat now stepper"));
  const finish = await until(() => button("Eat 1"), "Eat 1, fridge 1");
  click(finish);
  finish.click();
  await home();
  assert(events("cook").length === 1, "Duplicate cook");
  const cook = events("cook")[0];
  const portion = events("meal").flatMap(m => m.items).find(e => e.src.id === cook.id);
  assert(cook.cookedG === 400 && cook.serves === 2 && portion.amt === 200, "Pot/meal save failed");
  assert(portion.per.kcal === 93.5, "Incorrect cooked portion");
  open({ name: "reconcile", cookId: cook.id });
  await sheet("Weigh what's left");
  type("Actually left", "175.5");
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
  return "Built a recipe in How much, cooked 400 g in two portions, ate one and reconciled 24.5 g of waste";
}

async function unitConversions() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, events, open , itemRow, lunchToday } = fixture;
  const before = events("meal").length;
  open({ name: "meal", at: lunchToday() });
  await sheet("Lunch");
  click(button("Add food"));
  await sheet("Add food");
  click([...top().querySelectorAll("button[role=radio]")].find(b => b.textContent.trim() === "Recipes"));
  click(await until(() => top().querySelector('[role=button][aria-label="Porridge"]'), "Porridge in recipes"));
  await sheet("How much Porridge");
  assert(byLabel("Amount").value === "1", "Expected one serving");
  type("Amount", "0.75");
  for (const [unit, n] of [["g", "150"], ["%", "37.5"], ["serving", "0.75"]]) {
    click(byLabel("Unit: " + unit));
    assert(byLabel("Amount").value === n, "Unit switch changed the amount, expected " + n + ", got " + byLabel("Amount").value);
  }
  window.__app.send({ type: "CLOSE" });
  await home();
  assert(events("meal").length === before, "Discarded amount was logged");
  return "Converted 0.75 serving to 150 g to 37.5% and back without loss";
}

// One meal from three sources: a portion from the fridge, an ingredient and a recipe serving, then the meal kept as a recipe.
async function mixedMeal() {
  const { assert, until, byLabel, type, click, button, sheet, top, home, log, events, open, itemRow, lunchToday } = fixture;
  const pot = events("cook").find(c => c.name === "Porridge");
  const leftBefore = pot.cookedG - events("meal").flatMap(m => m.items).filter(i => i.src.id === pot.id).reduce((s, i) => s + i.amt, 0);
  const before = new Set(events("meal").flatMap(m => m.items).map(i => i.id));
  open({ name: "meal", at: lunchToday() + 7 * 3600000 });
  await sheet("Dinner");
  click(button("Add food"));
  await sheet("Add food");
  click(await until(() => top().querySelector('[aria-label^="Add Porridge · "]'), "Porridge pot under In the fridge"));
  type("Search", "oats");
  click(await until(() => byLabel("Add Oats, rolled, uncooked"), "ring on oats"));
  type("Search", "porridge");
  click(await until(() => byLabel("Add Porridge"), "Porridge recipe"));
  const dinner = () => events("meal").find(m => m.id === dinnerId);
  const dinnerId = await until(() => events("meal").find(m => m.items.some(i => i.name === "Oats, rolled, uncooked" && i.src.kind === "food") && m.items.some(i => i.src.kind === "recipe"))?.id, "the recipe serving in Dinner");
  const added = dinner().items.filter(i => !before.has(i.id));
  const kinds = added.map(i => i.src.kind).sort().join();
  assert(kinds === "cook,food,recipe", "Dinner gained: " + JSON.stringify(added.map(i => [i.name, i.src.kind, i.amt])));
  const eaten = added.find(i => i.src.kind === "cook").amt;
  assert(eaten > 0 && eaten <= leftBefore + 1e-9, `Took ${eaten} g from a pot with ${leftBefore} g left`);
  click(byLabel("Back"));
  await sheet("Dinner");
  for (const name of ["Porridge", "Oats, rolled, uncooked"]) assert(await until(() => itemRow(name), name + " in Dinner"), name + " missing");
  const recipesBefore = Object.keys(log().recipes).length, n = dinner().items.length;
  click(byLabel("More"));
  click(await until(() => button("Save as recipe"), "Save as recipe"));
  await until(() => Object.keys(log().recipes).length === recipesBefore + 1, "the meal kept as a recipe");
  const kept = Object.values(log().recipes).find(r => r.name !== "Porridge");
  assert(kept && kept.ingredients.length === n && dinner().items.length === n, "The recipe and the meal disagree after Save as recipe");
  window.__app.send({ type: "CLOSE" });
  await home();
  return `Ate ${eaten} g from the fridge, an ingredient and a recipe serving in one Dinner, then kept it as a recipe`;
}
async function cookForMeal() {
  const { assert, byLabel, type, click, button, sheet, top, home, events, until, open, itemRow, lunchToday, log } = fixture;
  open({ name: "meal", at: lunchToday() });
  await sheet("Lunch");
  click(byLabel("More"));
  click(await until(() => button("Cook something"), "Cook something"));
  await sheet("Cooking");
  type("Cook name", "Meal prep");
  click(button("Add ingredient"));
  await sheet("Add ingredient");
  type("Search", "oats");
  click(await until(() => byLabel("Add Oats, rolled, uncooked"), "ring on oats"));
  click(byLabel("Back"));
  await sheet("Cooking");
  click(button("Done cooking"));
  for (const k of ["3", "0", "0"]) click(await until(() => byLabel(k), "key " + k));
  click(button("Next"));
  const finish = await until(() => button("Eat 1, fridge 3"), "one portion of four into Lunch");
  click(finish);
  finish.click();
  await sheet("Lunch");
  const cook = events("cook").find(c => c.name === "Meal prep");
  assert(cook && await until(() => itemRow("Meal prep"), "portion in Lunch"), "Lost the portion in the meal");
  assert(events("meal").flatMap(m => m.items).filter(i => i.src.id === cook.id).length === 1 && events("meal").flatMap(m => m.items).find(i => i.src.id === cook.id).amt === 75, "Portion missing or duplicated");
  // A guess off a menu: typed in kJ, into the open meal, with no food saved; Undo takes it back.
  const foods = Object.keys(log().foods).length, guesses = () => events("meal").flatMap(m => m.items).filter(i => i.name === "Estimated lunch");
  click(button("Estimate")); await sheet("Estimate");
  const keys = () => byLabel("Amount keys");
  assert(!keys(), "The number keys were up before a figure was tapped"); assert(!byLabel("More of it"), "A menu's figure has steps");
  click(top().querySelector(".pt-n")); await until(keys, "number keys for the tapped figure");
  click(byLabel("Hide keys")); await until(() => !keys(), "Hide keys putting them away");
  click(top().querySelector(".pt-n")); await until(keys, "number keys back");
  const way = n => [...byLabel("Estimate by").querySelectorAll("[role=radio]")].find(b => b.getAttribute("aria-label") === n);
  click(way("Hands")); await until(() => !keys() && byLabel("More palms"), "a tap elsewhere putting the keys away");
  click(way("Menu")); click(await until(() => top().querySelector(".pt-n"), "the menu's figure")); await until(keys, "number keys again");
  // Dragging a split handle right moves the split and never the page.
  const handle = byLabel("Protein and carbs boundary"), page = handle.closest(".full"); await until(() => !page.style.transform && !page.getAnimations().length, "Estimate to arrive");
  const at = handle.getBoundingClientRect(), was = handle.style.left;
  const finger = (t, x) => handle.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: "touch", button: 0, clientX: x, clientY: at.y + 4 }));
  finger("pointerdown", at.x + 4); for (const d of [10, 30, 60, 90]) finger("pointermove", at.x + 4 + d);
  assert(!page.style.transform, "Dragging the split swiped the page: " + page.style.transform); finger("pointerup", at.x + 94);
  assert(handle.style.left !== was && byLabel("Estimate"), "The split handle didn't move");
  // Another count of cheeseburgers puts their own split back.
  click(way("Burgers")); const left = () => byLabel("Protein and carbs boundary").style.left, burger = await until(() => byLabel("More of it") && left(), "Burgers");
  const h = byLabel("Protein and carbs boundary"), hx = h.getBoundingClientRect(), drag = (t, x) => h.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 8, pointerType: "touch", button: 0, clientX: x, clientY: hx.y + 4 }));
  drag("pointerdown", hx.x); drag("pointermove", hx.x + 80); drag("pointerup", hx.x + 80); assert(left() !== burger, "The burgers' split didn't move");
  click(byLabel("More of it")); assert(left() === burger, "Another cheeseburger kept the dragged split");
  click(way("Menu")); click([...top().querySelectorAll(".es-unit [role=radio]")].find(b => b.textContent === "kJ")); click(await until(() => top().querySelector(".pt-n"), "the menu's figure")); await until(keys, "keys for the menu again");
  for (const k of "3200") click(await until(() => byLabel(k) ?? button(k), "Estimate key " + k));
  const unitOf = n => [...top().querySelectorAll(".es-unit [role=radio]")].find(b => b.textContent === n);
  click(unitOf("kcal")); assert(keys() && button("Add about 3,200 kcal"), "Changing the unit put the keys away or lost the figure"); click(unitOf("kJ"));
  const guess = await until(() => button("Add about 765 kcal"), "3200 kJ as 765 kcal"); click(guess); guess.click();
  await sheet("Lunch");
  assert(guesses().length === 1 && guesses()[0].src.kind === "quick" && Math.round(guesses()[0].per.kcal) === 765, "The guess was recorded as " + JSON.stringify(guesses()));
  assert(Object.keys(log().foods).length === foods, "A guess saved a food");
  const toastOf = await until(() => [...document.querySelectorAll("[data-toast]")].find(x => x.textContent.includes("Estimated lunch added")), "Estimate toast");
  click([...toastOf.querySelectorAll("button")].find(b => b.textContent.trim() === "Undo")); await until(() => !guesses().length, "Undo of the guess");
  window.__app.send({ type: "CLOSE" });
  await home();
  click(byLabel("Kitchen"));
  const row = await until(() => fixture.shown('.fr-pot button[aria-label="Meal prep"]'), "Cooked pot in the fridge");
  assert(/3\s*of 4/.test(row.innerText), "Fridge did not take the portion: " + row.innerText.replace(/\n/g, " · ") + " in " + row.closest(".tab-slot")?.outerHTML.slice(0, 80));
  click(row);
  await sheet("Meal prep");
  // The amount is stepped, typed or all of it, and Eat and Throw out both act on it.
  const amount = () => top().querySelector(".pt-n").getAttribute("aria-label");
  assert(amount() === "Amount: 1 portion", "A pot starts at " + amount());
  click(byLabel("More of it")); assert(amount() === "Amount: 1.5 portions", "A step gave " + amount());
  click(top().querySelector(".pt-n")); click(await until(() => byLabel("2"), "Pot keys")); assert(button("Eat 2 portions"), "Typing 2 gave " + amount());
  click(button("Done")); click(byLabel("Less of it")); click(byLabel("Less of it")); assert(amount() === "Amount: 1 portion", "Stepping back gave " + amount());
  const wasted = () => events("discard").filter(d => d.cookId === cook.id).map(d => d.g).sort((a, b) => a - b).join();
  const discard = button("Throw out");
  click(discard);
  discard.click(); assert(wasted() === "", "Threw it out without asking"); await fixture.yes("Throw out");
  await home();
  assert(wasted() === "75", "Throwing out a portion once recorded " + wasted());
  click(await until(() => { const r = fixture.shown('.fr-pot button[aria-label="Meal prep"]'); return /2\s*of 4/.test(r?.innerText ?? "") && r; }, "Two portions left"));
  await sheet("Meal prep");
  click(byLabel("Unit: all of it")); assert(button("Eat all"), "All of it is not what Eat would take");
  click(button("Throw out")); await fixture.yes("Throw out"); await home();
  assert(wasted() === "75,150", "The rest thrown out recorded " + wasted());
  assert(!fixture.shown(".fr-pot:not([data-ended])"), "An empty pot stayed in the fridge");
  // Finished, it's still listed for a day, and what went last goes back in, whether it was binned or eaten.
  const over = () => fixture.shown('.fr-pot[data-ended] button[aria-label="Meal prep"]');
  click(await until(over, "Meal prep under Finished")); await sheet("Meal prep"); await until(() => button("Put back"), "Put back on a finished pot");
  // Named, not the first one offered: before half past twelve, lunch is later than what was just thrown out.
  click(byLabel("Put back 150 g"));
  await until(() => wasted() === "75" && button("Eat"), "the portions back in the pot");
  const eaten = () => events("meal").flatMap(m => m.items).filter(i => i.src.id === cook.id).length, had = eaten(), before = new Set(document.querySelectorAll("[data-toast]"));
  click([...top().querySelectorAll('[aria-label^="Put back"]')].find(b => /portion/.test(b.getAttribute("aria-label")))); await until(() => eaten() === had - 1, "the eaten portion back in the pot");
  const undo = await until(() => [...document.querySelectorAll("[data-toast]")].find(x => !before.has(x) && x.textContent.includes("Meal prep is back in the fridge")), "the put-back toast");
  click([...undo.querySelectorAll("button")].find(b => b.textContent.trim() === "Undo")); await until(() => eaten() === had, "Undo of putting it back");
  click(byLabel("Unit: all of it")); click(button("Throw out")); await fixture.yes("Throw out"); await home();
  localStorage.setItem("fixture.meals", String(events("meal").length));
  click(byLabel("Day"));
  await until(() => fixture.shown(".dayscreen"), "Day after checking the fridge");
  return "Cooked from a meal, ate one of four portions into it, then threw out one and the rest from the pot's page";
}

async function weigh() {
  const { assert, until, byLabel, button, click, type, sheet, home, top, events } = fixture;
  click(byLabel("Previous day"));
  click(byLabel("Weight"));
  await sheet("Weight in kg");
  assert(!byLabel("Weight in kg").value && button("Save").disabled, "A hint counted as a measurement");
  click(byLabel("Back"));
  await home();
  click(byLabel("Next day"));
  click(byLabel("Weight"));
  await sheet("Weight in kg");
  // Later in the day it opens a new reading, with the morning's listed to go back to.
  const morning = [...top().querySelectorAll(".pn-row")].find(b => b.textContent.includes("81.2 kg")); if (morning) click(morning);
  await until(() => byLabel("Weight in kg")?.value, "the morning reading");
  assert(byLabel("Weight in kg").value === "81.2", "Previously observed weight lost");
  type("Weight in kg", "81.3");
  assert(byLabel("Take photo").nextElementSibling.getAttribute("capture") === "environment", "Take photo doesn't ask for the back camera");
  const input = byLabel("Choose from gallery").nextElementSibling;
  const files = new DataTransfer();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  files.items.add(new File([blob], "fixture.png", { type: blob.type }));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => top().querySelector("img[alt='Progress photo']"), "Draft photo");
  click(button("Save"));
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
  assert(events("meal").length === Number(localStorage.getItem("fixture.meals")) && api.intake(day).status === "missing", "Training created food");
  assert(JSON.stringify(api.maintenance("2026-05-02")) === before, "Training energy counted twice");
  return "Resumed after reload, finished and backfilled training. The 200 kcal report left maintenance unchanged";
}

// The Workouts tab end to end: start, add an exercise, fill and tick a set (saved at once, rest timer runs), finish.
async function workoutTab() {
  const { assert, until, byLabel, type, click, button, top, home, events } = fixture;
  await home();
  click(byLabel("Workouts"));
  click(await until(() => [...document.querySelectorAll("button")].find(b => fixture.visible(b) && ["Start empty"].includes(b.textContent.trim())), "the start of an empty workout"));
  const id = await until(() => events("workout").find(w => w.status !== "completed")?.id, "a running workout");
  await until(() => top() !== document && button("Add exercise"), "the workout screen");
  click(button("Add exercise"));
  await until(() => byLabel("Search exercises"), "Add exercise");
  type("Search exercises", "bench barbell");
  click(await until(() => byLabel("Add Bench press, barbell"), "Bench press, barbell in the list"));
  click(await until(() => [...top().querySelectorAll("button")].find(b => /^Add 1 to /.test(b.textContent)), "Add 1 to the workout"));
  await until(() => byLabel("Set 1 reps"), "three empty sets for a new exercise");
  assert(top().querySelectorAll('[aria-label^="Tick off set"]').length === 3, "A new exercise should start with three sets");
  // The number keys come up for a set, type into it, move on to its reps, and bring a covered set into sight.
  const pad = () => document.querySelector(".app > .keys[data-open]"), press = k => click(pad().querySelector('[data-k="' + k + '"]')), kg = byLabel("Set 1 weight in kg");
  assert(!pad(), "The number keys were up before a set was tapped");
  kg.focus(); await until(pad, "number keys for a set"); for (const k of ["9", "2", ".", "5"]) press(k);
  assert(kg.value === "92.5", "The keys typed " + kg.value); press("next");
  assert(document.activeElement === byLabel("Set 1 reps"), "Next went to " + document.activeElement.getAttribute("aria-label")); press("7"); assert(byLabel("Set 1 reps").value === "7", "Reps are " + byLabel("Set 1 reps").value);
  // Tapping the field you're in picks it again, so a key replaces what's there and doesn't add to it.
  press("5"); assert(byLabel("Set 1 reps").value === "75", "A second digit should go on"); click(byLabel("Set 1 reps")); assert(byLabel("Set 1 reps").hasAttribute("data-fresh"), "Tapped again it should be picked"); press("8"); assert(byLabel("Set 1 reps").value === "8", "Tapped again it became " + byLabel("Set 1 reps").value);
  // Counting plates, Next still goes on to the reps, which are typed.
  click(byLabel("Set 1 plates")); await until(() => document.querySelector(".keys-body[data-tool]"), "the plates"); const seen = k => getComputedStyle(pad().querySelector('[data-k="' + k + '"]')).visibility === "visible";
  assert(seen("next") && seen("finish") && !seen("1"), "The plates should have Next and the tick, and no digits"); press("next"); await until(() => document.activeElement === byLabel("Set 1 reps") && !document.querySelector(".keys-body[data-tool]"), "Next from the plates to the reps");
  // The little plates are the ones put on, there and then and for the same weight after.
  const mini = n => top().querySelector('[aria-label="Set ' + n + ' plates"] .pm').getAttribute("aria-label"), add = n => click(document.querySelector('.pk [aria-label="Add ' + n + ' kg"]'));
  click(byLabel("Set 3 plates")); await until(() => document.querySelector(".pk"), "the plates again"); add(15); add(10); add(5); assert(byLabel("Set 3 weight in kg").value === "80" && mini(3) === "Each side: 15, 10, 5 kg", "Set 3 shows " + mini(3));
  byLabel("Set 3 weight in kg").blur(); type("Set 2 weight in kg", "80"); await until(() => mini(2) === "Each side: 15, 10, 5 kg", "the same plates for the same weight"); type("Set 2 weight in kg", "70"); await until(() => mini(2) === "Each side: 20, 5 kg", "20s first for a new weight"); type("Set 2 weight in kg", ""); type("Set 3 weight in kg", "");
  byLabel("Set 1 reps").focus(); await until(pad, "the keys for the reps");
  // The tick on the keys needs reps, ticks the set, and hands the keys to the next set's empty weight, which is marked.
  press("⌫"); await until(() => pad().querySelector('[data-k="finish"]').disabled, "no tick without reps"); press("8"); await until(() => !pad().querySelector('[data-k="finish"]').disabled, "a tick with reps"); press("finish");
  await until(() => byLabel("Untick set 1") && document.activeElement === byLabel("Set 2 weight in kg") && pad(), "the set ticked and the keys on set 2");
  assert(byLabel("Set 2 weight in kg").closest(".wo-row").hasAttribute("data-next") && top().querySelectorAll(".wo-row[data-next]").length === 1, "Set 2 should be the one marked");
  // Out of the keys, the foot's button goes to a set with nothing in it, at its reps once it has a weight, and ticks it when it has both.
  press("6"); press("0"); byLabel("Set 2 weight in kg").blur(); await until(() => !pad(), "the keys away"); const go = () => top().querySelector(".wo-act-set button"); assert(/^Go to .*set 2$/.test(go().getAttribute("aria-label")), "The foot says " + go().getAttribute("aria-label"));
  click(go()); await until(() => document.activeElement === byLabel("Set 2 reps"), "the foot's button at set 2's reps"); press("5"); byLabel("Set 2 reps").blur(); await until(() => /^Complete .*set 2$/.test(go().getAttribute("aria-label")), "the foot's tick"); click(go()); await until(() => byLabel("Untick set 2") && /set 3$/.test(go().getAttribute("aria-label")), "set 2 ticked from the foot");
  click(byLabel("Untick set 2")); await until(() => byLabel("Tick off set 2"), "set 2 unticked"); type("Set 2 reps", ""); type("Set 2 weight in kg", "");
  byLabel("Set 1 reps").focus(); await until(pad, "the keys for a ticked set"); assert(!pad().querySelector('[data-k="finish"]'), "A ticked set has nothing to complete"); byLabel("Set 1 reps").blur(); await until(() => !pad(), "the keys away again");
  click(byLabel("Untick set 1")); await until(() => byLabel("Tick off set 1"), "the set unticked again");
  for (let i = 0; i < 14; i++) click(byLabel("Add set"));
  const last = await until(() => byLabel("Set 17 reps"), "seventeen sets"), list = last.closest(".full-pane"); list.scrollTop = 0; last.focus({ preventScroll: true });
  await until(() => last.getBoundingClientRect().bottom <= pad().getBoundingClientRect().top && !pad().getAnimations().length, "the last set scrolled clear of the keys");
  click(pad().querySelector(".keys-away")); await until(() => !pad() && document.activeElement !== last, "the keys put away");
  for (let i = 17; i > 3; i--) { click(byLabel("Delete set " + i) ?? top().querySelector('[aria-label="Delete set ' + i + '"]')); }
  await until(() => !byLabel("Set 4 reps"), "three sets again"); type("Set 1 reps", "");
  type("Set 1 weight in kg", "60");
  type("Set 1 reps", "8");
  click(byLabel("Tick off set 1"));
  const w = () => events("workout").find(x => x.id === id);
  await until(() => w().sets.length === 1, "the ticked set in the log");
  const set = w().sets[0];
  assert(set.exercise === "Bench press, barbell" && set.loadKg === 60 && set.reps === 8, "Wrong set: " + JSON.stringify(set));
  assert(!byLabel("Rest"), "A rest started without one being set");
  click(byLabel("Start a rest"));
  click(await until(() => [...document.querySelectorAll('[role^=menuitem]')].find(b => b.textContent.trim() === "Rest 1:00"), "Rest 1:00"));
    click(await until(() => byLabel("Skip rest"), "its controls"));
  click(button("Add exercise"));
  await until(() => byLabel("Search exercises"), "Add exercise again");
  type("Search exercises", "bench barbell");
  click(await until(() => byLabel("Add Bench press, barbell"), "Bench press, barbell offered again"));
  click(await until(() => [...top().querySelectorAll("button")].find(b => /^Add 1 to /.test(b.textContent)), "Add 1 again"));
  await until(() => [...top().querySelectorAll(".wo-name")].filter(n => n.textContent.startsWith("Bench pressBarbell")).length === 2, "the same exercise twice");
  assert(top().querySelectorAll('[aria-label^="Tick off set"], [aria-label^="Untick set"]').length === 6, "The second block should start with three empty sets");
  click([...top().querySelectorAll("button.wo-name")][0]);
  click(await until(() => top().querySelector?.('[role=dialog][aria-label="Bench press"]') && byLabel("Bench press, barbell"), "the movement, with its variants"));
  await until(() => top().getAttribute?.("aria-label") === "Bench press, barbell" || top().querySelector?.('[role=dialog][aria-label="Bench press, barbell"]'), "the exercise page");
  await until(() => top().querySelector(".xp-recs") || top().textContent.includes("No sessions yet"), "the exercise page's records, or that there are none");
  window.__app.send({ type: "BACK" }); window.__app.send({ type: "BACK" });
  await until(() => button("Finish"), "back on the workout");
  click(button("Finish")); await until(() => document.querySelector("[role=alertdialog]")?.textContent.includes("Finish"), "one question for finishing"); assert(["Cancel", "Discard", "Finish"].every(t => [...document.querySelectorAll("[role=alertdialog] button")].some(b => b.textContent === t)), "Finishing should offer Cancel, Discard and Finish"); await fixture.yes("Finish");
  await until(() => w().status === "completed", "the workout finished");
  await home();
  assert(await until(() => fixture.shown(`[aria-label="${w().name}, Today"]`), "the workout in History"), "Finished workout missing from History");
  // Its row starts it again, with the same exercises and numbers, without opening the old one.
  assert(/\d×\s*Bench press/.test(fixture.shown(`[aria-label="${w().name}, Today"]`).innerText), "History doesn't say what was done");
  // Opened from History, what was lifted is still written in.
  click(fixture.shown(`[aria-label="${w().name}, Today"]`)); const edit = await until(() => top() !== document && button("Edit"), "the finished workout"); assert(!byLabel("Add set") && top().querySelector(".wo-sets").inert, "A finished workout can be changed before Edit");
  click(edit); await until(() => byLabel("Set 1 weight in kg") && byLabel("Add set"), "the finished workout's sets");
  assert(byLabel("Set 1 weight in kg").value === "60" && byLabel("Set 1 reps").value === "8", "A finished workout opens with its figures blank");
  click(byLabel("Close")); await home();
  click(byLabel(`Start ${w().name} again`));
  const copy = await until(() => events("workout").find(x => x.status !== "completed")?.id, "a workout started from History");
  await until(() => top() !== document && byLabel("Set 1 weight in kg"), "the copied sets");
  assert(copy !== id && [byLabel("Set 1 weight in kg").value, byLabel("Set 1 weight in kg").placeholder].includes("60"), "History's numbers didn't come along");
  assert(!top().querySelector('[aria-label="More"]'), "A live workout has no menu"); click(button("Finish")); await fixture.yes("Discard"); await until(() => !events("workout").some(x => x.id === copy), "the copy discarded"); await home();
  // Long-press the History card: save it as a workout (the untouched second block is left out), then start it.
  fixture.shown(`[aria-label="${w().name}, Today"]`).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  click(await until(() => [...document.querySelectorAll('[role^=menuitem]')].find(b => b.textContent.trim() === "Save as template"), "Save as workout in the held card's menu"));
  await until(() => fixture.log().root.presets?.list.filter(p => !p.plan).length === 1, "the saved workout");
  click(await until(() => byLabel(`Start ${w().name}`), "the saved workout on the tab"));
  const again = await until(() => events("workout").find(x => x.status !== "completed")?.id, "a workout started from the saved one");
  await until(() => top() !== document && [...top().querySelectorAll(".wo-name")].filter(n => n.textContent.startsWith("Bench pressBarbell")).length === 1, "the bench block from the saved workout");
  assert(byLabel("Set 1 weight in kg")?.value === "60" || byLabel("Set 1 weight in kg")?.placeholder === "60", "The saved numbers should fill the first set");
  click(button("Finish")); await fixture.yes("Discard");
  await until(() => !events("workout").some(x => x.id === again), "the started workout discarded");
  await home();
  click(await until(() => byLabel("Exercises"), "the Exercises button"));
  click(await until(() => top() !== document && byLabel("Bench press, barbell"), "bench press in Exercises"));
  click(await until(() => top().querySelector?.('[role=dialog][aria-label="Bench press"]') && byLabel("Bench press, barbell"), "its variants"));
  await until(() => top().querySelector?.(".xp-hero"), "bench press's exercise page with its records");
  window.__app.send({ type: "CLOSE" });
  await home();
  click(byLabel("Day"));
  await until(() => fixture.shown(".dayscreen"), "Day");
  return "Started a workout from its tab, added bench press, ticked 60 kg × 8 into the log, skipped the rest, added bench press a second time, finished it, saved it as a workout and started that";
}

async function verifyReload() {
  const { assert, until, byLabel, click, events, log, home, top } = fixture;
  await home();
  const photo = await until(() => fixture.shown(".bd-pic img"), "Stored progress photo");
  await photo.decode();
  assert(photo.naturalWidth === 1, "Photo did not survive reload");
  assert(events("meal").length === Number(localStorage.getItem("fixture.meals")) && events("weigh").length === 1, "Lost or duplicated events");
  assert(Object.keys(log().recipes).length === 3, "Missing recipe: Porridge, the kept Dinner and the Meal prep cook kept as one");
  for (const [name, key] of [["Week", "week"], ["Month", "month"], ["Day", "day"], ["Kitchen", "fridge"],
    ["Recipes", "recipes"], ["Trends", "trends"], ["Workouts", "workouts"], ["Settings", "settings"], ["Day", "day"]]) {
    // Week and Month sit behind the Day tab's calendar button; from there it's a switch between the two.
    const tab = (name === "Week" ? byLabel("Week and month") : null) ?? byLabel(name) ?? fixture.shown('button[role=radio][title="' + name + '"]')
      ?? [...document.querySelectorAll("button[role=radio]")].find(b => fixture.visible(b) && b.textContent.trim() === name);
    assert(tab, "No control for " + name);
    click(tab);
    await until(() => window.__app.getSnapshot().value.view === key && fixture.shown(".page"), name);
    assert(top() === document, "Unexpected open sheet after " + name);
  }
  return "Reloaded the same IndexedDB photo and diary, and visited every view";
}

// A food comes out of a meal without opening it: held, on the meal's page or on the food log. Undo puts it back.
async function removeFoods() {
  const { until, byLabel, type, click, button, sheet, top, home, events } = fixture, wait = ms => new Promise(r => setTimeout(r, ms));
  await home(); window.__app.send({ type: "VIEW", view: "day" }); window.__app.send({ type: "DATE", date: "2026-01-14" }); await wait(300);
  const add = async (name, kcal) => { click(button("Add food")); await sheet("Add food"); click(button("Custom ingredient")); await sheet("Custom ingredient"); type("Name", name); type("Energy kcal", String(kcal)); click(button("Add once · " + kcal)); await sheet("Snack"); };
  click(byLabel("Add to Snack")); await sheet("Add food"); window.__app.send({ type: "BACK" }); await sheet("Snack"); await add("Hold one", 110); await add("Hold two", 220);
  const names = () => events("meal").find(m => m.items.some(i => /^Hold /.test(i.name)))?.items.map(i => i.name).sort().join() ?? "none";
  const remove = async (row) => { row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    click(await until(() => [...document.querySelectorAll("[role^=menuitem]")].find(m => m.textContent.trim() === "Remove"), "Remove in its menu")); };
  const undo = async (name) => click(await until(() => [...document.querySelectorAll("[data-toast]")].find(t => t.textContent.includes("Removed " + name))?.querySelector("button"), "Undo for " + name));
  await remove([...top().querySelectorAll(".kt-row")].find(r => r.textContent.includes("Hold one")));
  await until(() => names() === "Hold two", "the food removed on the meal's page");
  await undo("Hold one"); await until(() => names() === "Hold one,Hold two", "the food back in the meal, now " + names());
  click(byLabel("Back")); await home();
  await remove(await until(() => [...document.querySelectorAll(".dl-row")].find(r => fixture.visible(r) && r.textContent.includes("Hold two")), "the food on the log"));
  await until(() => names() === "Hold one", "the food removed from the log");
  return "A food is removed from a meal's page or the food log by holding it, and Undo brings it back";
}

// A bare kitchen's offers work: a staple goes into your ingredients and comes back out with Undo, and a starter recipe opens filled in, unsaved.
async function starterKitchen() {
  const { assert, until, byLabel, type, click, button, sheet, top, log } = fixture;
  window.__app.send({ type: "OPEN", sheet: { name: "settingsPart", part: "foods" } }); await sheet("Ingredients");
  const before = Object.keys(log().foods).length;
  const chip = await until(() => fixture.shown(".kn-staples button"), "Staples"), name = chip.getAttribute("aria-label");
  click(chip); await until(() => Object.keys(log().foods).length === before + 1, name + " saved");
  click(await until(() => [...document.querySelectorAll("[data-toast]")].find(t => t.textContent.includes(name.replace("Add ", "") + " added"))?.querySelector("button"), "Undo for " + name));
  await until(() => Object.keys(log().foods).length === before, name + " taken back");
  click(byLabel("Back")); await until(() => top() === document, "Ingredients closed");
  window.__app.send({ type: "VIEW", view: "recipes" });
  const card = await until(() => fixture.shown('.kn-idea[aria-label="Overnight oats"]'), "Starter recipes"); click(card);
  await sheet("New recipe");
  assert(byLabel("Recipe name").value === "Overnight oats" && top().querySelectorAll(".kt-row").length === 4, "The starter did not open filled in");
  assert(!Object.keys(log().recipes).length, "Opening a starter saved it");
  click(byLabel("Close"));
  await until(() => top() === document, "Kitchen again");
  // A recipe of your own: a food tapped in, its amount nudged, named by what's in it, and kept by Undo when closed unsaved.
  fixture.open({ name: "recipe" }); await sheet("New recipe");
  click(button("Add ingredient")); await sheet("Add ingredient"); type("Search", "banana"); click(await until(() => byLabel("Add Banana, cavendish, peeled, raw"), "ring on a banana"));
  await until(() => byLabel("Search").value === "", "the search ready for the next one"); assert(top().textContent.includes("In the recipe"), "The recipe's own list is missing");
  click(byLabel("Back")); await sheet("New recipe"); await until(() => fixture.itemRow("Banana, cavendish, peeled, raw"), "Banana in the recipe");
  const now = fixture.itemRow("Banana, cavendish, peeled, raw").getAttribute("aria-label");
  assert(byLabel("Recipe name").placeholder === "New recipe" && !button("Save").disabled, "An unnamed recipe cannot be saved");
  click(byLabel("Close")); await until(() => top() === document, "Kitchen after leaving");
  click(await until(() => [...document.querySelectorAll("[data-toast]")].find(t => t.textContent.includes("Recipe not saved"))?.querySelector("button"), "Undo for leaving"));
  await sheet("New recipe");
  assert(fixture.itemRow("Banana, cavendish, peeled, raw")?.getAttribute("aria-label") === now, "Undo did not bring the recipe back as it was");
  assert(!Object.keys(log().recipes).length, "An unsaved recipe was stored");
  click(byLabel("Close")); await until(() => top() === document, "Kitchen at the end");
  window.__app.send({ type: "VIEW", view: "day" }); await fixture.home();
  return "Added a staple and undid it, and opened a starter recipe without saving it";
}

// The layout contract (src/ui/layout.css): nothing visible on any view or sheet sits outside the gutter. Ink is text
// (clipped to its box), drawn shapes, fields and anything with a fill or a border; fixed overlays (dock, toasts) and
// anything marked data-bleed are exempt.
async function verifyGutters() {
  const { assert, until, top, open, home } = fixture;
  const probe = document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:absolute;width:var(--gutter)" }));
  const g = probe.getBoundingClientRect().width; probe.remove();
  assert(g > 0, "No --gutter");
  const W = document.documentElement.clientWidth, bad = [];
  const exempt = el => el.closest("[data-bleed], .said-at") || (() => { for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === "fixed") return true; return false; })();
  const clip = (el, r, self) => { let { left, right } = r; for (let e = self ? el : el.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== "visible") { const c = e.getBoundingClientRect(); left = Math.max(left, c.left); right = Math.min(right, c.right); } } return { left, right }; };
  const check = (where) => {
    const root = top() === document ? fixture.shown(".page") : top();
    // A page that scrolls sideways, by however little, takes the swipe back and the swipe between days for itself.
    for (const el of [root, ...root.querySelectorAll("*")]) if (el.clientHeight > innerHeight / 3 && el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX) && !el.closest("[data-bleed]")) bad.push(`${where}: ${el.className} scrolls sideways by ${el.scrollWidth - el.clientWidth}, which blocks swiping`);
    const ink = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) { const t = walker.currentNode; if (!t.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(t); ink.push([t.parentElement, r.getBoundingClientRect(), JSON.stringify(t.textContent.trim().slice(0, 24)), true]); }
    // The card a screen sits on is inset by its own margin; what's on it still has to keep the gutter.
    const card = el => el.matches(".bd-pane, .analysis-pane, .full-pane, .tr-card, .tr-strip");
    for (const el of root.querySelectorAll("svg, input, textarea, select, button, [class]")) {
      if ((el.closest("svg") && el.tagName !== "svg") || card(el)) continue;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const filled = !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0;
      if (el.tagName === "svg" || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (filled && !(r.left <= 0 && r.right >= W))) ink.push([el, r, el.tagName.toLowerCase() + "." + String(el.className.baseVal ?? el.className).split(" ")[0]]);
    }
    for (const [el, r, what, text] of ink) {
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || exempt(el) || getComputedStyle(el).visibility === "hidden") continue;
      const { left, right } = clip(el, r, text);
      if (right - left < 1) continue;
      if (left < g - 0.5 || right > W - g + 0.5) bad.push(`${where}: ${what} at ${Math.round(left)}–${Math.round(W - right)} from the edges (gutter ${g})`);
    }
  };
  // Then until the top screen has stopped sliding (one that opens after a save starts late), for a second at most.
  const settle = async () => { await new Promise(r => setTimeout(r, 450));
    for (let last, i = 0; i < 20; i++) { const x = (top() === document ? document.body : top().firstElementChild ?? document.body).getBoundingClientRect().left; if (x === last) break; last = x; await new Promise(r => setTimeout(r, 50)); } };
  const send = e => window.__app.send(e);
  for (const view of ["day", "week", "month", "fridge", "recipes", "trends", "workouts", "settings", "day"]) {
    send({ type: "VIEW", view }); await until(() => window.__app.getSnapshot().value.view === view, view); await settle(); check(view);
  }
  const sheets = [["meal", { name: "meal", at: Date.now() }], ["add", { name: "add", target: "meal" }]];
  for (const [name, s] of sheets) { open(s); await settle(); check(name); }
  const search = top().querySelector("input[aria-label=Search]");
  search.value = "oil"; search.dispatchEvent(new Event("input", { bubbles: true }));
  await until(() => top().querySelector('[role=button][aria-label="Oil, olive"]'), "oils"); await settle(); check("add: oil");
  top().querySelectorAll(".kt-row b")[1].click(); await settle(); check("amount");
  for (let i = 0; i < 4 && top() !== document; i++) { send({ type: "BACK" }); await settle(); }
  for (const [name, s] of [["recipe", { name: "recipe" }], ["cook", { name: "cook" }], ["goals", { name: "goals" }], ["estimate", { name: "estimate" }], ["food", { name: "food" }], ["weigh", { name: "weigh" }],
    ...JSON.parse(localStorage.getItem("cal.v1")).root ? Object.values(JSON.parse(localStorage.getItem("cal.v1")).root).flatMap(d => d.events ?? []).filter(e => e.kind === "workout" && e.sets?.some(x => x.kind === "strength")).slice(0, 1)
      .flatMap(w => [["workout", { name: "workout", workoutId: w.id }], ["exercise", { name: "exercise", workoutId: w.id }]]) : []]) {
    open(s); await settle(); check(name);
    for (let i = 0; i < 4 && top() !== document; i++) { send({ type: "BACK" }); await settle(); }
  }
  await home();
  assert(!bad.length, "Outside the gutter:\n" + [...new Set(bad)].slice(0, 30).join("\n"));
  return `Every view and sheet keeps its content inside the ${g}px gutter`;
}

// What fits on a phone is never scrolled: these have a fixed amount on them. Measured with a status bar and Android's
// three buttons taking their share, and room left over for bigger letters.
async function verifyFits() {
  const { assert, open, home, sheet, top, click, byLabel } = fixture, root = document.documentElement.style, wait = ms => new Promise(r => setTimeout(r, ms)), said = [];
  root.setProperty("--safe-t", "34px"); root.setProperty("--safe-b", "48px"); await home();
  const food = { name: "food", found: { id: "smoothie", name: "Protein Smoothie Strawberry", brand: "Rokeby", barcode: "9343005000088", base: "ml", per: { kcal: 68, p: 7, c: 6.3, f: 1.5 }, units: [{ label: "serving (425 ml)", amt: 425 }] } };
  open(food); await wait(500); click([...top().querySelectorAll(".wo-foot button")].at(-1)); await home();
  const entry = { id: "sm", name: "Protein Smoothie Strawberry", src: { kind: "food", id: "smoothie" }, base: "ml", per: { kcal: 68, p: 7, c: 6.3, f: 1.5 }, amt: 425, unit: "serving (425 ml)", unitAmt: 425 };
  const fits = (what, spare) => { const pane = top().querySelector(".full-pane"), last = [...pane.querySelectorAll(":scope > *, :scope > * > *")].at(-1), keys = pane.querySelector(".keypad button"), over = pane.scrollHeight - pane.clientHeight;
    const room = Math.round(pane.getBoundingClientRect().bottom - Math.max(...[...pane.children].map(e => e.getBoundingClientRect().bottom)) + (keys ? 4 * (keys.getBoundingClientRect().height - 40) : 0));
    said.push(`${what} ${room}px spare`); assert(over <= 0 && last, `${what} scrolls by ${over}px`); assert(room >= spare, `${what} has only ${room}px to spare`); };
  open({ name: "amount", entry, target: "log" }); await sheet("Amount"); await wait(400); fits("How much", 16); window.__app.send({ type: "CLOSE" }); await home();
  open({ name: "weigh" }); await wait(700); fits("Weigh-in", 16); window.__app.send({ type: "CLOSE" }); await home();
  open({ name: "estimate" }); await wait(500);
  for (const tab of [...top().querySelectorAll('[role=radiogroup][aria-label="Estimate by"] [role=radio]')].map(e => e.getAttribute("aria-label"))) { click(top().querySelector(`[aria-label="Estimate by"] [aria-label="${tab}"]`)); await wait(250); fits("Estimate " + tab, 16); }
  window.__app.send({ type: "CLOSE" }); await home(); root.removeProperty("--safe-t"); root.removeProperty("--safe-b");
  return "Nothing that fits a phone is scrolled: " + said.join(", ");
}
// A backup has the photos in it: with one gone from the phone, restoring the file brings it back as it was.
async function verifyBackup() {
  const { assert, until, button, click, home, sheet, top, open } = fixture;
  const db = await new Promise((r, j) => { const q = indexedDB.open("jaskfit-progress", 1); q.onupgradeneeded = () => q.result.createObjectStore("photos"); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  const ask = (mode, f) => new Promise((r, j) => { const tx = db.transaction("photos", mode), q = f(tx.objectStore("photos")); tx.oncomplete = () => r(q?.result); tx.onabort = () => j(tx.error); });
  const log = () => window.jaskFit && JSON.parse(localStorage.getItem("cal.v1")), all = JSON.stringify(log()).match(/local-photo:[\w-]+/g) ?? [], there = []; for (const id of new Set(all)) if (await ask("readonly", s => s.get(id))) there.push(id);
  assert(there.length, "No photo to back up"); const id = there[0], hash = async b => [...new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))].join(), was = await hash(await ask("readonly", s => s.get(id)));
  await home(); open({ name: "settingsPart", part: "data" }); await sheet("Data and backup"); const real = HTMLAnchorElement.prototype.click; let saved; HTMLAnchorElement.prototype.click = function () { saved = fetch(this.href).then(r => r.blob()).then(b => ({ name: this.download, blob: b })); };
  try { click(button("Back up")); await until(() => saved, "the backup"); } finally { HTMLAnchorElement.prototype.click = real; }
  const file = await saved; assert(/^jaskfit-\d{4}-\d\d-\d\d\.zip$/.test(file.name), file.name); await ask("readwrite", s => { s.delete(id); }); assert(!await ask("readonly", s => s.get(id)), "The photo is still there");
  const input = top().querySelector("input[type=file]"), give = new DataTransfer(); give.items.add(new File([file.blob], file.name)); input.files = give.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => /Restored \d+ entries, \d+ photos?/.test(document.body.innerText), "the restore"); assert(await hash(await ask("readonly", s => s.get(id))) === was, "The photo came back different"); db.close(); window.__app.send({ type: "CLOSE" }); await home();
  return `A backup of ${Math.round(file.blob.size / 1024)} KB brings a lost photo back`;
}
// Once the free days are over Trends is what it costs and how to get it, in view without scrolling, and paying opens it.
async function verifySubscription() {
  const { assert, until, button, click, home } = fixture, send = e => window.__app.send(e), page = () => fixture.shown(".page"), google = { sells: true, known: true, owned: false, since: Date.now() - 40 * 864e5, pending: false, plans: [{ id: "monthly", price: "$4.99", period: "P1M" }, { id: "yearly", price: "$39.99", period: "P1Y" }] };
  globalThis.jfShop = { state: async () => ({ ...google }), subscribe: async () => { google.owned = true; return { done: true }; }, manage: async () => {}, addListener: async () => ({ remove() {} }) };
  const kept = localStorage.getItem("jf.trends");
  document.dispatchEvent(new Event("visibilitychange")); await home(); send({ type: "VIEW", view: "trends" }); await until(() => page()?.querySelector(".sub"), "the subscription in place of Trends");
  const text = page().textContent; for (const what of ["$4.99 a month", "$39.99 a year", "renews", "Cancel any time", "The rest of jaskFit is free"]) assert(text.includes(what), "It has to say " + what);
  assert(!page().querySelector(".tr-card"), "Trends is behind it"); const end = [...page().querySelectorAll(".sub button")].at(-1).getBoundingClientRect(), dock = document.querySelector(".dock")?.getBoundingClientRect(); assert(end.bottom < (dock?.top ?? innerHeight), "It's all in view");
  click([...page().querySelectorAll(".sub button")][0]); await until(() => page()?.querySelector(".tr-card, .tr"), "Trends, paid for"); assert(page().querySelector(".pro-badge[data-pro]")?.textContent === "Pro", "It says Pro");
  google.sells = false; document.dispatchEvent(new Event("visibilitychange")); send({ type: "VIEW", view: "settings" }); await until(() => !page().textContent.includes("jaskFit Pro"), "nothing about it where it isn't sold"); delete globalThis.jfShop; kept === null ? localStorage.removeItem("jf.trends") : localStorage.setItem("jf.trends", kept);
  return "Trends is paid for once its free days are over, and says what it costs";
}
// The plus belongs to the page: its first row is that page's own, food is on every one, and it adds to the day in view.
async function verifyPlus() {
  const { assert, until, byLabel, click, sheet, home, top } = fixture, wait = ms => new Promise(r => setTimeout(r, ms));
  const send = e => window.__app.send(e), rows = async () => { click(byLabel("Add")); await until(() => menus().length, "the plus menu"); return menus().map(m => m.querySelector(".ui-label").textContent.trim()); };
  const shut = async () => { click(byLabel("Add")); await until(() => !menus().length, "the menu to close"); await wait(200); };
  await home();
  const first = { workouts: /^(Start |Empty workout|Add exercise)/, trends: /^Weigh in$/, fridge: /^Cook something$/, recipes: /^New recipe$/, day: /^Add to / };
  for (const [view, want] of Object.entries(first)) {
    send({ type: "VIEW", view }); await wait(300);
    const got = await rows();
    assert(want.test(got[0]) && got.some(l => l.startsWith("Add to ")), `${view}: the plus offers ${got.join(", ")}`);
    assert(new Set(got).size === got.length, `${view}: a row twice in ${got.join(", ")}`);
    await shut();
  }
  // A finger lands on the layer behind the menu, which closes it, and lifts over the plus: that's one tap, not two.
  await rows(); document.querySelector(".menu-away").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true })); click(byLabel("Add")); await wait(400);
  assert(!document.querySelector("[role=menu]"), "The tap that closes the plus menu opens it again");
  click(byLabel("Previous day")); await wait(300);
  const day = window.__app.getSnapshot().context.date; await rows();
  assert(!menus().some(m => /^Eat /.test(m.textContent)), "The plus offers to eat from the fridge"); click(menus()[0]);
  const label = new Date(day + "T12:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  await until(() => top().querySelector(".pg-t")?.textContent.includes(label), "the meal on " + label);
  send({ type: "CLOSE" }); await home(); click(byLabel("Next day"));
  return "The plus offers each page's own actions and adds food to the day in view";
}

// Same thing, same place (src/ui/layout.css): every tab's header puts its title, subtitle line and controls at the
// same spot and size, content starts the same distance below, and every segmented control is one height.
async function verifyHeads() {
  const { assert, until } = fixture;
  const settle = () => new Promise(r => setTimeout(r, 450)), send = e => window.__app.send(e);
  const rows = {}, segs = [], headerSegs = {};
  const box = el => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), h: Math.round(r.height) }; };
  for (const view of ["day", "week", "month", "fridge", "recipes", "trends", "workouts", "settings"]) {
    send({ type: "VIEW", view }); await until(() => window.__app.getSnapshot().value.view === view, view); await settle();
    const page = fixture.shown(".page"); page.scrollTop = 0; await settle();
    const head = page.querySelector(".pg-head"), title = head.querySelector(".pg-t b"), next = head.nextElementSibling;
    rows[view] = { title: box(title), font: getComputedStyle(title).fontSize, head: box(head).h, content: next ? Math.round(next.getBoundingClientRect().top - parseFloat(getComputedStyle(next).marginTop)) : null, back: !!head.querySelector(".pg-chev") };
    const control = head.querySelector("[role=radiogroup]");
    if (control) {
      const rect = control.getBoundingClientRect();
      const anchor = title.getBoundingClientRect();
      headerSegs[view] = { top: Math.round(rect.top), right: Math.round(rect.right), centerOffset: Math.round(rect.top + rect.height / 2 - anchor.top - anchor.height / 2) };
    }
    for (const g of page.querySelectorAll("[role=radiogroup]")) if (g.getBoundingClientRect().height) segs.push([view, box(g).h, getComputedStyle(g.querySelector("[role=radio]") ?? g).fontSize]);
  }
  for (const sheet of [{ name: "add", target: "meal" }, { name: "food" }, { name: "goals" }, { name: "settings" }, { name: "recipe" }]) {
    window.__app.send({ type: "OPEN", sheet }); await settle();
    for (const g of fixture.top().querySelectorAll("[role=radiogroup]")) if (g.getBoundingClientRect().height) segs.push([sheet.name, box(g).h, getComputedStyle(g.querySelector("[role=radio]") ?? g).fontSize]);
    for (let i = 0; i < 4 && fixture.top() !== document; i++) { send({ type: "BACK" }); await settle(); }
  }
  // A title starts at the gutter, or after a back (or previous day) button, in one place for each; its height, size,
  // the header's height and where content starts are everyone's.
  const bad = [], all = Object.entries(rows), [name, first] = all[0];
  for (const [v, r] of all) {
    const like = all.find(([k, q]) => q.back === r.back && k !== "day") ?? all[0];
    if (v !== "day" && r.title.l !== like[1].title.l) bad.push(`${v}: title starts at ${r.title.l} vs ${like[0]} ${like[1].title.l}`);
    for (const [k, x, y] of [["title top", r.title.t, first.title.t], ["title height", r.title.h, first.title.h], ["font", r.font, first.font], ["head", r.head, first.head], ["content", r.content, first.content]]) if (x !== y) bad.push(`${v}: ${k} ${x} vs ${name} ${y}`);
  }
  for (const [v, h, f] of segs) if (h !== segs[0][1] || f !== segs[0][2]) bad.push(`${v}: segmented ${h}px ${f} vs ${segs[0][0]} ${segs[0][1]}px ${segs[0][2]}`);
  for (const view of ["week", "month", "fridge", "recipes"]) {
    if (!headerSegs[view] || headerSegs[view].top !== headerSegs.week.top || headerSegs[view].right !== headerSegs.week.right || Math.abs(headerSegs[view].centerOffset) > 1) bad.push(`${view}: header segmented control ${JSON.stringify(headerSegs[view])} vs week ${JSON.stringify(headerSegs.week)}`);
  }
  assert(!bad.length, "Headers differ:\n" + bad.join("\n"));
  return "Every tab's title, header and content start sit in one place, and every segmented control is one size";
}

// Feel (src/ui: stack, tabs, press, stretch): tabs switch instantly and keep their scroll; a pushed screen slides in
// over a shifted base and a swipe takes it back (a short one springs back); a press shows the moment a finger lands;
// every tappable thing on every screen looks different while pressed; a list stretches past its top and settles.
async function verifyFeel() {
  const { assert, until, top, open, home, byLabel, visible, shown } = fixture;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const settle = () => wait(700);
  const send = e => window.__app.send(e);
  const W = document.documentElement.clientWidth;
  const x = el => new DOMMatrix(getComputedStyle(el).transform).m41;
  await home();

  // Tabs: instant, and back where you were.
  send({ type: "VIEW", view: "trends" }); await settle();
  const page = shown(".page"); page.scrollTop = 200;
  assert(page.scrollTop > 0, "Trends does not scroll at phone size");
  const offset = page.scrollTop;
  send({ type: "VIEW", view: "day" }); await wait(50);
  assert(visible(shown(".dayscreen")) && !shown(".dayscreen").getAnimations({ subtree: true }).some(a => a.playState === "running" && a.effect?.getKeyframes().some(k => "translate" in k || "opacity" in k && k.opacity === 0)), "Day animated in on a tab switch");
  send({ type: "VIEW", view: "trends" }); await wait(100);
  assert(shown(".page").scrollTop === offset, `Trends lost its scroll: ${shown(".page").scrollTop} after ${offset}`);
  send({ type: "VIEW", view: "day" }); await settle();

  // Stack: slides in, base shifted beneath; a short swipe springs back; a long one goes back.
  const base = document.querySelector(".stack-base");
  open({ name: "weigh" }); await settle();
  const screen = () => top().querySelector(":scope > .full");
  assert(top() !== document && Math.abs(x(screen())) < 1, "Pushed screen did not land in place");
  assert(x(base) < -W * 0.1, "Base did not move aside under a pushed screen: " + x(base));
  const drag = async (to, gap) => {
    const el = top().querySelector(".bhdr b") ?? screen(), y = 300, steps = 8;
    const ev = (type, cx) => el.dispatchEvent(new PointerEvent(type, { clientX: cx, clientY: y, pointerId: 7, isPrimary: true, pointerType: "touch", bubbles: true }));
    ev("pointerdown", 40);
    for (let i = 1; i <= steps; i++) { await wait(gap); ev("pointermove", 40 + (to - 40) * i / steps); }
    await wait(gap * 6); ev("pointermove", to); await wait(gap * 6);
    ev("pointerup", to);
  };
  await drag(W * 0.3, 30); await settle();
  assert(top() !== document && Math.abs(x(screen())) < 1, "A short slow swipe did not spring back");
  await drag(W * 0.85, 16); await settle();
  assert(top() === document, "A long swipe did not go back");
  assert(Math.abs(x(base)) < 1 && getComputedStyle(base).transform === "none", "Base did not come back after the swipe");

  // Press: on the way down, gone on the way up.
  const tab = byLabel("Trends");
  tab.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 8, isPrimary: true, pointerType: "touch", bubbles: true }));
  assert(tab.dataset.pressed === "", "No pressed state on pointerdown");
  tab.dispatchEvent(new PointerEvent("pointerup", { pointerId: 8, isPrimary: true, pointerType: "touch", bubbles: true }));
  assert(tab.dataset.pressed === undefined, "Pressed state stuck after pointerup");

  // Every tappable thing reacts to a press.
  const still = document.head.appendChild(Object.assign(document.createElement("style"), { textContent: "*, *::before, *::after { transition: none !important; }" }));
  const look = el => { const cs = getComputedStyle(el); return [cs.opacity, cs.transform, cs.backgroundColor, cs.color].join("|"); };
  const dead = [];
  const sweep = where => {
    const root = top() === document ? document : top();
    for (const el of root.querySelectorAll("button, [role=button], [role=tab], [role=radio], [role^=menuitem], a[href]")) {
      const r = el.getBoundingClientRect();
      if (!visible(el) || el.matches(":disabled") || r.width < 1 || r.bottom < 0 || r.top > innerHeight) continue;
      const before = look(el); el.dataset.pressed = ""; const after = look(el); delete el.dataset.pressed;
      if (before === after) dead.push(`${where}: ${el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 24)} (${el.className})`);
    }
  };
  for (const view of ["day", "fridge", "recipes", "trends", "workouts", "settings", "day"]) { send({ type: "VIEW", view }); await wait(300); sweep(view); }
  for (const [name, s] of [["meal", { name: "meal", at: Date.now() }], ["add", { name: "add", target: "meal" }]]) { open(s); await settle(); sweep(name); }
  for (let i = 0; i < 4 && top() !== document; i++) { send({ type: "BACK" }); await settle(); }
  still.remove();
  assert(!dead.length, "No pressed look:\n" + [...new Set(dead)].slice(0, 30).join("\n"));

  // Stretch: pull a list down past its top.
  send({ type: "VIEW", view: "trends" }); await settle();
  const list = shown(".page"); list.scrollTop = 0;
  const touch = (type, y) => { const t = new Touch({ identifier: 9, target: list, clientX: 200, clientY: y }); list.dispatchEvent(new TouchEvent(type, { touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true })); };
  touch("touchstart", 200); for (let y = 210; y <= 360; y += 15) touch("touchmove", y);
  const scaled = new DOMMatrix(getComputedStyle(list).transform).d;
  assert(scaled > 1.005, "No stretch past the top: " + scaled);
  touch("touchend", 360); await settle();
  assert(getComputedStyle(list).transform === "none", "Stretch did not settle");
  send({ type: "VIEW", view: "day" }); await settle();
  await home();
  return "Tabs switch instantly and keep their scroll; screens slide over the page and swipe back; a control shows its press; lists stretch and settle";
}

await runChrome(async ({ navigate, evaluate }) => {
  console.log(await evaluate(ready));
  for (const scenario of [onboard, nestedEditors, meals, staleEdit, competingSave, repeatBand, goals, trainingPlan, starterKitchen, recipes, mixedMeal, unitConversions, cookForMeal, weigh, training]) console.log(await evaluate(scenario));
  await navigate();
  await evaluate(ready);
  console.log(await evaluate(finishTraining));
  console.log(await evaluate(verifyReload));
  console.log(await evaluate(workoutTab));
  console.log(await evaluate(removeFoods));
  console.log(await evaluate(verifyGutters));
  console.log(await evaluate(verifyHeads));
  console.log(await evaluate(verifyFits));
  console.log(await evaluate(verifySubscription));
  console.log(await evaluate(verifyBackup));
  console.log(await evaluate(verifyPlus));
  console.log(await evaluate(verifyFeel));
});
