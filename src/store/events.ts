import { readEvent } from "../domain/codec";
import { sameJson } from "../domain/parse";
import type { Event } from "../domain/types";
import { names } from "./published";
import { transact } from "./session";

// Editors keep the actual version they opened. Check it against the latest
// snapshot inside the queue, after any previous write or subscription update.
// "absent" protects insert-only actions such as Undo after a deletion.
export type Expected<T> = T | "absent";
export function checkRevision<T extends { id: string }>(rows: T[], id: string, expected: Expected<T> | undefined, label: string) {
  if (expected === undefined) return;
  const saved = rows.find(r => r.id === id);
  if (expected === "absent" ? !!saved : !sameJson(saved, expected)) {
    throw new Error("This " + label + " has changed. Reopen it before saving.");
  }
}
export async function putEvents(events: Event[]) {
  const next = events.map(readEvent);
  await transact(() => ({ changes: { events: next }, result: undefined }));
}
export async function putEvent(event: Event, original?: Expected<Event>) {
  const next = readEvent(event);
  const expected = original && original !== "absent" ? readEvent(original) : original;
  await transact(current => {
    checkRevision(current.events.map(names().event), next.id, expected, next.kind);
    return { changes: { events: [next] }, result: undefined };
  });
}

export async function deleteEvents(events: Event[]) {
  const expected = events.map(readEvent);
  await transact(current => {
    const saved = current.events.map(names().event);
    for (const event of expected) checkRevision(saved, event.id, event, event.kind);
    return { changes: { deleteEvents: expected.map(e => e.id) }, result: undefined };
  });
}
export const deleteEvent = (event: Event) => deleteEvents([event]);
