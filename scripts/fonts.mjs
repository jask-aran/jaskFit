// Faces whose licence keeps them out of this public repository are fetched from their maker before a build.
// Satoshi is under the ITF Free Font License (fontshare.com/licenses/itf-ffl): it may be built into the app, but the
// file may not be passed on through a repository, nor changed (no subsetting or converting). So: the official woff2,
// as Fontshare serves it, into a folder git ignores.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const out = new URL("../src/fonts/satoshi/Satoshi.woff2", import.meta.url);
if (!existsSync(out)) {
  const css = await (await fetch("https://api.fontshare.com/v2/css?f[]=satoshi@1&display=swap")).text();
  const url = css.match(/url\('([^']+\.woff2)'\)/)?.[1];
  if (!url) throw new Error("Fontshare's stylesheet has no Satoshi woff2 in it");
  const got = await fetch(new URL(url, "https://cdn.fontshare.com"));
  if (!got.ok) throw new Error(`Satoshi: ${got.status}`);
  mkdirSync(new URL(".", out), { recursive: true });
  writeFileSync(out, Buffer.from(await got.arrayBuffer()));
  console.log("fetched Satoshi");
}
