import { movementPageModel } from "../app/models/movement";
import { For, Show } from "solid-js";
import { equipLabel, partLabel } from "../domain/exercises";
import { musclesOf } from "../domain/catalog";
import { fmtNum, fmtPair } from "../domain/training";
import { back, open } from "../app/nav";
import { Full } from "../ui/kit";
import { twoPart } from "../app/names";
import { Figure, Thumb, figureOf } from "../ui/Figure";
import { Spark } from "../ui/Spark";
import "../workout/workout.css";

// A movement: what it works, and each variant with its last set, best and shape over time. A variant opens its lift page.
export default function MovementPage(p: { exercise: string }) {
  const { m, rows, total } = movementPageModel(p);
  // The variant you came from, or the first that has a figure.
  const shown = () => [p.exercise, ...m().variants.map(v => v.name)].find(figureOf);
  return <Full title={m().name} sub={[partLabel(m().region), m().pattern, `${total()} ${total() === 1 ? "session" : "sessions"}`].filter(Boolean).join(" · ")} onBack={back} pane class="wo">
    <Show when={shown() || musclesOf(m()).length}><section class="pn-sec"><Show when={shown()}>{(n) => <Figure name={n()} />}</Show><div class="wo-tags"><For each={musclesOf(m())}>{(x, i) => <span data-main={i() ? undefined : ""}>{x}</span>}</For></div></section></Show>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Variants</span><span class="lbl">Last · best est. 1RM</span></div>
      <For each={rows()}>{(r) => <button class="pn-row wo-mv" data-fig aria-label={r.v.name} onClick={() => open({ name: "exercisePage", exercise: r.v.name })}>
        <Thumb name={r.v.name} /><span class="pn-two"><b>{twoPart(r.v.name).variant}</b><span class="mono">{[r.v.gear ?? equipLabel(r.v.equipment), r.v.grip].filter(Boolean).join(" · ")}</span></span>
        <span class="wo-mv-s"><Show when={r.pts.length > 1}><Spark values={r.pts} /></Show></span>
        <span class="wo-mv-n mono"><b>{r.last ? fmtPair(r.last, r.v.tracks) : "—"}</b><span>{r.best ? fmtNum(r.best) : "—"}</span><Show when={r.pr}><em>PR this month</em></Show></span>
      </button>}</For>
      <button class="mono wo-more" onClick={() => open({ name: "newExercise", of: m().name })}>+ New variant</button>
    </section>
  </Full>;
}
