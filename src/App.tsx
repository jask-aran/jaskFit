import { Match, Show, Switch } from "solid-js";
import { state, storeStatus } from "./store/store";
import { sheet } from "./nav";
import Day from "./Day";
import Scan from "./Scan";
import { Add, NewFood } from "./Add";
import Amount from "./Amount";
import { Toast, Spinner } from "./ui/kit";

export default function App() {
  return <div class="app">
    <Show when={state.loaded} fallback={<div class="loading"><Spinner /><div class="muted">{storeStatus().note ?? "Loading your log…"}</div></div>}>
      <Day />
      <Switch>
        <Match when={sheet()?.name === "scan"}><Scan /></Match>
        <Match when={sheet()?.name === "add"}><Add /></Match>
        <Match when={sheet()?.name === "newFood" && sheet()}>{(s) => <NewFood barcode={(s() as any).barcode} />}</Match>
        <Match when={sheet()?.name === "amount" && sheet()}>{(s) => <Amount {...(s() as any)} />}</Match>
      </Switch>
      <Toast />
    </Show>
  </div>;
}
