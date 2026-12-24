import * as a from "../app/account";
import { act, str } from "./contract";

/** The jaskFit account, which nobody has to have. is: none, this copy has no account server; out; locked, signed in but
    without the key to the data; in. wrong: what's to be put right, beside what was typed. */
export const account = () => { a.look();
  return {
    show: () => { const is = a.accountIs(); return { is, email: a.email(), busy: a.busy(), wrong: a.wrong(), sentTo: is === "out" ? a.sentTo() : null, google: a.canGoogle(), recoveryCode: a.recoveryCode(), digits: a.digits(), synced: a.synced(),
      devices: a.devices().map(d => ({ id: d.id, name: d.name, lastSeen: d.lastSeen, here: d.id === a.deviceId() })), waiting: a.waiting().map(w => ({ id: w.deviceId, name: w.name, digits: w.digits })) }; },
    acts: { google: act(() => a.google()), email: act({ to: str }, ({ to }) => a.sendCode(to)), code: act({ is: str }, ({ is }) => a.enterCode(is)), otherEmail: act(() => a.backToEmail()),
      savedCode: act(() => a.savedCode()), newCode: act(() => a.newCode()), recover: act({ code: str }, ({ code }) => a.openWithCode(code)), askToBeLetIn: act(() => a.askToBeLetIn()), letIn: act({ device: str }, ({ device }) => a.letIn(device)), turnAway: act({ device: str }, ({ device }) => a.turnAway(device)),
      startAgain: act(() => a.startAgain()), sync: act(() => a.syncNow()), removeDevice: act({ device: str }, ({ device }) => a.removeDevice(device)), signOut: act(() => a.signOut()), deleteAccount: act(() => a.deleteAccount()) },
  }; };
