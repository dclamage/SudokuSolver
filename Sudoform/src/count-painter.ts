import { paintCounts, type CountGuide } from "./count-guide.js";
import type { CountField } from "./puzzle-types.js";
import type { CustomGrid } from "./custom-grid.js";
import type { Puzzle } from "./model.js";
import { Tasks } from "./session.js";

const tasks = new Tasks();

// The regular impact check stays available while the guide is being found.
// Each change to the draft cancels any outstanding request for an old answer.
export function countPainter(
  toolbar: HTMLElement,
  grid: HTMLElement,
  q: Puzzle | CustomGrid,
  f: CountField,
  goals: boolean,
  draw: (message?: string) => void,
  saveStroke: (at: number, counts: number[], tips: CountField["tips"]) => void,
) {
  toolbar.innerHTML = `<button id="ct-example" class="outline">Paint from answer</button>
    <button id="ct-intended" class="outline">Use intentions</button>
    <small id="ct-source" role="status"></small>
    <button id="ct-next" class="btn">Next</button>
    <button id="ct-impact" class="btn" hidden>Impact</button>
    <button id="ct-stop" class="btn">Done</button>`;
  const button = (id: string) => toolbar.querySelector<HTMLButtonElement>("#ct-" + id)!;
  const label = toolbar.querySelector<HTMLElement>("#ct-source")!;
  let examples: CountGuide[] = [];
  let guide: CountGuide | undefined;
  let intended = false;
  const fits = (g: CountGuide) => f.counts.every((v, i) => v < 0 || g.counts[i] === v);
  function refresh() {
    const active = !!guide || tasks.pending;
    const current = examples.filter(fits);
    button("example").hidden = active;
    button("intended").hidden = active || !goals;
    button("next").hidden = current.length < 2;
    button("stop").hidden = !active;
    button("stop").textContent = tasks.pending ? "Cancel" : "Done";
    label.hidden = !active;
    label.textContent = tasks.pending ? "Finding an answer…" : guide
      ? (intended ? "Intended" : "Answer") + (current.length > 1 ? " " + (current.indexOf(guide) + 1) + " of " + current.length : "")
      : "";
    grid.classList.toggle("ct-guided", !!guide);
  }
  function reset() {
    tasks.cancel();
    examples = [];
    guide = undefined;
    refresh();
  }
  function request(privateGoals: boolean) {
    intended = privateGoals;
    const framed = "format" in q;
    if (framed) q.template!.tips = f.tips;
    tasks.run<CountGuide[]>(
      framed ? undefined : q,
      { op: "count-guides", grid: framed ? q : undefined, intended },
      (result) => {
        examples = result;
        guide = result[0];
        draw(guide ? undefined : intended ? "No answer fits all intentions." : "The current clues have no answer.");
      },
      (message) => draw(message),
    );
    refresh();
  }
  button("example").onclick = () => request(false);
  button("intended").onclick = () => request(true);
  button("next").onclick = () => {
    const current = examples.filter(fits);
    if (!guide || !current.length) return;
    guide = current[(current.indexOf(guide) + 1) % current.length];
    draw();
  };
  button("stop").onclick = () => {
    reset();
    draw();
  };
  function paint(positions: number[]) {
    if (!guide) return;
    const before = f.counts.slice(), tips = f.tips;
    if (paintCounts(f, guide, positions)) saveStroke(positions[positions.length - 1], before, tips);
  }

  // Commit once on release. A canceled touch changes neither clues nor nudges.
  // On a zoomed board leave swipes to scrolling and use ordinary taps.
  const touched = new Set<HTMLButtonElement>();
  let pointer = -1;
  function touch(e: PointerEvent) {
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>("[data-at]");
    if (!b || b.disabled || !grid.contains(b) || touched.has(b)) return;
    touched.add(b);
    b.classList.add("ct-stroke");
  }
  grid.onpointerdown = (e) => {
    if (!guide || !e.isPrimary || e.button || grid.closest(".ct-zoom")) return;
    touch(e);
    if (!touched.size) return;
    e.preventDefault();
    pointer = e.pointerId;
    grid.setPointerCapture(pointer);
  };
  grid.onpointermove = (e) => {
    if (pointer === e.pointerId) touch(e);
  };
  grid.onpointerup = grid.onpointercancel = grid.onlostpointercapture = (e) => {
    if (pointer !== e.pointerId) return;
    pointer = -1;
    const positions: number[] = [];
    if (e.type === "pointerup") touch(e);
    for (const b of touched) {
      b.classList.remove("ct-stroke");
      if (grid.contains(b)) positions.push(+b.dataset.at!);
    }
    touched.clear();
    if (e.type === "pointerup" && positions.length) paint(positions);
  };
  return {
    current: () => guide,
    paint,
    refresh,
    reset,
    changed() {
      if (tasks.pending || (guide && !fits(guide))) reset();
    },
  };
}
