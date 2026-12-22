import { createMemo, createSignal, onCleanup, type JSX } from "solid-js";

// The label you photographed, straightened and cut to its table, over the figures read from it so the two can be
// compared. A tap shows all of it, and another puts it back.
export function LabelPhoto(p: { photo: Blob; children?: JSX.Element }) {
  const [tall, setTall] = createSignal(false);
  const url = createMemo(() => { const u = URL.createObjectURL(p.photo); onCleanup(() => URL.revokeObjectURL(u)); return u; });
  return <div class="lb-photo" data-bleed><button aria-label="Label photo" aria-expanded={tall()} data-tall={tall() ? "" : undefined} onClick={() => setTall(!tall())}><img src={url()} alt="The label you photographed" /></button>{p.children}</div>;
}
