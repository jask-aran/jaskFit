import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, posix } from "node:path";
import ts from "typescript";

// Parse the actual TS/TSX import and re-export declarations. A type-only
// edge does not execute another module at startup.
const root = new URL("../src/", import.meta.url);
const files = readdirSync(root, { recursive: true }).filter(p => /\.tsx?$/.test(p));
const moduleName = path => path.slice(0, -extname(path).length).replaceAll("\\", "/");
const graph = new Map(files.map(f => [moduleName(f), new Set()]));
const external = new Map();
const effects = [];
const browserApis = new Set(["fetch", "window", "document", "navigator", "indexedDB", "localStorage", "sessionStorage", "XMLHttpRequest", "WebSocket"]);
for (const f of files) {
  const source = ts.createSourceFile(f, readFileSync(new URL(f, root), "utf8"), ts.ScriptTarget.Latest);
  const owner = moduleName(f);
  if (owner.startsWith("domain/")) {
    function inspect(node) {
      if (ts.isIdentifier(node) && browserApis.has(node.text)) effects.push(owner + " -> " + node.text);
      ts.forEachChild(node, inspect);
    }
    inspect(source);
  }
  for (const stmt of source.statements) {
    if (ts.isImportDeclaration(stmt)) {
      if (stmt.importClause?.isTypeOnly) continue;
      const spec = stmt.importClause?.namedBindings;
      if (!stmt.importClause?.name && spec && ts.isNamedImports(spec) &&
          spec.elements.length && spec.elements.every(e => e.isTypeOnly)) continue;
    } else if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly) continue;
    } else continue;
    const request = stmt.moduleSpecifier;
    if (!request || !ts.isStringLiteral(request)) continue;
    const dep = request.text;
    if (!dep.startsWith(".")) {
      const names = external.get(owner) ?? new Set();
      names.add(dep);
      external.set(owner, names);
      continue;
    }
    const key = posix.normalize(join(dirname(owner), dep).replaceAll("\\", "/"));
    if (graph.has(key)) graph.get(owner).add(key);
  }
}

test("domain calculations have no runtime imports from storage, services or rendering", () => {
  const modules = [...graph.keys()].filter(k => k.startsWith("domain/"));
  assert.ok(modules.includes("domain/entry") && modules.includes("domain/energy"));
  const deps = modules.flatMap(k => [...graph.get(k), ...external.get(k) ?? []]
    .filter(dep => !dep.startsWith("domain/")).map(dep => k + " -> " + dep));
  assert.deepEqual(deps, []);
  assert.deepEqual(effects, []);
});

test("the source has no circular static runtime dependencies", t => {
  const done = new Set();
  function visit(module, path) {
    if (done.has(module)) return;
    assert.ok(!path.includes(module), [...path, module].join(" -> "));
    for (const dep of graph.get(module)) visit(dep, [...path, module]);
    done.add(module);
  }
  for (const module of graph.keys()) visit(module, []);
  const count = name => [...graph.values()].filter(imports => imports.has(name)).length;
  t.diagnostic(`${graph.size} modules, ${[...graph.values()].reduce((n, deps) => n + deps.size, 0)} static runtime edges. Direct importers of store/store: ${count("store/store")}, ctx: ${count("ctx")}, draft: ${count("sheets/draft")}, mealDraft: ${count("sheets/mealDraft")}.`);
});

test("the session owns the document planner and storage adapters", () => {
  const privateModules = new Set(["store/documents", "store/backend"]);
  const consumers = [...graph].filter(([, dependencies]) =>
    [...dependencies].some(d => privateModules.has(d))).map(([name]) => name);
  assert.deepEqual(consumers, ["store/session"]);
  assert.ok(!graph.get("store/session").has("store/store"));
});

// The layers, bottom up. Everything under app is the app without a face: another UI reads the same models, runs the
// same actions and connects its own port. Type-only imports count here too, so the logic doesn't even know a UI's types.
const imports = files.flatMap(f => [...readFileSync(new URL(f, root), "utf8").matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)]
  .map(([, dep]) => ({ from: moduleName(f), to: dep.startsWith(".") ? posix.normalize(join(dirname(f), dep).replaceAll("\\", "/")) : dep })));
const isUi = m => /^(ui|sheets|screens)\//.test(m) || m === "App", crossing = (from, to) => imports.filter(i => from(i.from) && to(i.to)).map(i => i.from + " -> " + i.to);

test("the app's logic knows nothing of the UI that shows it", () => {
  assert.deepEqual(crossing(m => /^(domain|machines|store|services|app|core|port$)/.test(m), to => isUi(to) || /^(@\/|lucide|solid-js\/web|.*\.css$)/.test(to)), []);
});

test("every screen is drawn from its contract, never from what's behind it", () => {
  // App.tsx holds a page that's out of sight, and says whether the log has loaded.
  assert.deepEqual(crossing(m => isUi(m) && m !== "App", to => /^app\/(models\/|log$|trends$)/.test(to)), []);
});

test("the UI reaches saved data and the phone only through app", () => {
  assert.deepEqual(crossing(isUi, to => /^(store|services)\//.test(to)), []);
});
