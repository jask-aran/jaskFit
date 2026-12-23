import { haptic } from "../port";
import { Show } from "solid-js";
import { Button } from "@/components/ui/controls";

// The commit at a builder's foot: the verb, and under it what will happen.
export function Commit(p: { onClick: () => void; disabled?: boolean; label: string; sub?: string }) {
  return <Button variant="primary" size="lg" class="block commit" disabled={p.disabled} onClick={() => { haptic("confirm"); p.onClick(); }}><span>{p.label}</span><Show when={p.sub}><small>{p.sub}</small></Show></Button>;
}
