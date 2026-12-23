import { render } from "solid-js/web";
import "./conduit";
import "./styles.css";
import App from "./App";
import { tracker } from "./services/tracker";
import { startStore, stopStore } from "./store/session";
import { keepBackup } from "./services/backups";
import { startNotifications } from "./app/notify";
import { startCatalogSync } from "./services/catalogSync";
import { startUpdates } from "./services/updates";
import { startLabelScans } from "./services/labelScans";
import { startProducts } from "./services/products";
import { connect } from "./ui/connect";
import { startPress } from "./ui/press";
import { startStretch } from "./ui/stretch";
import { loadFoodDb } from "./services/foods";
import { searchCommon } from "./domain/foodSearch";
window.jaskFit = tracker;
connect();
// The copy reads the saved log synchronously before the store starts, so nothing this version writes is in it.
keepBackup();
startStore();
if (import.meta.hot) import.meta.hot.dispose(stopStore);
render(() => <App />, document.getElementById("root")!);
startUpdates();
startProducts();
startLabelScans();
startNotifications();
startCatalogSync();
startPress();
startStretch();
// The food database (1.5 MB) loads once the first screen has painted and the app is idle, so the first search finds it
// ready instead of waiting on it.
const idle = (run: () => void) => "requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 3000 }) : setTimeout(run, 1000);
// Then one search in idle time splits every name into words, which search keeps, so the first real search is quick.
idle(() => { loadFoodDb().then((all) => idle(() => searchCommon(all, "zz"))).catch(() => {}); });
if (import.meta.env.DEV) import("./markup").then((m) => m.startMarkup());
