import { createMemo, type JSX } from "solid-js";
import { Segmented } from "@/components/ui/controls";
import { PillButton } from "@/components/ui/pill";
import "./pill.css";

// The frosted pill family (Conduit's components/ui/pill.tsx), arranged as a bar: a row of pills floating over the
// page, the way Conduit's phone composer sets out its pill buttons. Conduit's library is not edited from here, so this
// lives in the app; it only arranges Conduit's own pieces and sizes them.
//
// PillBar holds the pills. PillTabs is the page switcher: Conduit's frosted segmented control (Segmented `pill`), one
// icon per page with the thumb under the current one. Any other pill in the bar is a PillButton.
export function PillBar(p: { label: string; roomy?: boolean; children: JSX.Element }) {
  // Closing up only follows having made room; a bar that never did just appears.
  const room = createMemo<"open" | "closed" | undefined>((was) => p.roomy ? "open" : was && "closed");
  return <nav class="jf-pillbar" aria-label={p.label} data-room={room()}>{p.children}</nav>;
}

// onReselect: a tap on the current page (Conduit's control ignores it), which takes a page back to its first view.
export function PillTabs<T extends string>(p: { label: string; value: T; options: { value: T; label: string; icon: JSX.Element }[]; onChange: (v: T) => void; onReselect?: (v: T) => void }) {
  return <span class="jf-pilltabs" onClick={(e) => { if ((e.target as Element).closest('[role=radio][aria-checked="true"]')) p.onReselect?.(p.value); }}>
    <Segmented pill label={p.label} value={p.value} options={p.options} onChange={p.onChange} /></span>;
}

export { PillButton };
