import { createSignal } from "solid-js";
import { dateKey } from "../domain/calendar";
import { uid } from "../domain/id";
import type { WeighContext, WeighIn } from "../domain/types";
import type { Photo } from "../services/photos";

type Services = {
  at: number;
  existing?: WeighIn;
  context?: WeighContext;
  today: () => string;
  savePhoto: (blob: Blob) => Promise<string>;
  save: (w: WeighIn, original?: WeighIn) => Promise<void>;
};

// The session belongs to one day even if midnight passes while it is open.
// A trend may be shown as a hint, but only an actual entry is an observation.
export function createWeighIn(services: Services) {
  const original = services.existing && { ...services.existing, photos: [...services.existing.photos] };
  const at = original?.at ?? services.at;
  const date = dateKey(at);
  const id = original?.id ?? uid();
  const [phase, setPhase] = createSignal<"editing" | "saving" | "saved">("editing");
  const [kg, setKg] = createSignal(original?.kg);
  const [photos, setPhotos] = createSignal<Photo[]>(original?.photos ?? []);
  const stored = new WeakMap<Blob, string>();
  function measure(value: number | undefined) {
    if (phase() === "editing") setKg(value);
  }
  function attach(photo: Blob) {
    if (phase() === "editing") setPhotos(items => [...items, photo]);
  }
  function remove(photo: Photo) {
    if (phase() === "editing") setPhotos(items => items.filter(p => p !== photo));
  }
  const canSave = () => phase() === "editing" && date <= services.today() && Number.isFinite(kg()) && (kg() ?? 0) > 0;
  async function save() {
    const value = kg();
    if (!canSave() || value === undefined) return;
    setPhase("saving");
    try {
      const ids: string[] = [];
      for (const photo of photos()) {
        if (typeof photo === "string") { ids.push(photo); continue; }
        const key = stored.get(photo) ?? await services.savePhoto(photo);
        stored.set(photo, key);
        ids.push(key);
      }
      const context = services.context ?? original?.context;
      const entry: WeighIn = { id, kind: "weigh", at, kg: value, photos: ids, ...(context ? { context } : {}) };
      await services.save(entry, original);
      setPhase("saved");
      return entry;
    } catch (error) {
      setPhase("editing");
      throw error;
    }
  }
  return { date, phase, kg, measure, photos, attach, remove, canSave, save };
}
