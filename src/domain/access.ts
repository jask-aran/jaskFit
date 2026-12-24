/* Whether Trends, which is what jaskFit Pro has, is open: free for a while from the first time a copy from the Play Store is opened, then with the
   subscription. A copy that can't sell it (installed by hand, or a browser) always has it open. */
export const TRIAL_DAYS = 30;
const DAY = 864e5;
export type Access = { is: "free" | "subscribed" } | { is: "trial" | "ended"; until: number };
export function accessOf(o: { sells: boolean; owned: boolean; since: number; now: number }): Access {
  if (!o.sells) return { is: "free" };
  if (o.owned) return { is: "subscribed" };
  const until = o.since + TRIAL_DAYS * DAY;
  return { is: o.now < until ? "trial" : "ended", until };
}
/** Whole days still free, today counted. */
export const daysLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / DAY));
/** A way to pay, as the store gives it: its price as it writes it, and how often ("P1M"). */
export type Plan = { id: string; price: string; period: string };
const EVERY: Record<string, string> = { P1W: "a week", P1M: "a month", P3M: "every 3 months", P6M: "every 6 months", P1Y: "a year" };
export const every = (period: string) => EVERY[period];
