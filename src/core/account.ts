import * as a from "../app/account";
import { act, str } from "./contract";

/** The jaskFit account, which nobody has to have. is: none, this copy has no account server; out; new, signed in
    but not yet told what the account holds; locked, signed in without the key to the data; in. sync: how it's going. othersLog: whose log is on this phone,
    when it isn't this account's; nothing goes either way until takeLog. confirming: what the code
    just emailed will do, "data" (start it again) or "account" (delete it). sentAt: when the last code
    went; another can go half a minute later. links: pages for a browser. wrong: what's to be put right, beside what was typed. */
export const account = () => { a.look();
  return {
    show: () => { const is = a.accountIs(); return { is, email: a.email(), busy: a.busy(), wrong: a.wrong(), sentTo: is === "out" ? a.sentTo() : null, sentAt: a.sentAt() || null, links: a.links(), google: a.canGoogle(), recoveryCode: a.recoveryCode(), othersLog: a.othersLog(), confirming: a.confirming(), digits: a.digits(), sync: a.syncIs(),
      devices: a.devices().map(d => ({ id: d.id, name: d.name, lastSeen: d.lastSeen, here: d.id === a.deviceId() })), waiting: a.waiting().map(w => ({ id: w.deviceId, name: w.name, digits: w.digits })) }; },
    acts: { google: act(() => a.google()), email: act({ to: str }, ({ to }) => a.sendCode(to)), code: act({ is: str }, ({ is }) => a.enterCode(is)), resend: act(() => a.resend()), otherEmail: act(() => a.backToEmail()),
      savedCode: act(() => a.savedCode()), takeLog: act(() => a.takeLog()), newCode: act(() => a.newCode()), recover: act({ code: str }, ({ code }) => a.openWithCode(code)), askToBeLetIn: act(() => a.askToBeLetIn()), letIn: act({ device: str }, ({ device }) => a.letIn(device)), turnAway: act({ device: str }, ({ device }) => a.turnAway(device)),
      startAgain: act(() => a.startAgain()), sync: act(() => a.syncNow()), removeDevice: act({ device: str }, ({ device }) => a.removeDevice(device)), signOut: act(() => a.signOut()), deleteAccount: act(() => a.deleteAccount()), confirm: act({ is: str }, ({ is }) => a.confirm(is)), cancelConfirm: act(() => a.cancelConfirm()) },
  }; };
