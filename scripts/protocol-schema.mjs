// Writes protocol/schema.json: what every screen shows (from the contracts' own types) and what each action takes (from
// the checks it runs). node --conditions=browser --import ./tests/register.mjs scripts/protocol-schema.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";

const cfg = ts.getParsedCommandLineOfConfigFile("tsconfig.json", {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic() {} });
const program = ts.createProgram(cfg.fileNames, cfg.options), ck = program.getTypeChecker(), F = ts.TypeFlags;
const file = n => program.getSourceFiles().find(s => s.fileName.endsWith("/src/core/" + n));
const exported = (n, name) => ck.getExportsOfModule(ck.getSymbolAtLocation(file(n))).find(s => s.name === name);

function schemaOf(t, seen = []) {
  if (t.flags & (F.Any | F.Unknown | F.NonPrimitive)) return {};
  if (t.flags & (F.Null | F.Undefined | F.Void)) return { type: "null" };
  if (t.isStringLiteral() || t.isNumberLiteral()) return { enum: [t.value] };
  if (t.flags & F.BooleanLiteral) return { enum: [ck.typeToString(t) === "true"] };
  if (t.flags & F.StringLike) return { type: "string" };
  if (t.flags & F.NumberLike) return { type: "number" };
  if (t.flags & F.BooleanLike) return { type: "boolean" };
  if (t.isUnion()) {
    const parts = t.types.filter(x => !(x.flags & F.Undefined)).map(x => schemaOf(x, seen)), of = parts.filter(p => p.enum).flatMap(p => p.enum), rest = [...new Map(parts.filter(p => !p.enum).map(p => [JSON.stringify(p), p])).values()];
    const all = [...(of.length === 2 && of.includes(true) && of.includes(false) ? [{ type: "boolean" }] : of.length ? [{ enum: of }] : []), ...rest]; return all.length === 1 ? all[0] : { anyOf: all };
  }
  if (seen.includes(t)) throw new Error("A screen can't show something that holds itself: " + ck.typeToString(t));
  const next = [...seen, t];
  if (ck.isTupleType(t)) { const of = ck.getTypeArguments(t).map(x => schemaOf(x, next)); return { type: "array", prefixItems: of, minItems: of.length, maxItems: of.length }; }
  if (ck.isArrayType(t)) return { type: "array", items: schemaOf(ck.getTypeArguments(t)[0], next) };
  if (t.getCallSignatures().length) throw new Error("A function can't cross: " + ck.typeToString(t) + " in " + seen.map(x => ck.typeToString(x).slice(0, 80)).at(-1));
  const properties = {}, required = [];
  for (const p of ck.getPropertiesOfType(t)) { const of = ck.getTypeOfSymbol(p); if (of.flags & (F.Undefined | F.Never)) continue; properties[p.name] = schemaOf(of, next); if (!(p.flags & ts.SymbolFlags.Optional) && !(of.isUnion() && of.types.some(x => x.flags & F.Undefined))) required.push(p.name); }
  const index = ck.getIndexTypeOfType(t, ts.IndexKind.String);
  return { type: "object", properties, required, additionalProperties: index ? schemaOf(index, next) : false };
}
const shows = contract => { const show = ck.getPropertyOfType(contract, "show"); return schemaOf(ck.getTypeOfSymbol(show).getCallSignatures()[0].getReturnType()); };
const result = t => t.getCallSignatures()[0].getReturnType(), table = name => ck.getTypeOfSymbol(exported("screens.ts", name));

globalThis.window = {}; Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
const acts = await import("../tests/protocol/acts.mjs").then(m => m.acts());
const screens = {};
for (const [name, t] of [["bar", ck.getTypeOfSymbol(exported("bar.ts", "bar"))], ...["TABS", "PUSHED"].flatMap(k => ck.getPropertiesOfType(table(k)).map(p => [(k === "TABS" && p.name === "settings" ? "settings (tab)" : p.name), ck.getTypeOfSymbol(p)]))])
  screens[name] = { shows: shows(result(t)), acts: acts[name] };
const text = JSON.stringify({ protocol: 1, out: schemaOf(ck.getDeclaredTypeOfSymbol(exported("core.ts", "Out"))), screens }, null, 1) + "\n";
if (process.argv.includes("--check")) { if (readFileSync("protocol/schema.json", "utf8") !== text) { console.error("protocol/schema.json is behind the contracts: run npm run protocol"); process.exit(1); } }
else { writeFileSync("protocol/schema.json", text); console.log(`${Object.keys(screens).length} screens, ${Object.values(screens).reduce((n, s) => n + Object.keys(s.acts).length, 0)} actions, ${Math.round(text.length / 1024)} KB`); }
process.exit(0);
