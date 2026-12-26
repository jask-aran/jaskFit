import { createMemo } from "solid-js";
import { cookPer100, mealTitle, mealTotal, ofGrams } from "../domain/calc";
import { copy, entryUnits, fmtQty, fromFood, isDish, macrosOf, rawG } from "../domain/entry";
import { PACKS, amountShort, portionG, potServes, takenText, unitLabel } from "../domain/amount";
import { useEditors } from "../app/editors";
import { canFinishCook, canHalve } from "../machines/cook";
import { haptic as feel } from "../port";
import { mealAtTime } from "../app/mealEditor";
import { searchCommon } from "../domain/foodSearch";
import { HANDS, LIKE, per100Of } from "../domain/estimate";
import type { Label } from "../domain/label";
import type { Entry, Food, Macros, WeighContext } from "../domain/types";
import type { Sheet } from "../machines/app";
import { resolvePhoto } from "../services/photos";
import { state } from "../app/log";
import { building, date, logTime, open, today, unit } from "../app/nav";
import { phase, startKg } from "../app/goals";
import { takeOut } from "../app/takeOut";
import { addFoodModel, type Pick } from "../app/models/addFood";
import { amountModel } from "../app/models/amount";
import { monthModel, rangeHeaderModel, weekModel } from "../app/models/calendar";
import { cookModel } from "../app/models/cook";
import { dayModel } from "../app/models/day";
import { by, estimateModel, kj, setKj } from "../app/models/estimate";
import { foodEditModel } from "../app/models/foodEdit";
import { ingredientsModel } from "../app/models/ingredients";
import { mealModel } from "../app/models/meal";
import { recipeModel } from "../app/models/recipe";
import { scanModel } from "../app/models/scan";
import { weighForModel, weighModel } from "../app/models/small";
import { BAND, potOf } from "./kitchen";
import { goalOver } from "./goals";
import { act, blobOf, bool, dataUrlOf, foodRow, gives, int, lib, list, macros, maybe, num, obj, one, orUndefined, picture, str, type Contract } from "./contract";

type Of<N extends Sheet["name"]> = Extract<Sheet, { name: N }>;
/** A saved food as a row: where it came from, and what its usual amount is and comes to. */
const foodOf = (f: Food) => { const e = fromFood(f);
  return { id: f.id, name: f.name, brand: f.brand ?? null, from: f.id.startsWith("gen-") ? "common" as const : f.barcode ? "scanned" as const : null, per: f.base === "serving" ? f.units[0]?.label ?? "serving" : `${e.amt} ${f.base}`, ...macros(macrosOf(e)) }; };

type Line = { kind: "cook"; id: string; name: string; portions: number | null; cookedG: number } | Omit<ReturnType<typeof foodRow>, "amount"> & { kind: "food"; meal: string; amount: string | null };
export const day = () => {
  const over = goalOver(), m = dayModel(), mealOf = (id: string) => m.dv().meals.find(x => x.id === id);
  // On the day a food says how much only where its name doesn't: a dish, or so many of something.
  const much = (e: Entry) => e.src.kind === "cook" ? takenText(e, lib()) : isDish(e) || e.unit ? fmtQty(e, entryUnits(e, state.foods, state.recipes)) : null;
  return {
    show: () => ({ date: date(), isToday: m.isToday(), eaten: macros(m.dv().total), target: { ...macros(m.ref()), estimated: m.ref().est }, trendKg: m.kg() ?? null, trendWeekKg: m.tr(), weighedKg: m.lastW()?.kg ?? null, photo: m.lastW()?.photos[0] ?? null, nudge: m.nudge(), now: m.nowBand() ?? null, goalOver: m.isToday() ? over.show() : null,
      meals: m.bands().map(b => ({ name: b.name, kcal: b.total, items: b.items.flatMap((i): Line[] => i.kind === "cook" ? [{ kind: "cook", id: i.c.id, name: i.c.name, portions: potServes(i.c, state.recipes) ?? null, cookedG: i.c.cookedG }] : i.m.items.map(e => ({ kind: "food", meal: i.m.id, ...foodRow(e), amount: much(e) }))) })) }),
    acts: {
      openMeal: act({ name: BAND }, ({ name }) => open({ name: "meal", at: m.atBand(name) })),
      addTo: act({ name: BAND }, ({ name }) => { open({ name: "meal", at: m.atBand(name) }); open({ name: "add", target: "meal" }); }),
      scanInto: act({ name: BAND }, ({ name }) => { open({ name: "meal", at: m.atBand(name) }); open({ name: "add", target: "meal", scan: true }); }),
      changeAmount: act({ meal: str, food: str }, ({ meal, food }) => { const e = mealOf(meal)?.items.find(i => i.id === food); if (e) { open({ name: "meal", mealId: meal }); open({ name: "amount", entry: e, target: "meal", editing: true }); } }),
      remove: act({ meal: str, food: str }, ({ meal, food }) => { const x = mealOf(meal), e = x?.items.find(i => i.id === food); return x && e && takeOut(x, e); }),
      ...over.acts,
    },
  };
};
const dayCell = (d: ReturnType<ReturnType<typeof weekModel>["days"]>[number]) => ({ date: d.date, eaten: macros(d.total), target: d.target ? macros(d.target) : null, logged: d.meals.length > 0, meals: d.meals.map(mealTitle), trained: d.workouts.length > 0, weighedKg: d.weigh?.kg ?? null });
const average = (days: () => Parameters<typeof rangeHeaderModel>[0]["days"]) => { const h = rangeHeaderModel({ get days() { return days(); } });
  return () => ({ days: h.past().length, logged: h.logged().length, kcal: h.avg(), targetKcal: h.tgt() ?? null, over: h.over(), totalKcal: h.total(), totalTargetKcal: h.totT(), macros: (["p", "c", "f"] as const).map(k => ({ macro: k, g: h.m(k), targetG: h.mt(k) ?? null })) }); };
export const week = () => { const m = weekModel(), avg = average(m.days); return { show: () => ({ from: m.from(), days: m.days().map(dayCell), average: avg() }), acts: {} }; };
export const month = () => { const m = monthModel(), avg = average(() => m.cells().filter(d => d.date.slice(0, 7) === m.first().slice(0, 7)));
  return { show: () => ({ first: m.first(), cells: m.cells().map(d => ({ ...dayCell(d), inMonth: d.date.slice(0, 7) === m.first().slice(0, 7), photo: m.photoDays().has(d.date) })), average: avg(), goals: m.spans().map(s => ({ row: s.r, from: s.c0, to: s.c1, targetKg: s.goal.targetKg ?? null, targetDate: s.goal.targetDate ?? null, kcal: s.goal.kcal, budget: s.budget ?? null, running: s.cur })),
    picked: { date: date(), kcal: m.sel().total.kcal, targetKcal: m.sel().target?.kcal ?? null, weighIn: (w => w ? { at: w.at, kg: w.kg } : null)(m.sel().weigh),
      meals: m.sel().meals.map(x => ({ id: x.id, at: x.at, name: mealTitle(x), foods: x.items.length, kcal: mealTotal(x).kcal })), cooks: m.sel().cooks.map(c => ({ id: c.id, at: c.at, name: c.name, cookedG: c.cookedG })) } }), acts: { earlier: act(() => m.moveMonth(-1)), later: act(() => m.moveMonth(1)) } }; };

export const meal = (s: Of<"meal">) => {
  const m = mealModel(s), item = (id: string) => m.items().find(e => e.id === id), offer = (id: string) => [...m.yesterday(), ...m.often()].find(e => e.id === id);
  return {
    show: () => ({ name: m.mealAt().band, day: m.mealAt().day, id: m.meal()?.id ?? null, busy: m.busy(), total: macros(m.tot()), foods: m.items().map(e => ({ ...foodRow(e), from: m.from(e) })), yesterday: m.yesterday().map(foodRow), often: m.often().map(foodRow) }),
    acts: {
      changeAmount: act({ food: str }, ({ food }) => { const e = item(food); if (e && !m.busy()) open({ name: "amount", entry: e, target: "meal", editing: true }); }),
      remove: act({ food: str }, ({ food }) => { const e = item(food), x = m.meal(); return x && e && takeOut(x, e); }),
      addOffered: act({ food: str }, ({ food }) => { const e = offer(food); return e && m.addNow(e); }), openOffered: act({ food: str }, ({ food }) => { const e = offer(food); if (e) open({ name: "amount", entry: copy(e), target: "meal" }); }), addYesterday: act(() => m.addAll()),
      add: act({ scan: maybe(bool) }, ({ scan }) => m.add(!!scan)), moveTo: act({ name: BAND }, ({ name }) => m.moveTo(name)), saveAsRecipe: act(() => m.asRecipe()), logAgain: act(() => m.again()), delete: act(() => m.del()),
    },
  };
};
export const add = (s: Of<"add">) => {
  const m = addFoodModel(s);
  // The bundled foods that match, leaving out the ones you've saved.
  const common = createMemo(() => { if (!m.q().trim()) return { exact: true, rows: m.offered().map(f => rowOf(m.foodRow(f))) };
    const hit = searchCommon(m.db(), m.q(), 40, !m.forMeal); return { exact: hit.exact, rows: hit.foods.filter(f => !m.savedFoods().has(f.id)).map(f => rowOf(m.foodRow(f))) }; });
  // What a row says is worked out once; only its tick changes after.
  const rowOf = (x: Pick) => ({ pick: x, says: { id: x.key, name: x.name, detail: x.sub ?? "", ...macros(macrosOf(x.entry())) } });
  const ticked = ({ pick, says }: ReturnType<typeof rowOf>) => ({ ...says, added: !!m.done(pick) }), rows = (of: () => Pick[]) => createMemo(() => of().map(rowOf));
  const inRecipe = rows(m.inList), foods = rows(() => { const there = new Set(m.q().trim() ? [] : m.offered().map(f => f.id)); return m.foods().filter(x => !there.has(x.key)); }), recipes = rows(m.recipes), pots = createMemo(() => m.pots().map(pick => ({ pick, says: potOf(pick.pot!) })));
  const find = (id: string): Pick | undefined => [...m.inList(), ...m.pots(), ...m.foods(), ...m.recipes()].find(x => x.key === id) ?? (f => f && m.foodRow(f))(m.db().find(f => f.id === id));
  return {
    show: () => ({ forMeal: m.forMeal, swaps: m.swapping?.name ?? null, into: m.forMeal ? m.mealAt().band : m.cookDraft.name.trim() || building(), search: m.q(), scanning: m.scanning(), looking: m.looking() ?? null,
      inRecipe: inRecipe().map(ticked), pots: pots().map(({ pick, says }) => ({ ...says, added: !!m.done(pick) })), foods: foods().map(x => ({ ...ticked(x), cookedWith: m.cookedWith().has(x.pick.key) })), recipes: recipes().map(ticked),
      common: { exact: common().exact, rows: common().rows.map(ticked) } }),
    acts: {
      search: act({ text: str }, ({ text }) => m.setQ(text)), scan: act({ on: bool }, ({ on }) => m.setScan(on)), barcode: act({ code: str }, ({ code }) => m.barcode(code)), meal: act({ name: BAND }, ({ name }) => m.setMealAt({ day: m.mealAt().day, band: name })),
      add: act({ id: str }, ({ id }) => { const x = find(id); return x && m.quickPut(x); }), open: act({ id: str }, ({ id }) => { const x = find(id); if (x?.pot) return open({ name: "eatCook", cookId: x.key, target: s.target }); return x && m.openAmount(x); }),
      custom: act(() => m.custom()),
    },
  };
};
export const amount = (s: Of<"amount">) => {
  const m = amountModel(s);
  return { show: () => ({ name: m.e().name, about: m.sub() ?? null, into: m.where(), editing: !!s.editing, swaps: m.swaps(), count: m.n(), unit: m.u().label, reads: m.under(), valid: m.valid(), busy: m.busy(), units: m.chips().map(u => ({ label: u.label, name: unitLabel(u), weighs: m.weighs(u) })), packless: m.packless(), serving: m.serving() ?? null, packRead: m.readPack() ?? null, base: m.e().base, ...macros(m.m()) }),
    acts: { more: act(() => m.step(1)), less: act(() => m.step(-1)), count: act({ to: num }, ({ to }) => m.setN(to)), unit: act({ label: str }, ({ label }) => { const u = m.chips().find(x => x.label === label); if (u) m.pick(u); }),
      add: act({ more: maybe(bool) }, ({ more }) => m.add(!!more)), save: act(() => m.save()), remove: act(() => m.remove()), pack: act({ is: one(...PACKS), amt: num }, ({ is, amt }) => m.setPack(is, amt)), scanPack: act(() => m.scanPack()) } };
};
/** An ingredient as a row: its amount said short, and what that weighs. */
const ingredientRow = (e: Entry) => ({ ...foodRow(e), ...amountShort(e, lib()) });
const ingredientActs = (all: () => Entry[], takeOut: (id: string) => void) => ({
  openIngredient: act({ id: str }, ({ id }) => { const e = all().find(x => x.id === id); if (e) open({ name: "amount", entry: e, target: "cook", editing: true }); }),
  removeIngredient: act({ id: str }, ({ id }) => takeOut(id)),
  swapIngredient: act({ id: str }, ({ id }) => { if (all().some(x => x.id === id)) open({ name: "add", target: "cook", swap: id }); }),
});
export const recipe = (s: Of<"recipe">) => {
  const m = recipeModel(s), { takeOut } = useEditors().kitchen;
  return { show: () => ({ id: m.existing()?.id ?? null, name: m.draft.name, into: mealAtTime(logTime()).band, rawG: rawG(m.draft.ingredients) || 0, about: m.sub() ?? null, serves: m.draft.serves ?? null, makesG: m.yieldText(), weighed: m.byWeight(), per: m.per(), shown: macros(m.shown()), ingredients: m.draft.ingredients.map(ingredientRow), canHalve: canHalve(m.draft), cooking: m.cooking(), changed: m.dirty(), valid: m.ok(),
      cooks: m.cooks().map(({ c, left }) => { const g = portionG(c, state.recipes) ?? c.cookedG; return { id: c.id, at: c.at, leftG: left, left: left / g, of: potServes(c, state.recipes) ?? 1, portion: macros(ofGrams(cookPer100(c), g)) }; }) }),
    acts: { scale: act({ by: one("half", "double") }, ({ by }) => { if (by === "double" || canHalve(m.draft)) m.scaleAll(by === "half" ? 0.5 : 2); }), ...ingredientActs(() => m.draft.ingredients, takeOut), name: act({ text: str }, ({ text }) => m.setDraft("name", text)), serves: act({ n: int }, ({ n }) => m.setDraft("serves", Math.max(1, n))), makes: act({ g: str }, ({ g }) => m.changeYield(g)), per: act({ what: one("serving", "100g") }, ({ what }) => m.setPer(what)),
      addIngredient: act({ scan: maybe(bool) }, ({ scan }) => m.addIng(!!scan)), save: act({ thenCook: maybe(bool) }, ({ thenCook }) => m.save(thenCook ? "cook" : undefined)), cook: act(() => m.cookIt()), addToMeal: act(() => m.addTo()), duplicate: act(() => m.duplicate()), delete: act(() => m.del()), leave: act(() => m.leave()) } };
};
export const cook = (s: Of<"cook">) => {
  const m = cookModel(s), { takeOut } = useEditors().kitchen;
  // An ingredient, and the recipe's own amount (or the food it had) when this cook went another way.
  const row = (e: Entry) => { const r = m.planned(e); return { ...ingredientRow(e), recipe: !r ? null : r === "added" ? "added" : r.of.name === e.name ? `recipe ${amountShort(r.of, lib()).amount}` : `for ${r.of.name}` }; };
  return { show: () => ({ id: m.existing?.id ?? null, title: m.title(), about: m.sub(), step: m.step(), name: m.draft.name, serves: m.serves(), total: macros(m.tot()), ingredients: m.draft.ingredients.map(row), canHalve: canHalve(m.draft), rawG: m.flow.raw(), weight: m.pad(), cookedG: m.draft.cookedG ?? null, portionG: m.portion(), eating: m.eatN(), into: m.eatMeal().band, busy: m.busy(),
      recipe: m.opened ? { id: m.opened.id, name: m.opened.name, changed: m.changed() } : null, goneG: m.eaten(), savesRecipe: !!m.draft.saveRecipe, canWeigh: m.flow.canWeigh(), canGoOn: m.flow.canAdvance(false), canSkip: m.flow.canAdvance(true), canSave: !m.busy() && canFinishCook(m.draft, m.eaten()) }),
    acts: { scale: act({ by: one("half", "double") }, ({ by }) => { if (by === "double" || canHalve(m.draft)) m.scaleBy(by === "half" ? 0.5 : 2); }), ...ingredientActs(() => m.draft.ingredients, takeOut), name: act({ text: str }, ({ text }) => m.setDraft("name", text)), serves: act({ n: int }, ({ n }) => m.setDraft("serves", Math.max(1, n))), saveRecipe: act({ on: bool }, ({ on }) => m.setDraft("saveRecipe", on)), addIngredient: act(() => m.addIng()),
      weigh: act(() => m.goWeigh()), weight: act({ key: str }, ({ key }) => m.key(key)), next: act({ skip: maybe(bool) }, ({ skip }) => m.weighNext(!!skip)), back: act(() => m.previous()), eating: act({ portions: num }, ({ portions }) => m.setEatN(portions)), finish: act(() => m.finish()), save: act(() => m.saveExisting()), delete: act(() => m.del()), leave: act(() => m.closeAll()), discard: act(() => m.discard()) } };
};
export const estimate = () => {
  const m = estimateModel(), M = maybe(num);
  return { show: () => ({ meal: m.mealAt().band, by: by(), like: LIKE[m.like()].name, likes: LIKE.map(x => ({ name: x.name, per100: per100Of(x.per, x.split) })), size: m.size(), unit: m.label(), kj: kj(), hands: { ...m.hands }, handsAre: HANDS.map(h => ({ hand: h.k, name: h.name, of: h.of })), split: { ...m.split() }, valid: m.ok(), ...macros(m.m()) }),
    acts: { by: act({ way: one("menu", "weight", "hands", "burgers") }, ({ way }) => m.pickBy(way)), like: act({ dish: str }, ({ dish }) => { const i = LIKE.findIndex(x => x.name === dish); if (i >= 0) { m.setLike(i); m.setOwn(undefined); } }), size: act({ to: num }, ({ to }) => { m.setSize(to); }), more: act(() => m.step(1)), less: act(() => m.step(-1)), kj: act({ on: bool }, ({ on }) => setKj(on)),
      hands: act({ palm: M, cup: M, thumb: M, fist: M }, h => { for (const { k } of HANDS) if (h[k] != null) m.setHands(k, Math.max(0, h[k])); }), split: act({ p: num, c: num, f: num }, split => m.setOwn(split)), add: act(() => m.add()) } };
};
const LABEL_KEYS = ["kcal", "p", "c", "f", "perAmt", "serving"] as const;
export const food = (s: Of<"food">) => {
  const m = foodEditModel(s), M = maybe(num), inKcal = (x: Macros) => ({ ...macros(x), kcal: x.kcal / m.k });
  return { show: () => ({ id: m.orig?.id ?? null, name: m.name(), brand: m.brand(), barcode: m.barcode(), label: { ...m.l }, servings: m.servs(), // The label is in the unit it's typed in; everything worked out from it is in kcal.
      energyIn: unit(), base: m.base(), per100: inKcal(m.per100()), over: m.saved().base !== "serving" && m.over() > 103 ? m.over() : null, disagree: m.disagree() ?? null, unconfirmed: !!m.from?.unconfirmed, fromLabel: s.read ? { sure: s.read.sure } : null, valid: m.ok(), saved: !!m.from, adds: !!s.then && !m.orig, once: s.then && !m.from ? { allowed: m.canOnce(), ...macros(m.once()) } : null }),
    acts: { set: act({ name: maybe(str), brand: maybe(str), barcode: maybe(str) }, v => { if (v.name != null) m.setName(v.name); if (v.brand !== undefined) m.setBrand(v.brand ?? ""); if (v.barcode !== undefined) m.setBarcode(v.barcode ?? ""); }),
      label: act({ kcal: M, p: M, c: M, f: M, perAmt: M, serving: M, perUnit: maybe(one("g", "ml", "serving")), servingUnit: maybe(one("g", "ml")) }, v => { for (const k of LABEL_KEYS) if (v[k] !== undefined) m.setL({ [k]: v[k] ?? undefined } as Partial<Label>); if (v.perUnit) m.setL({ perUnit: v.perUnit }); if (v.servingUnit) m.setL({ servingUnit: v.servingUnit }); }),
      servings: act({ list: list(obj({ label: str, amt: num })) }, v => m.setServs(v.list)), scanLabel: act(() => m.scanLabel()), save: act(() => m.save()), addOnce: act(() => m.addOnce()), delete: act(() => m.del()) } };
};
export const scan = (s: Of<"scan">) => {
  const m = scanModel(s);
  return { show: () => ({ state: String(m.st()), looking: m.ready(), busy: m.busy(), status: m.status() ?? null, code: m.ctx().code ?? null, adding: m.ctx().food?.name ?? null, error: m.ctx().error ?? null, hasPhoto: !!m.ctx().photo, unknown: m.st() === "read" && m.ctx().read?.kind === "unknown", note: m.unknownNote(), forLabel: !!s.label, plate: m.mealItems() ? { items: m.items().map(i => ({ name: i.name, g: i.g, ...macros(ofGrams(i.per100, i.g)) })), total: macros(m.plate()) } : null }),
    acts: { code: act({ code: str }, ({ code }) => m.onCode(code)), photo: act({ dataUrl: picture }, ({ dataUrl }) => m.photo(blobOf(dataUrl))), again: act(() => m.actor.send({ type: "AGAIN" })), plateAmount: act({ i: int, g: num }, ({ i, g }) => m.setItems(l => l.map((x, k) => k === i ? { ...x, g } : x))), logPlate: act(() => m.logPlate()), typeIn: act(() => m.typeIn()) } };
};
export const weigh = () => {
  const w = weighModel(), CONTEXT = one<WeighContext>("wake", "day", "bed");
  // Each time of day has its own reading, so changing it opens that one.
  const inner = createMemo(() => weighForModel({ at: w.at, context: w.context(), setContext: w.setContext }));
  return { show: () => { const m = inner(), goal = m.goal(), g = goal?.g; return { date: m.editor.date, isToday: m.editor.date === today(), at: m.existing?.at ?? null, context: w.context(), kg: m.kg() ?? null, hintKg: m.hint() ?? null, canSave: m.editor.canSave(), saving: m.uploading(),
      // A photo added here has no id until it's saved.
      photos: m.photos().map((p, i) => ({ i, id: typeof p === "string" ? p : null })), others: m.others().map(x => ({ context: x.context ?? "wake", at: x.at, kg: x.kg })),
      from: m.from(), trend: m.tr().filter(x => x.date >= m.from()).map(x => ({ date: x.date, kg: x.kg, trend: x.trend })), trendKg: m.tr().at(-1)?.trend ?? null, weekKg: m.overWeek() ?? null, plan: m.plan(), goal: g ? { phase: phase(g), from: g.from, startKg: startKg(g) ?? null, kg: g.targetKg ?? null, date: g.targetDate ?? null } : null }; },
    acts: { context: act({ is: CONTEXT }, ({ is }) => w.setContext(is)), kg: act({ to: maybe(num) }, ({ to }) => inner().setKg(orUndefined(to))), more: act(() => inner().step(0.1)), less: act(() => inner().step(-0.1)), addPhoto: act({ dataUrl: picture }, ({ dataUrl }) => inner().add(blobOf(dataUrl))), removePhoto: act({ i: int }, ({ i }) => { const p = inner().photos()[i]; if (p) inner().editor.remove(p); }), save: act(() => inner().save()) } };
};
export const ingredients = () => {
  const m = ingredientsModel();
  return { show: () => ({ part: "foods", search: m.q(), count: state.foods.length, into: mealAtTime(logTime()).band, foods: m.foods().map(foodOf), offers: m.staple().map(foodOf) }), acts: { search: act({ text: str }, ({ text }) => m.setQ(text)), keep: act({ food: str }, ({ food: id }) => { const f = m.staple().find(x => x.id === id); return f && m.keep(f); }), custom: act(() => m.custom()), addToMeal: act({ food: str }, ({ food: id }) => { const f = state.foods.find(x => x.id === id); if (f) open({ name: "amount", entry: fromFood(f), target: "log" }); }) } };
};
/** A photo's bytes, by the id a screen gave for it. */
export const photo = gives(act({ id: str }, async ({ id }) => { const p = await resolvePhoto(id); return { id, dataUrl: p instanceof Blob ? await dataUrlOf(p) : null, url: typeof p === "string" ? p : null }; }));
