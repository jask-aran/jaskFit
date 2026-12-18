// Forward the Conduit markup listener's delivered items to a particular Codex session.
// Start after `conduit-markup wait Codex --stay` is writing .local/markup-codex.log.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { open, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { setTimeout } from "node:timers/promises";
import path from "node:path";

const thread = process.argv[2] ?? process.env.CODEX_THREAD_ID;
if (!thread || !/^[\w-]+$/.test(thread)) throw new Error("Pass the Codex thread UUID to receive markup feedback.");
const root = process.cwd();
const log = path.join(root, ".local/markup-codex.log");
const checkpoint = path.join(root, `.local/markup-queue-${thread}.json`);
const run = promisify(execFile);
const saved = await readFile(checkpoint, "utf8").then(JSON.parse, () => ({ offset: 0 }));
let offset = saved.offset;

async function forward(line) {
  // Conduit's --stay format is a JSON envelope followed by a human-readable handoff.
  const separator = line.search(/  The person (?:sent|wrote back on) /);
  if (separator < 0) return;
  const item = JSON.parse(line.slice(0, separator));
  if (!/^[\w-]+$/.test(item.item)) throw new Error("Unexpected markup item ID");
  const itemDir = path.join(root, ".markup", item.item);
  if (existsSync(path.join(itemDir, "handled.json"))) return;
  const message = `New Conduit markup feedback (${item.item}). Please address the user's feedback below, inspect ${path.join(itemDir, "item.json")} and its pictures as needed, and respond to the item using Conduit's markup CLI when ready.\n${JSON.stringify({ comments: item.comments, replies: item.said }, null, 2)}`;
  const { stdout, stderr } = await run("codex", ["queue", "--thread", thread, "--message", message, "--resume"], { cwd: root });
  console.log(new Date().toISOString(), item.item, stdout.trim(), stderr.trim());
}

for (;;) {
  try {
    const file = await open(log, "r");
    try {
      const size = (await file.stat()).size;
      if (offset > size) offset = 0;
      let position = offset;
      let pending = Buffer.alloc(0);
      const buffer = Buffer.alloc(65536);
      while (position < size) {
        const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, size - position), position);
        if (!bytesRead) break;
        position += bytesRead;
        pending = Buffer.concat([pending, buffer.subarray(0, bytesRead)]);
        let end;
        while ((end = pending.indexOf(10)) >= 0) {
          await forward(pending.subarray(0, end).toString("utf8"));
          const next = offset + end + 1;
          await writeFile(checkpoint, JSON.stringify({ offset: next }));
          offset = next;
          pending = pending.subarray(end + 1);
        }
      }
    } finally { await file.close(); }
  } catch (error) {
    console.error(new Date().toISOString(), error instanceof Error ? error.message : String(error));
  }
  await setTimeout(1000);
}
