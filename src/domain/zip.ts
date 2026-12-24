/* A backup file is an ordinary zip, so it can be opened anywhere: the log as JSON and each photo as a picture. Nothing in
   it is squeezed (photos already are), so a big one is written and read without holding it all in memory. */
export type Packed = { name: string; data: Blob };
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crcOf = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const record = (n: number, set: [at: number, size: 2 | 4, value: number][]) => { const b = new Uint8Array(n), v = new DataView(b.buffer); for (const [at, size, value] of set) size === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true); return b; };
const LOCAL = 0x04034b50, LISTED = 0x02014b50, END = 0x06054b50, UTF8 = 0x800;

export async function zip(files: Packed[]) {
  if (files.length > 0xfffe) throw new Error("Too many photos for one backup");
  const parts: BlobPart[] = [], list: BlobPart[] = []; let at = 0, listed = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = crcOf(await bytes(f.data)), size = f.data.size;
    // What both of its headers say: version 2, names in UTF-8, stored as it is, dated 1 Jan 1980.
    const same = (from: number): [number, 2 | 4, number][] => [[from, 2, 20], [from + 2, 2, UTF8], [from + 8, 2, 0x21], [from + 10, 4, crc], [from + 14, 4, size], [from + 18, 4, size], [from + 22, 2, name.length]];
    parts.push(record(30, [[0, 4, LOCAL], ...same(4)]), name, f.data);
    list.push(record(46, [[0, 4, LISTED], [4, 2, 20], ...same(6), [42, 4, at]]), name);
    at += 30 + name.length + size; listed += 46 + name.length;
    if (at + listed > 0xffff0000) throw new Error("Too much for one backup");
  }
  return new Blob([...parts, ...list, record(22, [[0, 4, END], [8, 2, files.length], [10, 2, files.length], [12, 4, listed], [16, 4, at]])], { type: "application/zip" });
}

export const isZip = async (b: Blob) => { const h = await bytes(b.slice(0, 4)); return h[0] === 0x50 && h[1] === 0x4b; };
/** What's in one. Each file is a piece of the zip, read when it's asked for and checked against what was written. */
export async function unzip(b: Blob): Promise<{ name: string; read: () => Promise<Uint8Array<ArrayBuffer>> }[]> {
  const bad = () => new Error("This backup file is damaged or incomplete"), from = Math.max(0, b.size - 65557), tail = await bytes(b.slice(from)), t = new DataView(tail.buffer);
  let e = tail.length - 22; while (e >= 0 && t.getUint32(e, true) !== END) e--;
  if (e < 0) throw bad();
  const n = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), start = t.getUint32(e + 16, true);
  if (start + size > b.size) throw bad();
  const list = await bytes(b.slice(start, start + size)), v = new DataView(list.buffer), out = [];
  for (let i = 0, at = 0; i < n; i++) {
    if (at + 46 > list.length || v.getUint32(at, true) !== LISTED) throw bad();
    if (v.getUint16(at + 10, true) !== 0) throw new Error("This zip was squeezed by another app. Restore the file jaskFit made.");
    const crc = v.getUint32(at + 16, true), len = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), here = v.getUint32(at + 42, true), name = new TextDecoder().decode(list.subarray(at + 46, at + 46 + nameLen));
    out.push({ name, read: async () => {
      const head = await bytes(b.slice(here, here + 30)); if (head.length < 30) throw bad(); const h = new DataView(head.buffer); if (h.getUint32(0, true) !== LOCAL) throw bad();
      const begin = here + 30 + h.getUint16(26, true) + h.getUint16(28, true), data = await bytes(b.slice(begin, begin + len)); if (data.length !== len || crcOf(data) !== crc) throw bad(); return data;
    } });
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}
