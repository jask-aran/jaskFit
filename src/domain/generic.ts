// Common foods, bundled so search finds them with no network. Per 100 g (100 ml for milk), approximate reference
// values. Staples that change weight when cooked come as a raw / cooked pair, so either can be weighed.
// Tapping one copies it into your foods (source "estimate"), where it can be corrected like any other.
import type { Food } from "./types";

type G = [name: string, kcal: number, p: number, c: number, f: number, base?: "ml"];
const LIST: G[] = [
  ["White rice, raw", 360, 6.7, 79, 0.6], ["White rice, cooked", 130, 2.7, 28, 0.3],
  ["Brown rice, raw", 370, 7.9, 77, 2.9], ["Brown rice, cooked", 123, 2.7, 26, 1],
  ["Basmati rice, raw", 356, 8, 78, 0.6], ["Basmati rice, cooked", 121, 3.5, 25, 0.4],
  ["Pasta, dry", 371, 13, 75, 1.5], ["Pasta, cooked", 158, 5.8, 31, 0.9],
  ["Rolled oats, dry", 379, 13, 68, 6.5], ["Oats, cooked with water", 71, 2.5, 12, 1.5],
  ["Quinoa, raw", 368, 14, 64, 6.1], ["Quinoa, cooked", 120, 4.4, 21, 1.9],
  ["Lentils, dry", 352, 25, 63, 1.1], ["Lentils, cooked", 116, 9, 20, 0.4],
  ["Chickpeas, canned, drained", 139, 7, 23, 2.6],
  ["Potato, raw", 77, 2, 17, 0.1], ["Potato, boiled", 87, 1.9, 20, 0.1],
  ["Sweet potato, raw", 86, 1.6, 20, 0.1], ["Sweet potato, baked", 90, 2, 21, 0.2],
  ["Chicken breast, raw", 120, 22.5, 0, 2.6], ["Chicken breast, cooked", 165, 31, 0, 3.6],
  ["Chicken thigh, raw, skinless", 121, 19.7, 0, 4.1], ["Chicken thigh, cooked, skinless", 179, 24.8, 0, 8.2],
  ["Beef mince 5% fat, raw", 137, 21, 0, 5], ["Beef mince 5% fat, cooked", 185, 28, 0, 7.5],
  ["Beef mince 20% fat, raw", 254, 17, 0, 20], ["Beef mince 20% fat, cooked", 272, 26, 0, 18],
  ["Beef steak, raw", 155, 21, 0, 7.5], ["Beef steak, cooked", 217, 29, 0, 11],
  ["Pork loin, raw", 143, 21, 0, 6.3], ["Pork loin, cooked", 196, 27, 0, 9],
  ["Salmon, raw", 208, 20, 0, 13], ["Salmon, cooked", 206, 22, 0, 12],
  ["Tuna, canned in water", 116, 26, 0, 0.8], ["White fish, cooked", 105, 23, 0, 1],
  ["Prawns, cooked", 99, 24, 0.2, 0.3], ["Tofu, firm", 144, 15.8, 2.8, 8.7],
  ["Egg, whole", 143, 12.6, 0.7, 9.5], ["Egg white", 52, 10.9, 0.7, 0.2],
  ["Milk, full cream", 64, 3.3, 4.8, 3.5, "ml"], ["Milk, skim", 35, 3.5, 5, 0.1, "ml"],
  ["Greek yoghurt, plain", 97, 9, 4, 5], ["Greek yoghurt, non-fat", 59, 10.3, 3.6, 0.4],
  ["Cheddar cheese", 403, 25, 1.3, 33], ["Mozzarella", 280, 28, 3.1, 17], ["Feta", 264, 14, 4.1, 21],
  ["Cottage cheese", 98, 11, 3.4, 4.3], ["Butter", 717, 0.9, 0.1, 81], ["Olive oil", 884, 0, 0, 100],
  ["Peanut butter", 588, 25, 20, 50], ["Almonds", 579, 21, 22, 50], ["Walnuts", 654, 15, 14, 65],
  ["Bread, white", 265, 9, 49, 3.2], ["Bread, wholemeal", 247, 13, 41, 3.4], ["Tortilla wrap", 310, 8, 52, 7.5],
  ["Banana", 89, 1.1, 23, 0.3], ["Apple", 52, 0.3, 14, 0.2], ["Orange", 47, 0.9, 12, 0.1],
  ["Blueberries", 57, 0.7, 14, 0.3], ["Strawberries", 32, 0.7, 7.7, 0.3], ["Avocado", 160, 2, 8.5, 14.7],
  ["Broccoli", 34, 2.8, 7, 0.4], ["Spinach", 23, 2.9, 3.6, 0.4], ["Carrot", 41, 0.9, 10, 0.2],
  ["Tomato", 18, 0.9, 3.9, 0.2], ["Onion", 40, 1.1, 9.3, 0.1], ["Capsicum", 31, 1, 6, 0.3],
  ["Mushrooms", 22, 3.1, 3.3, 0.3], ["Frozen peas", 81, 5.4, 14, 0.4], ["Corn kernels", 86, 3.3, 19, 1.4],
  ["Honey", 304, 0.3, 82, 0], ["Sugar", 387, 0, 100, 0], ["Dark chocolate 70%", 598, 7.8, 46, 43],
  ["Whey protein powder", 400, 80, 8, 6],
];

export const GENERIC: Food[] = LIST.map(([name, kcal, p, c, f, base]) => ({
  id: "gen-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, ""),
  name, base: base ?? "g", per: { kcal, p, c, f }, units: [], source: "estimate",
}));
