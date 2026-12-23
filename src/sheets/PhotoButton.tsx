import { PillButton } from "@/components/ui/pill";
import { JSX } from "solid-js";
type Pick = { onPhoto: (f: File) => void; children: JSX.Element; label: string };
// A file input asks the phone for a photo: from its gallery, or with `camera` from its own camera app, which Android only
// lets the app find because the manifest names it (<queries>); an app from before that opens the gallery instead.
function PhotoFile(p: { ref: (el: HTMLInputElement) => void; camera?: boolean; onPhoto: (f: File) => void }) {
  return <input ref={p.ref} type="file" accept="image/*" capture={p.camera ? "environment" : undefined} hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) p.onPhoto(f); e.currentTarget.value = ""; }} />;
}
export function PhotoInput(p: Pick) {
  let input!: HTMLInputElement;
  return <><PillButton label={p.label} icon={p.children} button={{ onClick: () => input.click() }} /><PhotoFile ref={(el) => (input = el)} onPhoto={p.onPhoto} /></>;
}
/** The same as a tile, to sit in a row of photos. */
export function PhotoTile(p: Pick & { camera?: boolean; disabled?: boolean }) {
  let input!: HTMLInputElement;
  return <><button class="wg-add" aria-label={p.label} disabled={p.disabled} onClick={() => input.click()}>{p.children}</button><PhotoFile ref={(el) => (input = el)} camera={p.camera} onPhoto={p.onPhoto} /></>;
}
