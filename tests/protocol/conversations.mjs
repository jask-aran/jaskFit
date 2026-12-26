import assert from "node:assert/strict";

// What's said to the core, as someone using the app would. record.mjs keeps what it answers.
export const NOW = Date.parse("2026-12-23T12:30:00+11:00");
const DAY = 864e5, at = (daysAgo, hour) => Date.parse("2026-12-23T00:00:00+11:00") - daysAgo * DAY + hour * 36e5;
const food = (id, name, kcal, p, c, f, units = []) => ({ id, name, base: "g", per: { kcal, p, c, f }, units });
const FOODS = [food("rice", "Jasmine rice, cooked", 130, 2.7, 28, 0.3, [{ label: "cup", amt: 160 }]), food("chicken", "Chicken thigh", 177, 24, 0, 9), food("oats", "Rolled oats", 380, 13, 60, 8)];
const eat = (id, f, amt) => ({ id, name: f.name, src: { kind: "food", id: f.id }, base: "g", per: f.per, amt });
const lift = (id, kg, reps) => ({ id, exercise: "Bench press, barbell", kind: "strength", loadKg: kg, reps });
/** Six weeks of someone's log. */
export const LOG = {
  settings: { sex: "m", age: 30, heightCm: 180, activity: 1.55, unit: "kcal", onboarded: true }, foods: FOODS, presets: [{ id: "push", name: "Push", exercises: [{ name: "Bench press, barbell", sets: [{ kg: 80, reps: 6 }, { kg: 80, reps: 6 }] }], days: [2] }], exercises: [],
  recipes: [{ id: "bowl", name: "Rice bowl", ingredients: [eat("b1", FOODS[0], 800), eat("b2", FOODS[1], 600)], serves: 4 }],
  events: [
    ...Array.from({ length: 42 }, (_, i) => ({ id: `w${i}`, kind: "weigh", at: at(42 - i, 7), kg: +(84 - i * 0.05 + (i % 3) * 0.2).toFixed(1), photos: [], context: "wake" })),
    ...Array.from({ length: 41 }, (_, i) => ({ id: `m${i}`, kind: "meal", at: at(41 - i, 12.5), items: [eat(`m${i}a`, FOODS[0], 400 + (i % 4) * 40), eat(`m${i}b`, FOODS[1], 250), eat(`m${i}c`, FOODS[2], 80)] })),
    ...Array.from({ length: 41 }, (_, i) => ({ id: `d${i}`, kind: "meal", at: at(41 - i, 19), items: [eat(`d${i}a`, FOODS[0], 250), eat(`d${i}b`, FOODS[1], 280)] })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, kind: "workout", at: at(38 - i * 7, 18), name: "Push", status: "completed", activeMs: 30 * 6e4, endedAt: at(38 - i * 7, 18.5), sets: [lift(`t${i}a`, 75 + i * 1.25, 6), lift(`t${i}b`, 75 + i * 1.25, 5)] })),
    { id: "g1", kind: "goal", at: at(28, 9), from: "2026-11-25", kcal: 2050, split: { p: 35, c: 35, f: 30 }, baseline: { kg: 83, maintenance: 2500 }, phase: "lose", targetKg: 78, targetDate: "2027-03-18", path: "percent", pacePct: -0.4 },
    { id: "pot", kind: "cook", at: at(2, 18), name: "Rice bowls", recipeId: "bowl", ingredients: [eat("p1", FOODS[0], 800), eat("p2", FOODS[1], 600)], cookedG: 1200, serves: 4 },
  ],
};
const start = async a => { await a.open({ name: "settingsPart", part: "data" }); await a.act("settingsPart", "import", { json: JSON.stringify(LOG) }); assert.match(a.last("say").text, /^Imported/); await a.close(); };

export const CONVERSATIONS = {
  async "every-screen"(a) {
    await start(a);
    for (const v of ["day", "week", "month", "fridge", "recipes", "workouts", "settings", "trends"]) { await a.view(v); assert.ok(a.data(v), v); }
    for (const to of ["weight", "energy", "macros", "training", "habits", "home"]) await a.act("trends", "go", { to });
    await a.act("trends", "range", { to: "1M" });
    for (const s of [{ name: "meal", mealId: "m40" }, { name: "add", target: "meal" }, { name: "estimate" }, { name: "cook", recipeId: "bowl" }, { name: "cook", cookId: "pot" }, { name: "eatCook", cookId: "pot" }, { name: "reconcile", cookId: "pot" }, { name: "recipe", recipeId: "bowl" }, { name: "recipe" }, { name: "weigh" }, { name: "food", foodId: "rice" }, { name: "food", then: "meal" }, { name: "scan", target: "log" },
      { name: "goals" }, { name: "pastGoals" }, { name: "goalReview", goalId: "g1" }, { name: "endGoal" }, { name: "training" }, { name: "workout", workoutId: "t5" }, { name: "exercise" }, { name: "exercisePage", exercise: "Bench press, barbell" }, { name: "movement", exercise: "Bench press" }, { name: "newExercise" }, { name: "settings", first: true },
      ...["you", "body", "weighing", "notifications", "display", "exercises", "foods", "data", "subscription", "account", "testing"].map(part => ({ name: "settingsPart", part }))]) { await a.open(s); assert.ok(a.data(s.name), JSON.stringify(s)); await a.close(); }
  },
  async "paying"(a) {
    await start(a); const s = "settingsPart", test = async (act, is) => { await a.open({ name: s, part: "testing" }); await a.act(s, act, { is }); await a.close(); }; await a.view("trends"); const t = () => a.data("trends"); assert.deepEqual(t().badge, { pro: false, days: 7 }); await test("plan", "last"); assert.equal(t().badge.days, 1);
    await test("plan", "ended"); assert.equal(t().locked, true); assert.equal(t().days, undefined); assert.equal(t().subscription.plans[0].price, "$2.00"); await a.act("trends", "subscribe", { plan: "monthly" }); await a.answer(false); assert.equal(t().locked, true); await test("payment", "fails"); await a.act("trends", "subscribe", { plan: "monthly" }); await a.answer(true); assert.match(a.last("say").text, /couldn't take the payment/);
    await test("payment", "waits"); await a.act("trends", "subscribe", { plan: "monthly" }); await a.answer(true); assert.equal(t().subscription.pending, true); await a.act("trends", "restore"); assert.equal(t().locked, true); await test("plan", "ended"); await test("payment", "works"); await a.act("trends", "subscribe", { plan: "monthly" }); await a.answer(true); assert.equal(t().locked, false); assert.deepEqual(t().badge, { pro: true, days: null }); assert.ok(t().days.length);
    await a.act("trends", "manage"); await a.answer(true); assert.equal(t().locked, true); await a.open({ name: s, part: "subscription" }); await a.act(s, "restore"); assert.match(a.last("say").text, /No subscription/); await a.act(s, "subscribe", { plan: "monthly" }); await a.answer(true); assert.equal(a.data(s).is, "subscribed"); await a.act(s, "manage"); await a.answer(false);
  },
  async "an-account"(a) {
    await start(a); const s = "settingsPart", d = () => a.data(s); await a.view("settings"); assert.equal(a.data("settings").account.is, "out"); await a.open({ name: s, part: "account" }); await a.act(s, "google"); await a.act(s, "email", { to: "Me@Example.com" }); assert.equal(d().sentTo, "me@example.com"); await a.act(s, "otherEmail"); assert.equal(d().sentTo, null); await a.act(s, "email", { to: "me@example.com" }); await a.act(s, "resend"); assert.equal(d().sentTo, "me@example.com"); await a.act(s, "code", { is: "000000" }); assert.equal(d().wrong, "That isn't the code");
    await a.act(s, "code", { is: "123456" }); assert.equal(d().is, "in"); const first = d().recoveryCode; assert.match(first, /^(\w{4}-){4}\w{4}$/); await a.act(s, "savedCode"); assert.equal(d().recoveryCode, null); assert.ok(d().sync.at); await a.act(s, "sync"); assert.equal(d().waiting[0].name, "Tablet"); await a.act(s, "letIn", { device: "phone-2" }); await a.act(s, "turnAway", { device: "phone-2" }); assert.equal(d().waiting.length, 0);
    await a.act(s, "newCode"); await a.answer(true); const code = d().recoveryCode; assert.notEqual(code, first); await a.act(s, "savedCode"); await a.act(s, "removeDevice", { device: "phone-2" }); await a.answer(true); await a.act(s, "signOut"); await a.answer(true); assert.equal(d().is, "out"); await a.act(s, "email", { to: "me@example.com" }); await a.act(s, "code", { is: "123456" }); assert.equal(d().is, "locked"); await a.act(s, "askToBeLetIn"); assert.match(d().digits, /^\d{4} \d{4} \d{4}$/); await a.act(s, "recover", { code: "0000-0000-0000-0000-0000" }); assert.match(d().wrong, /doesn't open/);
    await a.act(s, "startAgain"); await a.answer(true); assert.equal(d().confirming, "data"); await a.act(s, "resend"); await a.act(s, "cancelConfirm"); assert.equal(d().confirming, null); await a.act(s, "startAgain"); await a.answer(true); await a.act(s, "confirm", { is: "123456" }); assert.equal(d().wrong, "That isn't the code"); assert.equal(d().is, "locked"); await a.act(s, "confirm", { is: "654 321" }); assert.equal(d().is, "in"); assert.equal(d().confirming, null); assert.ok(d().recoveryCode); await a.act(s, "savedCode"); await a.act(s, "deleteAccount"); await a.answer(true); assert.equal(d().confirming, "account"); await a.act(s, "confirm", { is: "654321" }); assert.equal(d().is, "out");
    // Someone else signs in on this phone: the log here isn't theirs until they say so.
    await a.act(s, "email", { to: "you@example.com" }); await a.act(s, "code", { is: "123456" }); assert.equal(d().othersLog, "me@example.com"); await a.act(s, "savedCode"); assert.equal(d().sync.at, null); await a.act(s, "takeLog"); assert.equal(d().othersLog, null); assert.ok(d().sync.at); await a.act(s, "signOut"); await a.answer(true); await a.close(); assert.equal(a.data("settings").account.email, null);
  },
  async "fridge"(a) {
    await start(a); await a.view("fridge");
    await a.act("fridge", "eat", { pot: "pot" }); assert.equal(a.data("fridge").pots[0].left, 3); await a.undo(); assert.equal(a.data("fridge").pots[0].left, 4);
    await a.open({ name: "eatCook", cookId: "pot" }); await a.act("eatCook", "more"); await a.act("eatCook", "meal", { name: "Dinner" }); await a.act("eatCook", "eat"); assert.equal(a.data("fridge").pots[0].left, 2.5);
    await a.open({ name: "eatCook", cookId: "pot" }); await a.act("eatCook", "unit", { label: "all of it" }); await a.act("eatCook", "throwOut"); await a.answer(false); assert.equal(a.data("fridge").pots.length, 1);
    await a.act("eatCook", "throwOut"); await a.answer(true); assert.equal(a.data("fridge").finished.length, 1);
    await a.open({ name: "eatCook", cookId: "pot" }); await a.act("eatCook", "putBack", { i: a.data("eatCook").gone.find(g => g.binnedG).i }); assert.equal(a.data("fridge").pots.length, 1);
    await a.close(); await a.view("day"); const dinner = a.data("day").meals.find(m => m.name === "Dinner").items[0]; await a.act("day", "remove", { meal: dinner.meal, food: dinner.id }); assert.match(a.last("say").text, /back in the fridge/);
  },
  async "log-a-meal"(a) {
    await start(a);
    await a.act("day", "openMeal", { name: "Lunch" }); await a.act("meal", "addYesterday"); assert.equal(a.data("meal").foods.length, 3); await a.undo(); assert.equal(a.data("meal").foods.length, 0);
    await a.act("meal", "add"); await a.act("add", "search", { text: "rice" }); await a.act("add", "open", { id: "rice" }); await a.act("amount", "unit", { label: "cup" }); await a.act("amount", "count", { to: 1.5 }); assert.equal(Math.round(a.data("amount").kcal), 312); await a.act("amount", "add");
    const [it] = a.data("meal").foods; await a.act("meal", "changeAmount", { food: it.id }); await a.act("amount", "more"); await a.act("amount", "save"); await a.act("meal", "moveTo", { name: "Dinner" }); await a.act("meal", "saveAsRecipe"); await a.close();
    await a.open({ name: "meal", at: NOW }); await a.open({ name: "estimate" }); await a.act("estimate", "by", { way: "burgers" }); await a.act("estimate", "more"); await a.act("estimate", "add"); assert.equal(a.data("meal").foods.length, 1);
    await a.act("meal", "delete"); await a.answer(true); await a.undo(); assert.equal(a.data("day").meals.find(m => m.name === "Lunch").items.length, 1);
  },
  async "cook-from-a-recipe"(a) {
    await start(a); await a.view("fridge"); await a.open({ name: "cook", recipeId: "bowl" });
    await a.act("cook", "weigh"); for (const key of "1100") await a.act("cook", "weight", { key }); await a.act("cook", "next"); await a.act("cook", "eating", { portions: 1 }); await a.act("cook", "finish"); assert.equal(a.data("fridge").pots.length, 2); assert.equal(a.data("fridge").pots[1].left, 3);
    await a.open({ name: "food" }); await a.act("food", "set", { name: "Tofu" }); await a.act("food", "label", { kcal: 144, p: 17, c: 3, f: 9 }); await a.act("food", "save");
    await a.open({ name: "weigh" }); await a.act("weigh", "kg", { to: 81.9 }); await a.act("weigh", "save"); await a.view("day"); assert.equal(a.data("day").weighedKg, 81.9);
  },
  async "a-workout"(a) {
    await start(a); await a.view("workouts"); await a.act("workouts", "start", { template: "push" });
    const b = () => a.data("workout").blocks[0]; await a.act("workout", "restAfter", { block: b().id, secs: 120 }); assert.equal(b().bar, 20); await a.act("workout", "bar", { block: b().id, kg: 15 }); await a.act("workout", "load", { block: b().id, plates: [25, 15] }); assert.deepEqual(a.data("workout").blocks.find(x => x.id === b().id).loads, [{ kg: 95, plates: [25, 15] }]); assert.equal(b().bar, 15); await a.act("workout", "set", { block: b().id, set: b().sets[0].id, kg: 82.5 }); await a.act("workout", "tick", { block: b().id, set: b().sets[0].id }); assert.equal(a.data("workout").rest.total, 120); assert.ok(a.data("bar").workout.rest);
    await a.act("workout", "nudgeRest", { secs: 15 }); await a.act("workout", "skipRest"); await a.act("workout", "addExercises", { names: ["Pull-up"] }); await a.act("workout", "moveExercise", { block: "Pull-up", to: 0 }); await a.act("workout", "removeExercise", { block: "Pull-up" });
    await a.act("workout", "removeSet", { block: b().id, set: b().sets[1].id }); await a.undo(); assert.equal(b().sets.length, 2); await a.clock(NOW + 25 * 6e4); await a.act("workout", "finish"); assert.match(a.last("say").text, /Push saved/); assert.equal(a.data("workouts").history.length, 7);
  },
  async "splits"(a) {
    // Two exercises in turns, with a pause: each split is that exercise's own time, and the clock leaves the pause out.
    await start(a); await a.view("workouts"); await a.act("workouts", "start", { template: "push" }); await a.act("workout", "addExercises", { names: ["Pull-up"] });
    const b = i => a.data("workout").blocks[i], at = m => a.clock(NOW + m * 6e4), tick = async (i, n) => { await a.act("workout", "set", { block: b(i).id, set: b(i).sets[n].id, reps: 5 }); await a.act("workout", "tick", { block: b(i).id, set: b(i).sets[n].id }); };
    while (b(1).sets.length > 2) await a.act("workout", "removeSet", { block: b(1).id, set: b(1).sets.at(-1).id }); assert.equal(b(0).sets.length, 2); assert.equal(b(0).split, null);
    const next = () => { const n = a.data("workout").next; return [n.move, n.set, n.ready]; }; assert.deepEqual(next(), ["Bench press", "1", true]); await at(2); await tick(0, 0); assert.deepEqual(next(), ["Bench press", "2", true]); await at(5); await tick(1, 0); assert.deepEqual(next(), ["Pull-up", "2", false]); await at(6); await a.act("workout", "pause"); await at(16); await a.act("workout", "pause"); await at(18); await tick(0, 1);
    assert.deepEqual(b(0).split, { ms: 5 * 6e4, at: 8 * 6e4 }); assert.equal(b(1).split, null); await at(21); await tick(1, 1); assert.deepEqual(b(1).split, { ms: 6 * 6e4, at: 11 * 6e4 });
    assert.equal(a.data("workout").next, null);
    // A figure put right keeps its time; another set to do means it isn't done yet.
    await a.act("workout", "set", { block: b(0).id, set: b(0).sets[1].id, reps: 6 }); assert.equal(b(0).split.at, 8 * 6e4); await a.act("workout", "addSet", { block: b(0).id }); assert.equal(b(0).split, null);
    const id = a.data("workout").id; await a.act("workout", "finish"); await a.open({ name: "workout", workoutId: id }); assert.deepEqual([b(0).split.ms, b(1).split.ms], [5 * 6e4, 6 * 6e4]);
  },
  async "goals"(a) {
    await start(a); await a.open({ name: "goals" }); await a.act("goals", "target", { kg: 76 }); await a.act("goals", "pace", { pct: -0.6 }); await a.act("goals", "aim", { is: "lean" }); await a.act("goals", "macro", { macro: "p", by: 5 }); await a.act("goals", "strength", { rate: 1.5 }); await a.act("goals", "start"); assert.ok(a.data("training").goal);
    await a.act("training", "day", { day: 5 }); await a.act("training", "focus", { group: "Back" }); await a.act("training", "save"); await a.open({ name: "endGoal" }); await a.act("endGoal", "end"); await a.view("settings"); await a.view("trends");
  },
  async "edit-a-meal"(a) {
    await start(a); const lunch = () => a.data("meal").foods;
    await a.act("day", "addTo", { name: "Lunch" }); assert.equal(a.data("add").into, "Lunch"); await a.act("add", "meal", { name: "Lunch" }); await a.act("day", "scanInto", { name: "Lunch" }); await a.act("add", "scan", { on: false }); await a.act("add", "meal", { name: "Snack" }); await a.act("add", "meal", { name: "Lunch" });
    await a.act("add", "add", { id: "rice" }); await a.act("add", "add", { id: "chicken" }); await a.act("add", "search", { text: "egg" });
    assert.ok(a.data("add").common.rows.length); await a.back(); assert.equal(lunch().length, 2);
    await a.act("meal", "remove", { food: lunch()[0].id }); await a.undo(); assert.equal(lunch().length, 2);
    await a.act("meal", "changeAmount", { food: lunch()[0].id }); await a.act("amount", "less"); await a.act("amount", "remove"); assert.equal(lunch().length, 1); await a.act("meal", "logAgain"); await a.view("day");
    const f = a.data("day").meals.flatMap(m => m.items)[0]; await a.act("day", "changeAmount", { meal: f.meal, food: f.id }); await a.act("amount", "count", { to: 220 }); await a.act("amount", "save"); await a.close();
    await a.open({ name: "meal", at: at(0, 19) }); await a.act("meal", "openOffered", { food: a.data("meal").yesterday[0].id }); await a.back(); await a.act("meal", "addOffered", { food: a.data("meal").yesterday[0].id }); assert.equal(lunch().length, 1);
  },
  async "estimates"(a) {
    await start(a); await a.open({ name: "meal", at: NOW }); await a.open({ name: "estimate" }); const e = () => a.data("estimate");
    await a.act("estimate", "by", { way: "menu" }); await a.act("estimate", "kj", { on: true }); await a.act("estimate", "size", { to: 2500 }); assert.equal(Math.round(e().kcal), 598); await a.act("estimate", "less"); await a.act("estimate", "kj", { on: false });
    await a.act("estimate", "by", { way: "weight" }); await a.act("estimate", "like", { dish: e().likes[0].name }); await a.act("estimate", "size", { to: 400 }); await a.act("estimate", "split", { p: 30, c: 40, f: 30 }); assert.equal(e().split.p, 30);
    await a.act("estimate", "by", { way: "hands" }); await a.act("estimate", "hands", { palm: 2, cup: 1 }); assert.equal(e().hands.palm, 2); await a.act("estimate", "add"); assert.equal(a.data("meal").foods.length, 1);
  },
  async "a-cook-with-no-name"(a) {
    await start(a); await a.open({ name: "cook" }); const c = () => a.data("cook"); await a.act("cook", "addIngredient"); assert.equal(a.data("add").into, "the pot");
    await a.act("add", "open", { id: "rice" }); await a.act("amount", "unit", { label: "cup" }); assert.equal(a.data("amount").count, 1); await a.act("amount", "count", { to: 2 }); await a.act("amount", "unit", { label: "g" }); assert.ok(a.data("amount").count > 100); await a.act("amount", "add");
    assert.equal(c().name, ""); assert.ok(c().canWeigh); await a.act("cook", "weigh"); await a.act("cook", "next", { skip: true }); assert.equal(c().title, "Jasmine rice"); await a.act("cook", "finish"); await a.view("fridge"); assert.ok(JSON.stringify(a.data("fridge")).includes('"Jasmine rice"'));
  },
  async "recipes"(a) {
    await start(a); await a.view("recipes"); await a.act("recipes", "search", { text: "rice" }); assert.equal(a.data("recipes").recipes.length, 1); await a.act("recipes", "addToMeal", { recipe: "bowl" }); await a.act("amount", "add"); await a.view("recipes");
    await a.open({ name: "recipe" }); const r = () => a.data("recipe"); await a.act("recipe", "addIngredient"); await a.act("add", "add", { id: "rice" }); await a.back(); await a.act("recipe", "name", { text: "Plain bowl" }); await a.act("recipe", "serves", { n: 2 }); await a.act("recipe", "makes", { g: "700" }); await a.act("recipe", "per", { what: "100g" });
    await a.act("recipe", "addIngredient", { scan: false }); await a.act("add", "add", { id: "oats" }); await a.back(); assert.equal(r().ingredients.length, 2); await a.act("recipe", "openIngredient", { id: r().ingredients[1].id }); await a.act("amount", "more"); await a.act("amount", "save"); await a.act("recipe", "removeIngredient", { id: r().ingredients[1].id });
    await a.act("recipe", "save"); assert.equal(r().changed, false); await a.act("recipe", "addToMeal"); await a.back(); await a.act("recipe", "delete"); await a.answer(true); await a.undo(); assert.equal(a.data("recipes").recipes.length, 1);
    await a.open({ name: "recipe", recipeId: "bowl" }); await a.act("recipe", "name", { text: "Changed" }); await a.act("recipe", "leave"); await a.undo(); assert.equal(r().name, "Changed"); await a.close(); await a.open({ name: "recipe", recipeId: "bowl" }); await a.act("recipe", "cook"); assert.equal(a.data("cook").step, "cook");
  },
  async "a-cook-you-walk-away-from"(a) {
    await start(a); await a.view("fridge"); const c = () => a.data("cook"), on = () => a.data("fridge").cooking;
    await a.open({ name: "cook", recipeId: "bowl" }); await a.act("cook", "leave"); assert.equal(on().length, 0, "only looked at");
    await a.open({ name: "cook", recipeId: "bowl" }); const [first] = c().ingredients, was = c().serves, kcal = c().total.kcal, n = c().ingredients.length;
    await a.act("cook", "scale", { by: "double" }); assert.equal(c().serves, was * 2); assert.ok(Math.abs(c().total.kcal - kcal * 2) <= 1); assert.equal(c().recipe.changed, false); assert.equal(c().ingredients[0].recipe, null);
    await a.act("cook", "openIngredient", { id: first.id }); await a.act("amount", "more"); await a.act("amount", "save"); assert.match(c().ingredients[0].recipe, /^recipe /); assert.equal(c().recipe.changed, true);
    await a.act("cook", "removeIngredient", { id: first.id }); assert.equal(c().ingredients.length, n - 1); await a.undo(); assert.equal(c().ingredients[0].id, first.id);
    await a.act("cook", "swapIngredient", { id: first.id }); assert.equal(a.data("add").swaps, first.name); await a.act("add", "search", { text: "oats" }); await a.act("add", "add", { id: "oats" });
    assert.equal(c().ingredients.length, n); assert.match(c().ingredients[0].recipe, /^for /); assert.equal(c().ingredients[0].id, first.id);
    await a.act("cook", "leave"); assert.equal(on().length, 1); await a.open({ name: "cook", stove: on()[0].id }); assert.equal(c().serves, was * 2); assert.match(c().ingredients[0].recipe, /^for /); await a.act("cook", "leave");
    await a.act("fridge", "discard", { cooking: on()[0].id }); assert.equal(on().length, 0); await a.undo(); assert.equal(on().length, 1);
    await a.open({ name: "recipe", recipeId: "bowl" }); assert.equal(a.data("recipe").cooking, true); await a.act("recipe", "cook"); assert.equal(c().serves, was * 2);
    await a.act("cook", "discard"); assert.equal(on().length, 0); await a.undo(); assert.equal(c().serves, was * 2); await a.act("cook", "scale", { by: "half" }); assert.equal(c().serves, was);
    await a.act("cook", "weigh"); for (const key of "900") await a.act("cook", "weight", { key }); await a.act("cook", "next", {}); await a.act("cook", "finish"); assert.equal(on().length, 0); assert.equal(a.data("fridge").pots.length, 2);
    const made = a.data("fridge").pots.at(-1); await a.open({ name: "cook", cookId: made.id }); await a.act("cook", "name", { text: "Renamed" }); await a.act("cook", "leave"); assert.match(a.last("say").text, /not saved/); await a.undo(); assert.equal(c().name, "Renamed"); await a.act("cook", "save");
    await a.view("recipes"); await a.act("recipes", "duplicate", { recipe: "bowl" }); assert.match(a.data("recipe").name, / copy$/); await a.act("recipe", "scale", { by: "double" }); await a.act("recipe", "save"); await a.act("recipe", "swapIngredient", { id: a.data("recipe").ingredients[0].id }); await a.act("add", "search", { text: "" }); assert.equal(a.data("add").recipes.some(x => x.id === a.data("recipe").id), false, "never an ingredient of itself"); await a.act("add", "search", { text: "oats" }); await a.act("add", "open", { id: "oats" }); assert.equal(a.data("recipe").changed, true); assert.equal(a.data("recipe").ingredients[0].name, a.data("recipe").ingredients.find(i => /oat/i.test(i.name)).name); await a.act("recipe", "save");
    await a.act("recipe", "duplicate"); await a.act("recipe", "leave"); await a.close();
    assert.equal(a.data("recipes").recipes.length, 2); await a.act("recipes", "delete", { recipe: "bowl" }); await a.answer(true); assert.equal(a.data("recipes").recipes.length, 1); await a.undo(); assert.equal(a.data("recipes").recipes.length, 2);
  },
  async "a-pot-start-to-finish"(a) {
    await start(a); await a.view("fridge"); await a.open({ name: "cook", recipeId: "bowl" }); const c = () => a.data("cook");
    await a.act("cook", "name", { text: "Big bowls" }); await a.act("cook", "serves", { n: 5 }); await a.act("cook", "saveRecipe", { on: true }); await a.act("cook", "addIngredient"); await a.act("add", "add", { id: "oats" }); await a.back(); await a.act("cook", "openIngredient", { id: c().ingredients[0].id }); await a.back(); await a.act("cook", "removeIngredient", { id: c().ingredients[2].id });
    await a.act("cook", "weigh"); await a.act("cook", "back"); await a.act("cook", "weigh"); for (const key of "1500") await a.act("cook", "weight", { key }); await a.act("cook", "next", {}); await a.act("cook", "finish"); const pot = a.data("fridge").pots.find(p => p.name === "Big bowls"); assert.equal(pot.left, 5);
    await a.open({ name: "cook", cookId: pot.id }); await a.act("cook", "name", { text: "Bigger bowls" }); await a.act("cook", "save"); await a.close();
    await a.open({ name: "eatCook", cookId: pot.id }); await a.act("eatCook", "portions", { to: 2 }); await a.act("eatCook", "less"); await a.act("eatCook", "unit", { label: "g" }); await a.act("eatCook", "count", { to: 150 }); assert.equal(a.data("eatCook").taking.g, 150); await a.close();
    await a.open({ name: "reconcile", cookId: pot.id }); await a.act("reconcile", "left", { g: 900 }); await a.act("reconcile", "went", { how: "split" }); await a.act("reconcile", "day", { date: a.data("reconcile").days[0].date }); await a.act("reconcile", "eaten", { g: 300 }); assert.equal(a.data("reconcile").valid, true); await a.act("reconcile", "apply"); assert.equal(a.data("fridge").pots.find(p => p.id === pot.id).leftG, 900);
    await a.open({ name: "cook", cookId: "pot" }); await a.act("cook", "delete"); await a.answer(true); assert.equal(a.data("fridge").pots.length, 1); await a.open({ name: "cook", recipeId: "bowl" }); await a.act("cook", "leave");
  },
  async "your-own-foods"(a) {
    await start(a); await a.open({ name: "meal", at: NOW }); await a.act("meal", "add"); await a.act("add", "scan", { on: true }); await a.act("add", "barcode", { code: "9300675024235" }); const f = () => a.data("food");
    await a.act("food", "set", { name: "Bar", brand: "Someone" }); await a.act("food", "label", { kcal: 200, p: 10, c: 20, f: 8, perAmt: 1, perUnit: "serving", serving: 50, servingUnit: "g" }); assert.equal(Math.round(f().per100.kcal), 400); await a.act("food", "servings", { list: [{ label: "half", amt: 25 }] }); await a.act("food", "save"); await a.close();
    await a.open({ name: "meal", at: NOW }); await a.act("meal", "add", { scan: true }); await a.act("add", "barcode", { code: "9300675024235" }); assert.equal(a.data("amount").name, "Bar"); assert.ok(a.data("amount").packless); await a.act("amount", "scanPack"); await a.back(); await a.act("amount", "pack", { is: "can", amt: 410 }); assert.deepEqual([a.data("amount").packless, a.data("amount").unit, a.data("amount").count, a.data("amount").reads], [false, "can", 1, "410 g"]); await a.close(); await a.open({ name: "meal", at: NOW }); await a.act("meal", "add"); await a.act("add", "search", { text: "Nothing" }); await a.act("add", "custom"); assert.equal(f().name, "Nothing"); await a.close();
    await a.open({ name: "food", then: "log" }); await a.act("food", "label", { kcal: 300, p: 5, c: 30, f: 10 }); assert.equal(f().once.allowed, true); await a.act("food", "addOnce"); await a.close();
    await a.open({ name: "food" }); await a.act("food", "scanLabel"); await a.close(); await a.open({ name: "scan", target: "log" }); await a.act("scan", "typeIn"); await a.close(); await a.open({ name: "scan", target: "log" }); await a.act("scan", "code", { code: "9310072000282" }); assert.equal(f().barcode, "9310072000282"); await a.close();
    await a.open({ name: "settingsPart", part: "foods" }); await a.act("settingsPart", "search", { text: "" }); await a.act("settingsPart", "keep", { food: a.data("settingsPart").offers[0].id }); await a.act("settingsPart", "addToMeal", { food: "oats" }); await a.back(); await a.act("settingsPart", "custom"); await a.close(); await a.open({ name: "food", foodId: "oats" }); await a.act("food", "delete"); await a.answer(true);
  },
  async "a-template"(a) {
    await start(a); await a.view("workouts"); await a.open({ name: "template" }); const t = () => a.data("template"), names = () => a.data("workouts").templates.map(x => x.name).sort(), b = () => t().blocks[0];
    assert.equal(t().id, null); assert.equal(t().canSave, false); await a.act("template", "save"); assert.deepEqual(names(), ["Push"]);
    // Exercises come from the same picker a workout uses, and a set needs no figures.
    await a.act("template", "add"); assert.equal(a.data("exercise").into, "template"); await a.act("exercise", "pick", { exercise: "Pull-up" }); await a.act("exercise", "pick", { exercise: "Bench press, barbell" }); await a.act("exercise", "add"); assert.equal(t().blocks.length, 2);
    await a.act("template", "moveExercise", { block: "Bench press, barbell", to: 0 }); await a.act("template", "set", { block: b().id, set: b().sets[0].id, kg: 70, reps: 8 }); await a.act("template", "addSet", { block: b().id }); await a.act("template", "set", { block: b().id, set: b().sets[1].id, warm: true }); await a.act("template", "moveSet", { block: b().id, from: 1, to: 0 }); await a.act("template", "removeSet", { block: b().id, set: b().sets.at(-1).id });
    await a.act("template", "restAfter", { block: b().id, secs: 120 }); await a.act("template", "bar", { block: b().id, kg: 15 });
    // Plates put on are remembered for that weight on that bar; the usual ones need no remembering, and nonsense isn't kept.
    await a.act("template", "load", { block: b().id, plates: [2.5, 25] }); assert.deepEqual(b().loads, [{ kg: 70, plates: [25, 2.5] }]); await a.act("template", "load", { block: b().id, plates: [3] }); assert.equal(b().loads.length, 1); await a.act("template", "load", { block: b().id, plates: [20, 5, 2.5] }); assert.deepEqual(b().loads, []);
    // Unnamed it goes by what's in it; with a name already taken it gets a number, and the one there stays.
    await a.act("template", "name", { text: "push" }); await a.act("template", "save"); assert.deepEqual(names(), ["Push", "push 2"]); assert.equal(t().changed, false); assert.equal(t().name, "push 2");
    await a.act("template", "addExercises", { names: ["Back squat"] }); assert.equal(t().changed, true); await a.act("template", "leave"); assert.match(a.last("say").text, /Changes not saved/); await a.undo(); assert.equal(t().blocks.length, 3); await a.act("template", "removeExercise", { block: t().blocks[2].id }); assert.equal(t().changed, false);
    await a.act("template", "duplicate"); assert.equal(t().id, null); await a.act("template", "name", { text: "" }); await a.act("template", "save"); assert.deepEqual(names(), ["Bench press and Pull-up", "Push", "push 2"]); await a.act("template", "delete"); await a.answer(true); assert.equal(names().length, 2);
    await a.open({ name: "template", templateId: a.data("workouts").templates.find(x => x.name === "push 2").id }); await a.act("template", "start"); const w = a.data("workout"); assert.equal(w.name, "push 2"); assert.deepEqual(w.blocks.map(x => x.exercise), ["Bench press, barbell", "Pull-up"]); assert.equal(w.blocks[0].sets[1].kg, 70); assert.equal(w.blocks[0].restSecs, 120); assert.equal(w.sets.done, 0); await a.act("workout", "discard"); assert.match(a.last("say").text, /discarded/);
  },
  async "a-workout-in-full"(a) {
    await start(a); await a.view("workouts"); await a.act("workouts", "start"); const w = () => a.data("workout"), set = () => ({ block: w().blocks[0].id, set: w().blocks[0].sets[0].id });
    await a.open({ name: "exercise", workoutId: w().id }); const x = () => a.data("exercise"); await a.act("exercise", "gear", { is: "barbell" }); await a.act("exercise", "search", { text: "bench" }); await a.act("exercise", "openMovement", { id: x().parts[0].movements[0].id }); await a.act("exercise", "pick", { exercise: "Bench press, barbell" }); await a.act("exercise", "add"); assert.equal(w().blocks.length, 1);
    await a.act("workout", "addSet", { block: w().blocks[0].id }); await a.act("workout", "moveSet", { block: w().blocks[0].id, from: 0, to: 1 }); await a.act("workout", "set", { ...set(), kg: 80, reps: 5, kind: "drop" }); await a.act("workout", "tick", set()); await a.act("workout", "rest", { secs: 90 }); await a.act("bar", "skipRest"); assert.equal(w().rest, null);
    await a.act("workout", "pause"); assert.equal(a.data("bar").workout.status, "paused"); await a.act("bar", "pauseWorkout");
    await a.open({ name: "exercise", workoutId: w().id }); await a.act("exercise", "search", { text: "Zercher march" }); await a.act("exercise", "create"); const n = "newExercise"; await a.act(n, "part", { is: "legs" }); await a.act(n, "gear", { is: "Barbell" }); await a.act(n, "grip", { is: "Close" }); await a.act(n, "tracks", { is: "load" }); await a.act(n, "oneSide", { on: true }); await a.act(n, "muscles", { are: ["Quads"] }); await a.act(n, "variantOf", {}); await a.act(n, "name", { text: "Zercher marches" }); await a.act(n, "save"); assert.equal(w().blocks.length, 2);
    await a.act("workout", "saveAsTemplate"); await a.clock(NOW + 20 * 6e4); await a.act("workout", "finish"); await a.view("workouts"); const done = a.data("workouts").history[0].id;
    await a.open({ name: "workout", workoutId: done }); await a.act("workout", "again"); await a.act("workout", "discard"); assert.match(a.last("say").text, /discarded/); await a.view("workouts"); await a.act("workouts", "again", { workout: "t5" }); await a.act("workout", "discard"); assert.match(a.last("say").text, /discarded/);
    await a.view("workouts"); await a.act("workouts", "saveAsTemplate", { workout: "t5" }); assert.match(a.last("say").text, /Updated Push/); await a.act("workouts", "deleteTemplate", { template: "push" }); await a.answer(true); await a.undo(); await a.open({ name: "workout", workoutId: done }); await a.act("workout", "delete"); await a.answer(true); assert.equal(a.data("workouts").history.length, 6);
    await a.open({ name: "exercisePage", exercise: "Bench press, barbell" }); await a.act("exercisePage", "measure", { is: a.data("exercisePage").measures.at(-1).measure }); await a.act("exercisePage", "range", { days: "365" });
  },
  async "plans-and-goals"(a) {
    await start(a); await a.open({ name: "goals" }); const g = () => a.data("goals"); await a.act("goals", "weight", { kg: 82 }); await a.act("goals", "date", { on: "2027-04-01" }); await a.act("goals", "hold", { what: "date" }); await a.act("goals", "gap", { kcal: -400 }); await a.act("goals", "slide", { pct: -0.8, until: g().endsOn }); await a.act("goals", "slide", { pct: -0.4 }); await a.act("goals", "unit", { is: "kJ" }); await a.act("goals", "activity", { is: 1.55 }); await a.act("goals", "waist", { cm: 84 }); await a.act("goals", "bodyFat", { pct: 20 }); assert.equal(g().activity, 1.55); await a.act("goals", "split", { to: { p: 40, c: 30, f: 30 } }); assert.equal(g().split.p, 40); await a.act("goals", "queue", { on: true }); assert.equal(g().queued, true); await a.close();
    await a.open({ name: "pastGoals" }); await a.act("pastGoals", "open", { goal: "g1" }); await a.act("goalReview", "step", { by: 1 }); await a.close(); await a.open({ name: "endGoal" }); await a.act("endGoal", "after", { what: "new" }); await a.act("endGoal", "end"); await a.close();
    await a.open({ name: "training" }); const t = () => a.data("training"); await a.act("training", "split", { is: "full" }); await a.act("training", "rate", { to: 1 }); const w = t().week[0], x = { workout: w.name, exercise: w.exercises[0].exercise }; await a.act("training", "sets", { ...x, to: 5 }); assert.equal(t().week[0].exercises[0].sets, 5); await a.act("training", "drop", x); await a.act("training", "addTo", { workout: w.name }); await a.close();
    await a.view("trends"); await a.act("trends", "habit", { of: "weight" }); await a.act("trends", "begin", { what: "weight" }); await a.act("weigh", "context", { is: "bed" }); await a.act("weigh", "more"); await a.act("weigh", "less"); await a.close(); await a.view("month"); await a.act("month", "earlier"); await a.act("month", "later");
    await a.view("trends"); assert.equal(a.data("trends").noGoalDays, 0); await a.view("day"); assert.equal(a.data("day").goalOver, null, "only today asks"); await a.go({ type: "DATE", date: a.data("day").date.slice(0, 8) + "23" }); assert.equal(a.data("day").goalOver.status, "stopped"); await a.act("day", "next", { is: "later" }); await a.act("day", "goOn"); assert.equal(a.data("day").goalOver, null);
  },
  async "settings"(a) {
    await start(a); const s = "settingsPart", part = p => a.open({ name: s, part: p }), now = () => a.data(s);
    await part("you"); await a.act(s, "you", { age: 31, activity: 1.375 }); assert.equal(now().age, 31); await a.close();
    await part("body"); await a.act(s, "bodyFat", { pct: 20 }); await a.act(s, "waist", { cm: 88 }); await a.act(s, "reading", { pct: 18.5, method: "dexa" }); assert.equal(now().readings.length, 1); await a.close();
    await part("weighing"); await a.act(s, "wake", { at: "06:15" }); await a.act(s, "reminder", { on: false }); assert.equal(now().wakeTime, "06:15"); await a.close(); await part("notifications"); await a.act(s, "notify", { of: "budget", on: false }); await a.act(s, "mealTime", { meal: "Lunch", at: "13:00" }); assert.equal(now().mealTimes.find(m => m.meal === "Lunch").at, "13:00"); await a.close();
    await part("display"); await a.act(s, "unit", { is: "kJ" }); assert.equal(a.last("at").unit, "kJ"); await a.act(s, "font", { is: "inter" }); assert.equal(a.data(s).font, "inter"); await a.act(s, "font", { is: "geist" }); await a.close(); await part("data"); await a.act(s, "sendLabels", { on: false }); await a.act(s, "exportEarlier"); await a.close();
    await a.act("bar", "openPlus"); const plus = a.data("bar").plus[0].label; await a.act("bar", "plus", { label: plus }); await a.close();
  },
  async "first-run"(a) {
    await a.view("recipes"); await a.act("recipes", "start", { from: a.data("recipes").starters[0].name }); assert.ok(a.data("recipe").ingredients.length); await a.close();
    await a.tell({ type: "go", event: { type: "OPEN", sheet: { name: "settings", first: true } } }); const s = "settings"; await a.act(s, "you", { sex: "f", age: 28, heightCm: 168, unit: "kJ" }); assert.equal(a.data(s).canGoOn, false); await a.act(s, "weight", { kg: 64.5 }); await a.act(s, "bodyFat", { pct: 25 }); await a.act(s, "waist", { cm: 74 }); assert.equal(a.data(s).canGoOn, true); await a.act(s, "done"); assert.ok(a.data("goals"));
    await a.close(); await a.open({ name: "settings", first: true }); await a.act(s, "leave"); await a.view("trends"); await a.act("trends", "go", { to: "weight" });
  },
  async "refusals"(a) {
    const no = async m => { const out = await a.tell(m); assert.equal(out.at(-1)?.type, "refused", JSON.stringify(m)); };
    await start(a); await a.view("fridge"); const id = a.last("at").screens[0].id;
    await no({ type: "act", screen: id, name: "eat", ref: 1 }); await no({ type: "act", screen: id, name: "eat", args: { pot: 5 }, ref: 2 }); await no({ type: "act", screen: id, name: "eat", args: { pot: "pot", twice: true }, ref: 3 }); await no({ type: "act", screen: id, name: "constructor", ref: 4 }); await no({ type: "act", screen: 999, name: "eat", ref: 5 }); await no({ type: "answer", id: 1, yes: true, ref: 6 }); await no({ type: "action", id: 999, ref: 7 }); await no({ type: "dance", ref: 8 });
    await a.open({ name: "settingsPart", part: "data" }); const out = await a.act("settingsPart", "export"); assert.ok(JSON.parse(out.find(o => o.type === "result").value.json));
    const whole = (await a.act("settingsPart", "backup")).find(o => o.type === "result").value; assert.match(whole.name, /^jaskfit-.*\.zip$/); assert.match(whole.file, /^data:application\/zip;base64,/); await a.act("settingsPart", "restoreFile", { file: whole.file }); assert.match(a.last("say").text, /^Restored \d+ entries$/); await a.act("settingsPart", "restoreFile", { file: "data:text/plain;base64,aGk=" }); assert.match(a.last("say").text, /^Couldn't restore/);
  },
};
