import { exportData, importData } from "../store/store";
import { savedLog } from "../store/session";
import { isZip, unzip, zip, type Packed } from "../domain/zip";
import { keepPhoto, dropPhotos, resolvePhoto } from "./photos";

/* Everything in one file: the log, and the photos your weigh-ins point to. A photo's name in it is its id. */
const LOG = "log.json", PHOTOS = "photos/", TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic" };
const endOf = (type: string) => Object.keys(TYPES).find(k => TYPES[k] === type) ?? "jpg";

export async function makeBackup() {
  const ids = [...new Set(savedLog().events.flatMap(e => e.kind === "weigh" ? e.photos : []))], files: Packed[] = [{ name: LOG, data: new Blob([exportData()], { type: "application/json" }) }]; let missing = 0;
  for (const id of ids) { const p = await resolvePhoto(id).catch(() => undefined); if (p instanceof Blob) files.push({ name: `${PHOTOS}${encodeURIComponent(id)}.${endOf(p.type)}`, data: p }); else missing++; }
  return { file: await zip(files), photos: files.length - 1, missing };
}

/** Adds a backup to what's here, the same way importing a log does. It's all there or, if anything's wrong, none of it is. */
export async function readBackupFile(file: Blob) {
  if (!await isZip(file)) return { ...await importData(JSON.parse(await file.text())), photos: 0 };
  const all = await unzip(file), log = all.find(f => f.name === LOG); if (!log) throw new Error("This isn't a jaskFit backup");
  const value: unknown = JSON.parse(new TextDecoder().decode(await log.read())), added: string[] = []; let photos = 0;
  try {
    for (const f of all) {
      const [, id, end] = new RegExp(`^${PHOTOS}([^/]+)\\.(\\w+)$`).exec(f.name) ?? []; if (!id || !Object.hasOwn(TYPES, end)) continue;
      const name = decodeURIComponent(id); if (await keepPhoto(name, new Blob([await f.read()], { type: TYPES[end] }))) added.push(name); photos++;
    }
    return { ...await importData(value), photos };
  } catch (error) { await dropPhotos(added).catch(() => { /* nothing points at them */ }); throw error; }
}
