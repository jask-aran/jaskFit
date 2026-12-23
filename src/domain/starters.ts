// What an empty Kitchen offers: common foods most kitchens have, and a few recipes made of them, weighed raw. All of it
// is in the bundled food database (public/foods-db.json), by its id there, so the names and numbers are the database's.
import { fromFood } from "./entry";
import type { Entry, Food } from "./types";

const FOODS = {
  egg: "F003729", chicken: "F002594", rice: "F007682", oats: "F006143", banana: "F000262", yoghurt: "F009655", milk: "F005634", mince: "F000677",
  bread: "F001553", broccoli: "F001905", salmon: "F007857", peanut: "F006577", oil: "F006177", pasta: "F006458", sauce: "F008050",
  onion: "F006238", beans: "F000448", tomato: "F009222",
} as const;
type Key = keyof typeof FOODS;
export const STAPLES: readonly Key[] = ["egg", "oats", "banana", "milk", "chicken", "rice", "mince", "broccoli", "yoghurt", "salmon", "bread", "peanut", "oil"];
export type Starter = { name: string; serves: number; ingredients: Entry[]; foods: Food[]; yieldG?: number };
const RECIPES: readonly { name: string; serves: number; of: readonly (readonly [Key, number])[] }[] = [
  { name: "Chicken and rice", serves: 4, of: [["chicken", 600], ["rice", 300], ["broccoli", 400], ["oil", 14]] },
  { name: "Spaghetti bolognese", serves: 4, of: [["mince", 500], ["sauce", 500], ["pasta", 350], ["onion", 140], ["oil", 14]] },
  { name: "Overnight oats", serves: 1, of: [["oats", 50], ["milk", 150], ["yoghurt", 100], ["banana", 126]] },
  { name: "Chilli con carne", serves: 4, of: [["mince", 500], ["beans", 420], ["tomato", 400], ["onion", 140]] },
];

const byKey = (db: Food[]) => { const ids = new Map(db.map(f => [f.id, f])); return (k: Key): Food | undefined => ids.get(`gen-${FOODS[k]}`); };
export const staples = (db: Food[]): Food[] => STAPLES.map(byKey(db)).filter(f => !!f);
export function starters(db: Food[]): Starter[] {
  const food = byKey(db);
  return RECIPES.flatMap(({ name, serves, of }) => {
    const foods = of.map(([k]) => food(k)).filter(f => !!f);
    return foods.length === of.length ? [{ name, serves, foods, ingredients: foods.map((f, i) => fromFood(f, of[i][1], { label: "g", amt: 1 })) }] : [];
  });
}
