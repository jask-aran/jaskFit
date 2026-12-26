import { SystemBarType, SystemBars } from "@capacitor/core";

/* The phone's status bar goes once a page has scrolled up under it, so nothing runs under the clock, and is back at the
   page's top. Where a header stays put above what scrolls, nothing can get there and the bar stays. The room kept for it is
   held at what it was, so hiding it moves nothing. */
const AWAY = 48, BACK = 8;
const root = () => document.documentElement;
let hidden = false;

function set(hide: boolean) {
  if (hide === hidden) return;
  hidden = hide;
  if (hide) root().style.setProperty("--safe-t", getComputedStyle(root()).getPropertyValue("--safe-t"));
  else root().style.removeProperty("--safe-t");
  root().toggleAttribute("data-bar-hidden", hide);
  void (hide ? SystemBars.hide : SystemBars.show)({ bar: SystemBarType.StatusBar }).catch(() => { /* no bar to hide here */ });
}

// Only a page counts: a ruler or a short list scrolling inside one says nothing about where the page is.
// One that's got too short to scroll still counts: it's at its top.
const isPage = (el: Element) => el.clientHeight > innerHeight * 0.6 && /auto|scroll/.test(getComputedStyle(el).overflowY);
const room = () => parseFloat(getComputedStyle(root()).getPropertyValue("--safe-t")) || 0;
const judge = (el: Element) => { const top = el.scrollTop; if (top <= BACK || el.getBoundingClientRect().top >= room()) set(false); else if (top > AWAY) set(true); };

/** Watch every page's scrolling. Call what it returns when the screen changes, to go by the one now showing. */
export function watchStatusBar() {
  document.addEventListener("scroll", (e) => { if (e.target instanceof Element && isPage(e.target)) judge(e.target); }, { capture: true, passive: true });
  let timer = 0;
  return () => { clearTimeout(timer); timer = window.setTimeout(() => {
    for (let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el; el = el.parentElement) if (isPage(el)) return judge(el);
    set(false);
  }, 400); };
}
