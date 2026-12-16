import { render } from "solid-js/web";
import "./styles.css";
import App from "./App";
import { startStore } from "./store/store";
import { startUpdates } from "./services/updates";
startStore();
render(() => <App />, document.getElementById("root")!);
startUpdates();
if (import.meta.env.DEV) import("./markup").then((m) => m.startMarkup());
