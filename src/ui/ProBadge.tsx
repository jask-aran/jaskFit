import { Show } from "solid-js";
import { subscription } from "../core/subscription";
import { open } from "../app/nav";
import { screen } from "./screen";
import "./subscribe.css";

/** Pro's mark: a sparkle with its colours moving through it. */
export const ProMark = () => <span class="pro-mark" aria-hidden="true" />;
/** jaskFit Pro, said quietly in a page's header while it isn't yours: a mark, the free days left, and the way to it. */
export function ProBadge() {
  const s = screen(subscription()), is = () => s.data.is, days = () => is() === "trial" ? s.data.daysLeft : null;
  return <Show when={is() === "trial" || is() === "ended"}>
    <button class="pro-mini" data-soon={days() !== null && days()! <= 3 ? "" : undefined} aria-label={days() === null ? "jaskFit Pro" : `jaskFit Pro, ${days()} ${days() === 1 ? "day" : "days"} left`}
      onClick={() => open({ name: "settingsPart", part: "subscription" })}><ProMark /><Show when={days() !== null}><span>{days()}</span></Show></button>
  </Show>;
}
