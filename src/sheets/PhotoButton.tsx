import { PillButton } from "@/components/ui/pill";
import { JSX } from "solid-js";
// The artifact frame refuses live camera access; a file input with capture opens the phone camera directly.
export function PhotoInput(p: { onPhoto: (f: File) => void; children: JSX.Element; class?: string; style?: JSX.CSSProperties; label: string; capture?: boolean }) {
  let input!: HTMLInputElement;
  return <>
    <PillButton label={p.label} icon={p.children} button={{ onClick: () => input.click(), class: p.class, style: p.style }} />
    <input ref={input} type="file" accept="image/*" capture={p.capture === false ? undefined : "environment"} hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) p.onPhoto(f); e.currentTarget.value = ""; }} />
  </>;
}
