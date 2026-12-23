// What an empty Kitchen offers: common foods most kitchens have, and a few recipes made of them. All of it is in the
// bundled food database (public/foods-db.json), by its id there, so the numbers are the database's own; the names are plainer.
import { fromFood } from "./entry";
import type { Entry, Food } from "./types";

const FOODS = {
  egg: [2707152, "Egg"], chicken: [2705968, "Chicken breast, grilled"], rice: [2708402, "Rice, cooked"], oats: [2708489, "Oats"], banana: [2709224, "Banana"],
  yoghurt: [170894, "Greek yoghurt"], milk: [2705385, "Milk"], mince: [2705853, "Beef mince"], bread: [2707709, "Wholemeal bread"], broccoli: [2709643, "Broccoli"],
  salmon: [2706285, "Salmon"], peanut: [2707537, "Peanut butter"], oil: [2710186, "Olive oil"], pasta: [2708357, "Pasta, cooked"], sauce: [2709745, "Pasta sauce"],
  onion: [2709795, "Onion"], beans: [2707379, "Kidney beans"], tomato: [2709719, "Tomato"],
} as const;
type Key = keyof typeof FOODS;
export const STAPLES: readonly Key[] = ["egg", "oats", "banana", "milk", "chicken", "rice", "mince", "broccoli", "yoghurt", "salmon", "bread", "peanut", "oil"];
export type Starter = { name: string; serves: number; ingredients: Entry[]; foods: Food[]; yieldG?: number };
const RECIPES: readonly { name: string; serves: number; of: readonly (readonly [Key, number])[] }[] = [
  { name: "Chicken and rice", serves: 4, of: [["chicken", 600], ["rice", 800], ["broccoli", 400], ["oil", 14]] },
  { name: "Spaghetti bolognese", serves: 4, of: [["mince", 500], ["sauce", 500], ["pasta", 800], ["onion", 148], ["oil", 14]] },
  { name: "Overnight oats", serves: 1, of: [["oats", 50], ["milk", 150], ["yoghurt", 100], ["banana", 126]] },
  { name: "Chilli con carne", serves: 4, of: [["mince", 500], ["beans", 370], ["tomato", 500], ["onion", 148]] },
];

const byKey = (db: Food[]) => { const ids = new Map(db.map(f => [f.id, f])); return (k: Key): Food | undefined => { const f = ids.get(`gen-fdc-${FOODS[k][0]}`); return f && { ...f, name: FOODS[k][1] }; }; };
export const staples = (db: Food[]): Food[] => STAPLES.map(byKey(db)).filter(f => !!f);
/** The everyday foods under their plain names: "Egg", "Olive oil". */
export const everyday = (db: Food[]): Food[] => { let of = found.get(db); if (!of) found.set(db, of = (Object.keys(FOODS) as Key[]).map(byKey(db)).filter(f => !!f)); return of; };
// Asked for on every letter typed, and the database never changes once it's read.
const found = new WeakMap<Food[], Food[]>();
export function starters(db: Food[]): Starter[] {
  const food = byKey(db);
  return RECIPES.flatMap(({ name, serves, of }) => {
    const foods = of.map(([k]) => food(k)).filter(f => !!f);
    return foods.length === of.length ? [{ name, serves, foods, ingredients: foods.map((f, i) => fromFood(f, of[i][1], { label: "g", amt: 1 })) }] : [];
  });
}
