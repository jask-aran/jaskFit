import { createSignal } from "solid-js";
import { readPublished, type Published } from "../domain/catalog";

// The published exercise catalog, kept on the phone between launches; the sync service fetches newer versions.
export const PUBLISHED_KEY = "jf.catalog.v1";
const read = () => { try { return readPublished(JSON.parse(localStorage.getItem(PUBLISHED_KEY) ?? "null")); } catch { return undefined; } };
const [published, setPublished] = createSignal<Published | undefined>(read());
export { published };
export function keepPublished(p: Published) { setPublished(p); try { localStorage.setItem(PUBLISHED_KEY, JSON.stringify(p)); } catch { /* full */ } }
