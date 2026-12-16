import { For, Show, createMemo, createSignal, onMount, onCleanup } from "solid-js";
import { state } from "../store/store";
import { mealTitle, rangeView, weekStart, addDays, parseKey, dateKey, daysBetween, goals, goalTo, currentKg, trend, weighIns } from "../domain/calc";
import { date, send, E, mealKcal, today, open } from "../ctx";
import { DateNav, Spark } from "../ui/kit";
import { maintenance } from "../domain/calc";
import type { Meal } from "../domain/types";
import { ZoomPill } from "./Day";

const H0 = 0, H1 = 24;
const [px, setPx] = createSignal(26);
const hrs = (t: number) => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };
const goDay = (k: string) => { send({ type: "DATE", date: k }); send({ type: "VIEW", view: "day" }); };

export function Week() {
  const from = () => weekStart(date());
  const days = createMemo(() => rangeView(state.events, from(), 7));
  const logged = () => days().filter((d) => d.meals.length && d.date <= today());
  const avg = () => logged().length ? logged().reduce((s, d) => s + d.total.kcal, 0) / logged().length : 0;
  const hit = () => logged().filter((d) => d.target && Math.abs(d.total.kcal - d.target.kcal) <= d.target.kcal * 0.08).length;
  const wd = () => { const ws = trend(weighIns(state.events)).filter((w) => dateKey(w.at) >= from() && dateKey(w.at) <= addDays(from(), 6)); return ws.length > 1 ? ws[ws.length - 1].trend - ws[0].trend : undefined; };
  const nowY = () => (hrs(Date.now()) - H0) * px();
  let scroller!: HTMLDivElement;
  onMount(() => { const fit = () => setPx(Math.max(14, (scroller.clientHeight - 16) / 24)); fit(); window.addEventListener("resize", fit); onCleanup(() => window.removeEventListener("resize", fit)); return; const first = Math.min(24, ...days().flatMap((d) => d.meals.map((m) => Math.floor(hrs(m.at))))); const h = Math.min(7, first, days().some((d) => d.date === today()) ? Math.floor(hrs(Date.now())) - 3 : 24); scroller.scrollTop = Math.max(0, h * px() - 8); });
  // Entries closer than a block's height cascade down so they never cover each other.
  const clusters = (ms: Meal[]) => { const out: { y: number; h: number; ms: Meal[] }[] = []; for (const m of [...ms].sort((a, b) => a.at - b.at)) { const y = (hrs(m.at) - H0) * px(); const g = out[out.length - 1]; if (g && y < g.y + g.h + 2) g.ms.push(m); else out.push({ y, h: 26, ms: [m] }); } return out; };
  const fmt = (k: string) => parseKey(k).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  return <div class="screen" style={{ display: "flex", "flex-direction": "column", overflow: "hidden", "padding-bottom": 0 }}>
    <div class="hdr"><DateNav title={from() === weekStart(today()) ? "This week" : `Week of ${fmt(from())}`} sub={`${fmt(from())} – ${fmt(addDays(from(), 6))}`} onPrev={() => send({ type: "SHIFT", n: -7 })} onNext={() => send({ type: "SHIFT", n: 7 })} /><ZoomPill v="week" /></div>
    <RangeHeader days={days()} />
    <div style={{ display: "grid", "grid-template-columns": "30px repeat(7, minmax(0,1fr))", padding: "14px 10px 0 6px", "border-bottom": "1px solid var(--border)" }}>
      <span />
      <For each={days()}>{(d) => { const dd = parseKey(d.date); const isT = d.date === today(); const over = d.target && d.total.kcal > d.target.kcal;
        return <button onClick={() => goDay(d.date)} style={{ "text-align": "center", padding: "2px 0 8px" }} aria-label={dd.toDateString()}>
          <div class="lbl" style={{ "font-size": "9.5px" }}>{dd.toLocaleDateString("en-AU", { weekday: "narrow" })}</div>
          <div style={{ margin: "3px auto 0", width: "28px", height: "28px", "border-radius": "999px", display: "grid", "place-items": "center", "font-size": "14px", background: isT ? "var(--fg)" : "none", color: isT ? "#16171a" : d.date > today() ? "var(--faint)" : "var(--fg)", "font-weight": isT ? 600 : 400 }}>{dd.getDate()}</div>
          <div class="mono" style={{ "font-size": "10.5px", "margin-top": "2px", color: over ? "var(--warn)" : d.meals.length ? "var(--fg)" : "var(--faint)" }}>{d.meals.length ? `${(d.total.kcal / 1000).toFixed(1)}k` : "·"}</div>
          <div style={{ margin: "4px auto 0", width: "26px", height: "3px", "border-radius": "2px", background: "rgba(255,255,255,.08)", overflow: "hidden" }}><div style={{ height: "100%", width: `${d.target ? Math.min(100, d.total.kcal / d.target.kcal * 100) : 0}%`, background: over ? "var(--warn)" : "var(--fg)" }} /></div>
        </button>; }}</For>
    </div>
    <div ref={scroller} style={{ flex: 1, overflow: "hidden", "margin-bottom": "calc(70px + var(--safe-b))" }}><div style={{ position: "relative", margin: "8px 10px 0 6px", height: `${(H1 - H0) * px()}px` }}>
      <For each={Array.from({ length: H1 - H0 }, (_, i) => i)}>{(i) => <>
        <div style={{ position: "absolute", left: "30px", right: 0, top: `${i * px()}px`, "border-top": "1px solid var(--border)" }} />
        <div class="mono" style={{ position: "absolute", left: 0, top: `${i * px() - 6}px`, "font-size": "9.5px", color: "var(--faint)" }}>{i === 0 ? "" : `${((i + 11) % 12) + 1}${i < 12 ? "a" : "p"}`}</div></>}</For>
      <div style={{ position: "absolute", left: "30px", right: 0, top: 0, bottom: 0, display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))" }}>
        <For each={days()}>{(d) => <div style={{ position: "relative", "border-left": "1px solid var(--border)" }} onClick={(e) => { if (e.target === e.currentTarget) goDay(d.date); }}>
          {/* Meals close in time share one block; tap a block with several to open that day. Cooks live in the kitchen, not here. */}
          <For each={clusters(d.meals)}>{(c) => <button onClick={() => c.ms.length === 1 ? open({ name: "meal", mealId: c.ms[0].id }) : goDay(d.date)} class="wk-ev" style={{ top: `${c.y + 1}px`, height: `${c.h - 2}px` }}>
            <div class="n">{c.ms.length === 1 ? mealTitle(c.ms[0]) : `${c.ms.length}×`}</div>
            <div class="mono k">{Math.round(c.ms.reduce((s, m) => s + mealKcal(m), 0))}</div></button>}</For>
          <Show when={d.date === today()}><div style={{ position: "absolute", left: 0, right: 0, top: `${nowY()}px`, "border-top": "1.5px solid var(--fg)", "z-index": 3 }}><span style={{ position: "absolute", left: "-4px", top: "-4.5px", width: "8px", height: "8px", "border-radius": "999px", background: "var(--fg)" }} /></div></Show>
        </div>}</For>
      </div>
    </div>
    </div>
  </div>;
}

export function Month() {
  const first = () => { const d = parseKey(date()); return dateKey(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const gridFrom = () => weekStart(first());
  const nDays = () => { const d = parseKey(first()); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  const rows = () => Math.ceil((daysBetween(gridFrom(), first()) + nDays()) / 7);
  const cells = createMemo(() => rangeView(state.events, gridFrom(), rows() * 7));
  const month = () => parseKey(first()).getMonth();
  const photoDays = createMemo(() => new Set(weighIns(state.events).filter((w) => w.photos?.length).map((w) => dateKey(w.at))));
  const sel = createMemo(() => rangeView(state.events, date(), 1)[0]);
  const spans = createMemo(() => {
    const out: { r: number; c0: number; c1: number; label: string; cur: boolean }[] = []; const end = addDays(gridFrom(), rows() * 7 - 1);
    for (const g of goals(state.events)) {
      const to = goalTo(state.events, g); const a = g.from > gridFrom() ? g.from : gridFrom(); const b0 = to ? addDays(to, -1) : end; const b = b0 < end ? b0 : end;
      if (a > b) continue; let i = daysBetween(gridFrom(), a); const j = daysBetween(gridFrom(), b); let firstSeg = true;
      while (i <= j) { const r = Math.floor(i / 7); const c1 = Math.min(j, r * 7 + 6) % 7;
        out.push({ r, c0: i % 7, c1, label: firstSeg ? (g.mode === "byDate" && g.targetKg ? `${g.targetKg} kg${g.targetDate ? " by " + parseKey(g.targetDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""}` : `${E(g.kcal)} / day`) : "", cur: !to || to > today() });
        firstSeg = false; i = r * 7 + 7; }
    }
    return out;
  });
  const t = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const RH = 68;
  return <div class="screen">
    <div class="hdr"><DateNav title={parseKey(first()).toLocaleDateString("en-AU", { month: "long" })} sub={String(parseKey(first()).getFullYear())} onPrev={() => { const d = parseKey(first()); send({ type: "DATE", date: dateKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)) }); }} onNext={() => { const d = parseKey(first()); send({ type: "DATE", date: dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 1)) }); }} /><ZoomPill v="month" /></div>
    <RangeHeader days={cells().filter((d) => parseKey(d.date).getMonth() === month())} />
    <div style={{ padding: "12px 12px 0" }}>
      <Show when={spans().find((x) => x.label)}>{(g) => <button class="mo-leg" onClick={() => open({ name: "goals" })}><i />{g().label}</button>}</Show>
      <div style={{ display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))" }}><For each={["M", "T", "W", "T", "F", "S", "S"]}>{(x) => <div class="lbl" style={{ "text-align": "center", "font-size": "9.5px", "padding-bottom": "6px" }}>{x}</div>}</For></div>
      <div style={{ position: "relative", display: "grid", "grid-template-columns": "repeat(7, minmax(0,1fr))", "grid-auto-rows": `${RH}px`, "border-top": "1px solid var(--border)" }}>
        <For each={cells()}>{(d) => { const dd = parseKey(d.date); const inM = dd.getMonth() === month(); const isT = d.date === today(); const isSel = d.date === date(); const over = d.target && d.total.kcal > d.target.kcal; const w = d.target ? Math.min(1, d.total.kcal / d.target.kcal) * 34 : Math.min(1, d.total.kcal / 2500) * 34; const tot = d.total.p * 4 + d.total.c * 4 + d.total.f * 9 || 1;
          return <button onClick={() => send({ type: "DATE", date: d.date })} style={{ position: "relative", "border-bottom": "1px solid var(--border)", "padding-top": "4px", background: isSel && !isT ? "var(--tint)" : "none", "border-radius": isSel ? "8px" : "0" }} aria-label={dd.toDateString()}>
            <div style={{ display: "flex", "justify-content": "center" }}><span style={{ width: "22px", height: "22px", "border-radius": "999px", display: "grid", "place-items": "center", "font-size": "12.5px", background: isT ? "var(--fg)" : "none", color: isT ? "#16171a" : !inM || d.date > today() ? "var(--faint)" : "var(--fg)", "font-weight": isT ? 600 : 400 }}>{dd.getDate()}</span></div>
            <Show when={d.meals.length}><div class="mono mo-k" data-over={over ? "" : undefined}>{(d.total.kcal / 1000).toFixed(1)}k</div>
              <div class="mo-bar"><i style={{ width: `${w * d.total.p * 4 / tot}px`, background: "var(--p)" }} /><i style={{ width: `${w * d.total.c * 4 / tot}px`, background: "var(--c)" }} /><i style={{ width: `${w * d.total.f * 9 / tot}px`, background: "var(--f)" }} /></div></Show>
            <Show when={photoDays().has(d.date)}><span style={{ position: "absolute", top: "6px", right: "6px", width: "4px", height: "4px", "border-radius": "999px", background: "var(--muted)" }} /></Show>
          </button>; }}</For>
        <For each={spans()}>{(s) => <div class="mo-goal" data-cur={s.cur ? "" : undefined} style={{ left: `calc(${s.c0} * 100% / 7 + 4px)`, width: `calc(${s.c1 - s.c0 + 1} * 100% / 7 - 8px)`, top: `${s.r * RH + RH - 6}px` }} />}</For>
      </div>
    </div>
    <div class="section">
      <div style={{ display: "flex", "justify-content": "space-between", "align-items": "baseline", "margin-bottom": "6px" }}>
        <button onClick={() => goDay(date())} style={{ "text-align": "left" }}><b style={{ "font-size": "16px" }}>{parseKey(date()).toLocaleDateString("en-AU", { weekday: "short", day: "numeric" })}</b> <span class="muted" style={{ "font-size": "13.5px" }}>{date() === today() ? "Today" : "Open day ›"}</span></button>
        <span class="mono" style={{ "font-size": "13.5px" }}>{E(sel().total.kcal)}<Show when={sel().target}><span class="muted"> / {E(sel().target!.kcal)}</span></Show></span>
      </div>
      <div class="list">
        <Show when={sel().weigh}><div class="row"><span class="mono faint" style={{ width: "44px", "font-size": "11.5px" }}>{t(sel().weigh!.at)}</span><span class="dot fg" /><span class="main">Weigh-in</span><span class="val">{sel().weigh!.kg.toFixed(1)} kg</span></div></Show>
        <For each={sel().meals}>{(m) => <button class="row tap" onClick={() => open({ name: "meal", mealId: m.id })}><span class="mono faint" style={{ width: "44px", "font-size": "11.5px" }}>{t(m.at)}</span><span style={{ width: "8px", height: "8px", "border-radius": "2px", background: "rgba(255,255,255,.35)" }} /><span class="main">{mealTitle(m)}<Show when={m.items.length > 1}><span class="faint"> · {m.items.length} items</span></Show></span><span class="val" style={{ color: "var(--fg)" }}>{E(mealKcal(m))}</span></button>}</For>
        <For each={sel().cooks}>{(c) => <button class="row tap" onClick={() => open({ name: "cook", cookId: c.id })}><span class="mono faint" style={{ width: "44px", "font-size": "11.5px" }}>{t(c.at)}</span><span style={{ width: "8px", height: "8px", "border-radius": "2px", border: "1px dashed rgba(255,255,255,.4)" }} /><span class="main muted">{c.name}<div class="sub">Cooked {c.cookedG} g · fridge</div></span></button>}</For>
        <Show when={!sel().meals.length && !sel().weigh && !sel().cooks.length}><div class="empty" style={{ padding: "14px 0" }}>Nothing logged.</div></Show>
      </div>
    </div>
  </div>;
}

// Three glanceable cards: what you burn, where your weight is heading, how far along the goal is.
export function Insights() {
  const m = createMemo(() => maintenance(state.events, state.settings, today()));
  const tr = createMemo(() => trend(weighIns(state.events)));
  const wk = () => { const t = tr(); if (t.length < 2) return undefined; const a = t.find((x) => x.at >= t[t.length - 1].at - 7 * 864e5) ?? t[0]; return t[t.length - 1].trend - a.trend; };
  const g = () => goals(state.events).filter((x) => x.from <= today()).pop();
  const prog = () => { const gg = g(); const cur = currentKg(state.events); if (!gg?.targetKg || cur === undefined) return undefined;
    const st = tr().filter((x) => dateKey(x.at) <= gg.from).pop()?.trend ?? tr()[0]?.trend ?? cur; const span = st - gg.targetKg; return { pct: span ? Math.max(0, Math.min(1, (st - cur) / span)) : 1, left: Math.abs(cur - gg.targetKg), to: gg.targetKg }; };
  return <div class="ins">
    <button class="ins-c" onClick={() => open({ name: "goals" })}>
      <span class="lbl">Expenditure</span><b class="mono">{E(m().kcal).replace(/ .*/, "")}</b>
      <span class="ins-tag">{m().adaptive ? "From your log" : "Estimate"}</span></button>
    <button class="ins-c" onClick={() => open({ name: "weigh" })}>
      <span class="lbl">Weight</span><b class="mono">{m().kg.toFixed(1)}<small> kg</small></b>
      <Show when={tr().length > 1} fallback={<span class="ins-tag">Weigh in</span>}><Spark vals={tr().slice(-30).map((x) => x.trend)} h={22} /><span class="ins-tag">{wk()! <= 0 ? "↓" : "↑"} {Math.abs(wk()!).toFixed(2)} /wk</span></Show></button>
    <button class="ins-c" onClick={() => open({ name: "goals" })}>
      <span class="lbl">Goal</span>
      <Show when={prog()} fallback={<><b class="mono">{g() ? E(g()!.kcal).replace(/ .*/, "") : "None"}</b><span class="ins-tag">{g() ? "per day" : "Set one"}</span></>}>
        <b class="mono">{Math.round(prog()!.pct * 100)}<small>%</small></b>
        <div class="ins-bar"><i style={{ width: `${prog()!.pct * 100}%` }} /></div>
        <span class="ins-tag">{prog()!.left.toFixed(1)} kg to {prog()!.to}</span></Show></button>
  </div>;
}

// Spec: week and month keep the day header, made cumulative. Daily average vs the daily target,
// the period's total vs its summed target, and a small trend of each day.
export function RangeHeader(p: { days: ReturnType<typeof rangeView> }) {
  const past = () => p.days.filter((d) => d.date <= today());
  const logged = () => past().filter((d) => d.meals.length);
  const avg = () => logged().length ? logged().reduce((s, d) => s + d.total.kcal, 0) / logged().length : 0;
  const tgt = () => { const t = past().filter((d) => d.target); return t.length ? t.reduce((s, d) => s + d.target!.kcal, 0) / t.length : undefined; };
  const total = () => past().reduce((s, d) => s + d.total.kcal, 0);
  const totT = () => past().reduce((s, d) => s + (d.target?.kcal ?? 0), 0);
  const m = (k: "p" | "c" | "f") => logged().length ? logged().reduce((s, d) => s + d.total[k], 0) / logged().length : 0;
  const mt = (k: "p" | "c" | "f") => { const t = past().filter((d) => d.target); return t.length ? Math.round(t.reduce((s, d) => s + d.target![k], 0) / t.length) : undefined; };
  const max = () => Math.max(1, ...p.days.map((d) => Math.max(d.total.kcal, d.target?.kcal ?? 0)));
  const over = () => tgt() !== undefined && avg() > tgt()!;
  return <div class="dsum rh">
    <div class="dsum-top">
      <span class="mono dsum-big" data-over={over() ? "" : undefined}>{logged().length ? E(avg()).replace(/ .*/, "") : "None"}</span><span class="dsum-of">avg / day</span>
      <span class="mono dsum-r"><Show when={tgt()} fallback={<i>no target</i>}>target {E(tgt()!).replace(/ .*/, "")}</Show></span>
    </div>
    <div class="rh-row">
      <div class="rh-spark">{p.days.map((d) => <i data-future={d.date > today() ? "" : undefined} data-over={d.target && d.total.kcal > d.target.kcal ? "" : undefined} style={{ height: `${Math.max(2, d.total.kcal / max() * 100)}%` }}>{d.target ? <b style={{ bottom: `${d.target.kcal / max() * 100}%` }} /> : null}</i>)}</div>
      <div class="rh-tot"><span class="lbl">Total</span><span class="mono">{E(total()).replace(/ .*/, "")}<Show when={totT()}><i> / {E(totT()).replace(/ .*/, "")}</i></Show></span>
        <div class="rh-bar"><i style={{ width: `${totT() ? Math.min(100, total() / totT() * 100) : 0}%` }} data-over={totT() && total() > totT() ? "" : undefined} /></div></div>
    </div>
    <div class="dsum-mac">
      <For each={[{ n: "Protein", k: "p" as const, col: "var(--p)" }, { n: "Carbs", k: "c" as const, col: "var(--c)" }, { n: "Fat", k: "f" as const, col: "var(--f)" }]}>{(x) =>
        <span><i style={{ background: x.col }} />{x.n} <b class="mono">{Math.round(m(x.k))}<Show when={mt(x.k)}><small>/{mt(x.k)}</small></Show></b></span>}</For>
    </div>
  </div>;
}
