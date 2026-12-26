import { For, Match, Show, Switch, createEffect, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { ExternalLink } from "lucide-solid";
import { Button } from "@/components/ui/controls";
import { Row } from "@/components/ui/row";
import { account } from "../core/account";
import { toast } from "../port";
import { screen } from "../ui/screen";
import "../ui/subscribe.css";

const ago = (at: number) => { const m = Math.round((Date.now() - at) / 6e4); return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short" }); };
/** How sync is going, in a line: what's wrong with it before when it last worked. */
export const syncLine = (s: { at: number | null; changes: number; photos: number; stuck: string | null }) => {
  const when = s.at ? `synced ${ago(s.at)}` : "";
  if (s.stuck) return s.stuck + (when && ` · ${when}`);
  if (s.changes) return `${s.changes} ${s.changes === 1 ? "change hasn't" : "changes haven't"} synced`;
  return when ? `S${when.slice(1)}${s.photos ? ` · ${s.photos} ${s.photos === 1 ? "photo" : "photos"} missing` : ""}` : "Syncing";
};
/** One field and its button, sent with the keyboard's own key too. */
function Ask(p: { label: string; button: string; busy: boolean; type?: string; mode?: "numeric" | "email" | "text"; auto?: string; max?: number; start?: string; focus?: boolean; send: (v: string) => void; children?: JSX.Element }) {
  const [v, setV] = createSignal(p.start ?? ""); let field!: HTMLInputElement;
  onMount(() => { if (p.focus) field.focus({ preventScroll: true }); });
  return <form class="acct-ask" onSubmit={(e) => { e.preventDefault(); if (v().trim()) p.send(v().trim()); }}>
    <label class="lbl" for={"acct-" + p.label}>{p.label}</label>
    <input ref={field} id={"acct-" + p.label} class="acct-in" type={p.type ?? "text"} inputmode={p.mode} autocomplete={p.auto} maxlength={p.max} autocapitalize="off" spellcheck={false} value={v()} onInput={(e) => setV(e.currentTarget.value)} />
    <Button type="submit" variant="primary" size="lg" class="block" disabled={p.busy || !v().trim()}>{p.button}</Button>{p.children}</form>;
}
/** Sends the code again, once the last has had half a minute to arrive. */
function Again(p: { at: number | null; busy: boolean; send: () => void }) {
  const [may, setMay] = createSignal(false);
  createEffect(() => { const left = (p.at ?? 0) + 30000 - Date.now(); setMay(left <= 0); if (left > 0) { const t = setTimeout(() => setMay(true), left); onCleanup(() => clearTimeout(t)); } });
  return <Button variant="ghost" disabled={p.busy || !may()} onClick={p.send}>Send it again</Button>;
}
const Out = (p: { href: string; label: string }) => <Row element="a" href={p.href} target="_blank" rel="noreferrer" label={p.label} end={<ExternalLink size={16} class="faint" />} />;
/** The jaskFit account: signing in, being let in from another phone, and what's signed in. */
export function Account() {
  const s = screen(account()), d = () => s.data; let typed = "";
  const copy = async () => { try { await navigator.clipboard.writeText(d().recoveryCode!); toast("Copied"); } catch { toast("Copy failed"); } };
  return <div class="sub">
    <Switch>
      <Match when={d().recoveryCode}>
        <h2>Your recovery code</h2>
        <p>Your log is locked so only your phones can read it. If you lose them all, this code is the only way back in. We can't reset it.</p>
        <div class="acct-code mono">{d().recoveryCode}</div>
        <Button variant="secondary" onClick={copy}>Copy</Button><Button variant="primary" size="lg" class="block" onClick={() => s.act("savedCode")}>I've saved it</Button>
      </Match>
      <Match when={d().is === "out"}>
        <Show when={d().sentTo} fallback={<>
          <h2>Sign in or create an account</h2>
          <p>Keeps your log on every phone you sign in on.</p>
          <Show when={d().google}><Button variant="secondary" size="lg" class="block" disabled={d().busy} onClick={() => s.act("google")}>Continue with Google</Button></Show>
          <Ask label="Email" button="Email me a code" type="email" mode="email" auto="email" busy={d().busy} start={typed} send={(to) => { typed = to; s.act("email", { to }); }} />
          <div class="rows"><Out href={d().links.privacy} label="Privacy" /></div></>}>
          <p>We sent a code to {d().sentTo}.</p>
          <Ask label="Code" button="Sign in" mode="numeric" auto="one-time-code" max={7} focus busy={d().busy} send={(is) => s.act("code", { is })} />
          <Again at={d().sentAt} busy={d().busy} send={() => s.act("resend")} />
          <Button variant="ghost" onClick={() => s.act("otherEmail")}>Use another email</Button>
        </Show>
      </Match>
      <Match when={d().confirming}>
        <p>We sent a code to {d().email}.</p>
        <Ask label="Code" button={d().confirming === "data" ? "Start again" : "Delete account"} mode="numeric" auto="one-time-code" max={7} focus busy={d().busy} send={(is) => s.act("confirm", { is })} />
        <Again at={d().sentAt} busy={d().busy} send={() => s.act("resend")} />
        <Button variant="ghost" disabled={d().busy} onClick={() => s.act("cancelConfirm")}>Cancel</Button>
      </Match>
      <Match when={d().is === "new"}>
        <h2>Checking your account</h2>
        <Button variant="primary" size="lg" class="block" disabled={d().busy} onClick={() => s.act("sync")}>Retry</Button><Button variant="ghost" onClick={() => s.act("signOut")}>Sign out</Button>
      </Match>
      <Match when={d().othersLog}>
        <h2>This phone's log belongs to {d().othersLog}</h2>
        <Button variant="secondary" disabled={d().busy} onClick={() => s.act("takeLog")}>Add it to {d().email}</Button><Button variant="secondary" disabled={d().busy} onClick={() => s.act("signOut")}>Sign out</Button>
      </Match>
      <Match when={d().is === "locked"}>
        <h2>Let this phone in</h2>
        <Show when={d().digits} fallback={<><p>Your log is locked. Another phone you're signed in on can open it here.</p><Button variant="primary" size="lg" class="block" disabled={d().busy} onClick={() => s.act("askToBeLetIn")}>Use my other phone</Button></>}>
          <p>On your other phone, open Settings, Account. Check it shows these numbers, then tap Let in.</p><div class="acct-code mono">{d().digits}</div></Show>
        <Ask label="Or your recovery code" button="Open" busy={d().busy} max={24} send={(code) => s.act("recover", { code })} />
        <Button variant="ghost" disabled={d().busy} onClick={() => s.act("startAgain")}>I have neither</Button><Button variant="ghost" onClick={() => s.act("signOut")}>Sign out</Button>
      </Match>
      <Match when={d().is === "in"}>
        <For each={d().waiting}>{(w) => <section class="acct-wait"><h2>Let in {w.name}?</h2><p>Only if it shows these numbers.</p><div class="acct-code mono">{w.digits}</div>
          <div class="row-btns"><Button variant="secondary" disabled={d().busy} onClick={() => s.act("turnAway", { device: w.id })}>Not mine</Button><Button variant="primary" disabled={d().busy} onClick={() => s.act("letIn", { device: w.id })}>Let in</Button></div></section>}</For>
        <div class="rows"><Row element="button" disabled={d().busy} onClick={() => s.act("sync")} label={d().email!} detail={syncLine(d().sync)} /></div>
        <div class="lbl">Signed in on</div>
        <div class="rows"><For each={d().devices}>{(x) => <Row label={x.name} detail={x.here ? "This phone" : `Last used ${ago(x.lastSeen)}`} end={x.here ? undefined : <Button variant="ghost" disabled={d().busy} onClick={() => s.act("removeDevice", { device: x.id })}>Remove</Button>} />}</For></div>
        <div class="rows"><Out href={d().links.web} label="Manage on the web" /><Out href={d().links.privacy} label="Privacy" /></div>
        <Button variant="secondary" disabled={d().busy} onClick={() => s.act("newCode")}>New recovery code</Button>
        <Button variant="secondary" disabled={d().busy} onClick={() => s.act("signOut")}>Sign out</Button>
        <Button variant="ghost" class="acct-del" disabled={d().busy} onClick={() => s.act("deleteAccount")}>Delete account</Button>
      </Match>
    </Switch>
    <Show when={d().wrong}><p class="acct-wrong" role="alert">{d().wrong}</p></Show>
  </div>;
}
