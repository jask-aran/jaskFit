// Records protocol/*.jsonl by holding each conversation with this core. Read the diff: a changed line is a changed app.
import { writeFileSync } from "node:fs";
import { talk } from "./talk.mjs";
import { CONVERSATIONS, NOW } from "./conversations.mjs";

export async function hold(conversation) {
  const { say, end } = talk(), log = [], outs = [];
  const tell = async m => { log.push({ in: m }); const out = await say(m); for (const o of out) { outs.push(o); log.push({ out: o }); } return out; };
  await tell({ boot: { now: NOW } });
  const last = type => outs.findLast(o => o.type === type), screenId = name => name === "bar" ? 0 : last("at").screens.findLast(s => s.name === name)?.id;
  const app = {
    tell, last, data: name => outs.findLast(o => o.type === "screen" && o.id === screenId(name))?.data,
    go: event => tell({ type: "go", event }), view: view => tell({ type: "go", event: { type: "VIEW", view } }), open: sheet => tell({ type: "go", event: { type: "OPEN", sheet } }), close: () => tell({ type: "go", event: { type: "CLOSE" } }), back: () => tell({ type: "go", event: { type: "BACK" } }),
    act: async (screen, name, args) => { const id = screenId(screen); if (id === undefined) throw new Error(`${screen} isn't open for ${name}`); const out = await tell({ type: "act", screen: id, name, ...(args ? { args } : {}) }); const no = out.find(o => o.type === "refused"); if (no) throw new Error(`${screen}.${name}: ${no.why}`); return out; },
    undo: () => tell({ type: "action", id: last("say").id }), answer: yes => tell({ type: "answer", id: last("ask").id, yes }), clock: ms => tell({ clock: ms }),
  };
  try { await conversation(app); } finally { end(); }
  return log;
}
if (import.meta.main) {
  const only = process.argv.slice(2);
  await Promise.all(Object.entries(CONVERSATIONS).filter(([name]) => !only.length || only.includes(name)).map(async ([name, c]) => {
    try { const log = await hold(c); writeFileSync(`protocol/${name}.jsonl`, log.map(l => JSON.stringify(l)).join("\n") + "\n"); console.log(name.padEnd(22), log.filter(l => l.in).length + " in,", log.filter(l => l.out).length + " out"); }
    catch (e) { process.exitCode = 1; console.error(name, "didn't go as written:", e.message, e.stack.split("\n").find(l => l.includes("conversations.mjs"))?.trim() ?? ""); }
  }));
}
