import { setup, assign, fromPromise } from "xstate";
import type { Food } from "../domain/types";
import type { ScanRead } from "../services/ai";
import { messageOf } from "../services/host";

type Read = Extract<ScanRead, { kind: "meal" | "unknown" | "figures" }>;
type Context = {
  photo?: Blob;
  code?: string;
  food?: Food;
  read?: Read;
  error?: string;
};
type ScanEvent = { type: "PHOTO"; photo: Blob } | { type: "CODE"; code: string } | { type: "LABEL"; code: string } | { type: "RETRY" } | { type: "AGAIN" };
type Services = {
  decode: (photo: Blob) => Promise<string | null>;
  local: (code: string) => Food | undefined;
  web: (code: string, signal: AbortSignal) => Promise<Food | null>;
  read: (photo: Blob, code?: string) => Promise<Food | Read>;
  pick: (food: Food) => Promise<void>;
};

// A new input replaces the entire attempt. Only an explicit follow-up
// nutrition panel in notFound inherits the barcode from the last attempt.
const empty: Context = { photo: undefined, code: undefined, food: undefined, read: undefined, error: undefined };
function required<T>(v: T | undefined): T {
  if (v === undefined) throw new Error("Incomplete scan");
  return v;
}
export function scanMachine(services: Services) {
  return setup({
    types: { context: {} as Context, events: {} as ScanEvent },
    actors: {
      decode: fromPromise<string | null, Blob>(({ input }) => services.decode(input)),
      lookup: fromPromise<Food | null, string>(async ({ input, signal }) => {
        const local = services.local(input);
        if (local) return local;
        const result = await services.web(input, signal).catch(() => null);
        return services.local(input) ?? result;
      }),
      read: fromPromise<Food | Read, Context>(({ input }) => services.read(required(input.photo), input.code)),
      pick: fromPromise<void, Food>(({ input }) => services.pick(input)),
    },
  }).createMachine({
    id: "scan", initial: "waiting", context: {},
    on: {
      // A barcode already known to be new: straight to the photo of its label.
      LABEL: { target: ".notFound", actions: assign(({ event }) => ({ ...empty, code: event.code })) },
      RETRY: { target: ".waiting", actions: assign(empty) },
      CODE: { target: ".lookup", guard: ({ event }) => !!event.code.trim(),
        actions: assign(({ event }) => ({ ...empty, code: event.code.trim() })) },
      PHOTO: { target: ".decoding", actions: assign(({ event }) => ({ ...empty, photo: event.photo })) },
    },
    states: {
      waiting: {},
      decoding: {
        invoke: {
          src: "decode", input: ({ context }) => required(context.photo),
          onDone: [
            { guard: ({ event }) => !!event.output, target: "lookup",
              actions: assign({ code: ({ event }) => event.output ?? undefined }) },
            { target: "reading" },
          ],
          onError: "reading",
        },
      },
      lookup: {
        invoke: {
          src: "lookup", input: ({ context }) => required(context.code),
          onDone: [
            { guard: ({ event }) => !!event.output, target: "adding",
              actions: assign({ food: ({ event }) => event.output ?? undefined }) },
            // One photo can hold the barcode and the label.
            { guard: ({ context }) => !!context.photo, target: "reading" },
            { target: "notFound" },
          ],
          onError: { target: "failed", actions: assign({ error: ({ event }) => messageOf(event.error) }) },
        },
      },
      notFound: {
        on: { PHOTO: { target: "reading", actions: assign({ photo: ({ event }) => event.photo }) } },
      },
      reading: {
        invoke: {
          src: "read", input: ({ context }) => context,
          onDone: {
            target: "read",
            actions: assign(({ event: { output } }) => "kind" in output ? { read: output } : { food: output }),
          },
          onError: { target: "failed", actions: assign({ error: ({ event }) => messageOf(event.error) }) },
        },
      },
      read: { always: { guard: ({ context }) => !!context.food, target: "adding" } },
      adding: {
        // The write may already be durable. Never start a second add here.
        on: { PHOTO: {}, CODE: {}, LABEL: {}, RETRY: {} },
        invoke: {
          src: "pick", input: ({ context }) => required(context.food),
          onDone: "done",
          onError: { target: "failed", actions: assign(({ event }) => ({ ...empty, error: messageOf(event.error) })) },
        },
      },
      failed: {
        // Back to the camera for another go at the same product.
        on: { AGAIN: [
          { guard: ({ context }) => !!context.code, target: "notFound", actions: assign(({ context }) => ({ ...empty, code: context.code })) },
          { target: "waiting", actions: assign(empty) },
        ] },
      },
      done: { type: "final" },
    },
  });
}
