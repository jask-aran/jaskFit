import { createSignal } from "solid-js";
import { readStove, writeStove, type Going } from "../services/stove";

const [stove, setStove] = createSignal<Going[]>(readStove());
/** The cooks still going, the first started first. */
export { stove };
const put = (all: Going[]) => { setStove(all); writeStove(all); };
export const keepGoing = (g: Going) => put([...stove().filter(x => x.id !== g.id), g].sort((a, b) => a.draft.at - b.draft.at));
export const offStove = (id: string) => { if (stove().some(x => x.id === id)) put(stove().filter(x => x.id !== id)); };
