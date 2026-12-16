import { createSignal } from "solid-js";

// One editor can have several ways to commit (Save, Delete, Cook now).
// They share the same reservation, taken before the first await. A write
// that finishes after Back cannot navigate or reset the next editor.
export function createSubmission(active: () => boolean, failed?: (error: unknown) => void) {
  const [phase, setPhase] = createSignal<"editing" | "saving">("editing");
  const busy = () => phase() === "saving";
  async function submit<T>(write: () => Promise<T>, saved: (value: T) => void | Promise<void>) {
    if (busy() || !active()) return;
    setPhase("saving");
    try {
      let value: T;
      try { value = await write(); }
      catch (error) {
        if (!failed) throw error;
        failed(error);
        return;
      }
      if (active()) await saved(value);
    } finally { setPhase("editing"); }
  }
  return { busy, submit };
}
