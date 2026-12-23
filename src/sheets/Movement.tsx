import * as core from "../core/training";
import { screen } from "../ui/screen";
import { For, Show } from "solid-js";
import { fmtNum } from "../domain/training";
import { back, open } from "../app/nav";
import { Full } from "../ui/kit";
import { Figure, Thumb } from "../ui/Figure";
import { Spark } from "../ui/Spark";
import "../workout/workout.css";

// A movement: what it works, and each variant with its last set, best and shape over time. A variant opens its lift page.
export default function MovementPage(p: { exercise: string }) {
  const s = screen(core.movement({ name: "movement", ...p })), d = () => s.data;
  return <Full title={d().name} sub={[d().part, d().pattern, `${d().sessions} ${d().sessions === 1 ? "session" : "sessions"}`].filter(Boolean).join(" · ")} onBack={back} pane class="wo">
    <Show when={d().figure || d().muscles.length}><section class="pn-sec"><Figure name={d().name} figure={d().figure} /><div class="wo-tags"><For each={d().muscles}>{(x, i) => <span data-main={i() ? undefined : ""}>{x}</span>}</For></div></section></Show>
    <section class="pn-sec"><div class="pn-h"><span class="lbl">Variants</span><span class="lbl">Last · best est. 1RM</span></div>
      <For each={d().variants}>{(r) => <button class="pn-row wo-mv" data-fig aria-label={r.exercise} onClick={() => open({ name: "exercisePage", exercise: r.exercise })}>
        <Thumb figure={r.figure} /><span class="pn-two"><b>{r.variant}</b><span class="mono">{[r.gear, r.grip].filter(Boolean).join(" · ")}</span></span>
        <span class="wo-mv-s"><Show when={r.points.length > 1}><Spark values={r.points} /></Show></span>
        <span class="wo-mv-n mono"><b>{r.last?.reads ?? "—"}</b><span>{r.best ? fmtNum(r.best) : "—"}</span><Show when={r.record}><em>PR this month</em></Show></span>
      </button>}</For>
      <button class="mono wo-more" onClick={() => open({ name: "newExercise", of: d().name })}>+ New variant</button>
    </section>
  </Full>;
}
