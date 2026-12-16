// Quick scan: one camera flow does everything. A code read live from the camera, or a photo → barcode? → your foods → web → else read the photo itself.
import { setup, assign, fromPromise } from "xstate";
import type { Food } from "../domain/types";
import type { FoodGuess, ScanRead } from "../services/ai";

type Ctx = { photo?: Blob; code?: string; food?: Food; guess?: FoodGuess; read?: ScanRead; error?: string };
export const scanMachine = setup({
  types: { context: {} as Ctx, events: {} as { type: "PHOTO"; photo: Blob } | { type: "CODE"; code: string } | { type: "RETRY" } | { type: "LABEL" } },
  actors: {
    decode: fromPromise<string | null, Blob>(async () => null),
    local: fromPromise<Food | null, string>(async () => null),
    web: fromPromise<FoodGuess | null, string>(async () => null),
    read: fromPromise<ScanRead, Blob>(async () => ({ kind: "unknown", note: "" })),
  },
}).createMachine({
  id: "scan", initial: "waiting", context: {},
  states: {
    waiting: { on: { CODE: { target: "local", actions: assign({ code: ({ event }) => event.code, photo: undefined, food: undefined, guess: undefined, read: undefined, error: undefined }) }, PHOTO: { target: "decoding", actions: assign({ photo: ({ event }) => event.photo, code: undefined, food: undefined, guess: undefined, read: undefined, error: undefined }) } } },
    decoding: { invoke: { src: "decode", input: ({ context }) => context.photo!, onDone: [{ guard: ({ event }) => !!event.output, target: "local", actions: assign({ code: ({ event }) => event.output! }) }, { target: "reading" }], onError: "reading" } },
    local: { invoke: { src: "local", input: ({ context }) => context.code!, onDone: [{ guard: ({ event }) => !!event.output, target: "found", actions: assign({ food: ({ event }) => event.output! }) }, { target: "web" }], onError: "web" } },
    web: { invoke: { src: "web", input: ({ context }) => context.code!, onDone: [{ guard: ({ event }) => !!event.output, target: "guessed", actions: assign({ guess: ({ event }) => event.output! }) }, { target: "notFound" }], onError: "notFound" } },
    reading: { invoke: { src: "read", input: ({ context }) => context.photo!, onDone: { target: "read", actions: assign({ read: ({ event }) => event.output }) }, onError: { target: "failed", actions: assign({ error: ({ event }) => String((event.error as Error)?.message ?? event.error) }) } } },
    found: {}, guessed: {}, read: { on: { CODE: { target: "local", actions: assign({ code: ({ event }) => event.code, photo: undefined, food: undefined, guess: undefined, read: undefined, error: undefined }) }, PHOTO: { target: "decoding", actions: assign({ photo: ({ event }) => event.photo }) } } },
    // A barcode nobody knows: the next photo is the label, read and then saved against this barcode.
    notFound: { on: { PHOTO: { target: "reading", actions: assign({ photo: ({ event }) => event.photo }) } } },
    failed: { on: { CODE: { target: "local", actions: assign({ code: ({ event }) => event.code, photo: undefined, food: undefined, guess: undefined, read: undefined, error: undefined }) }, RETRY: "waiting", PHOTO: { target: "decoding", actions: assign({ photo: ({ event }) => event.photo }) } } },
  },
});
