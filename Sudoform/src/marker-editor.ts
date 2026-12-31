import type { Edge } from "./chaos.js";
import type { MarkerKind } from "./edge-analysis.js";
import { edgeBoard, midpoint } from "./edge-board.js";
import type { Tally } from "./edit-outcomes.js";
import { withMarkers, type MarkerPlans } from "./marker-completion.js";
import { type ElementSpec, type Puzzle, rc } from "./model.js";
import { Tasks } from "./session.js";
import { undecidedEdges } from "./undecided.js";

function label(e: ElementSpec) {
  if (e.kind === "xv") return e.value === 10 ? "X" : "V";
  if (e.kind === "difference") return "Difference " + e.value;
  if (e.kind === "ratio") return "Ratio " + e.value;
  return e.value === 2 ? "Black" : "White";
}

export function markerEditor(
  host: HTMLElement,
  p: Puzzle,
  kind: MarkerKind,
  cap: number,
  black: boolean,
  protect: boolean,
  save: (next: Puzzle) => void,
  back: () => void,
) {
  const tasks = new Tasks();
  const dots = kind === "dot";
  const pending = undecidedEdges(p, kind).length;
  const joint = !!p.intentions?.length;
  const ties =
    dots &&
    p.eitherDotColor !== false &&
    p.elements.some((e) => e.kind === "negativeRatio") &&
    p.elements.some((e) => e.kind === "negativeDifference");
  host.innerHTML = `<div class="lab-body">
    <section class="lab-board">
      <div class="edge-board" id="mc-grid" inert></div>
      <div class="brushes" id="mc-views">
        <button class="btn" id="mc-original">Original</button>
        <button class="btn" id="mc-changes">Changes</button>
        <button class="btn" id="mc-example">Example</button>
      </div>
      <small id="mc-caption"></small>
    </section>
    <section class="lab-controls">
      <div class="spread" id="mc-pages"><button class="btn" id="mc-prev">Previous</button><b id="mc-index"></b><button class="btn" id="mc-next">Next</button></div>
      <div id="mc-result" role="status"></div>
      <small id="mc-status" role="status"></small>
      <div class="stack">
        <label class="flex" ${ties ? "" : "hidden"}><input type="checkbox" id="mc-black">Prefer black when both colors fit</label>
        <label class="flex" ${joint ? "" : "hidden"}><input type="checkbox" id="mc-goals">Meet all intentions together</label>
      </div>
      <details id="mc-details"><summary>Markers to add</summary><div id="mc-list"></div></details>
      <button id="mc-more" class="link">Look for more sets</button>
    </section>
  </div>
  <div class="lab-foot"><button class="btn" id="mc-back">Back</button><button class="primary" id="mc-apply"></button></div>`;
  const get = (id: string) => host.querySelector<HTMLElement>("#mc-" + id)!;
  const btn = (id: string) => get(id) as HTMLButtonElement;
  const art = edgeBoard(
    get("grid"),
    p,
    () => {},
    () => {},
  );
  const goals = get("goals") as HTMLInputElement;
  const prefer = get("black") as HTMLInputElement;
  goals.checked = protect;
  prefer.checked = black;
  let data: MarkerPlans | undefined;
  let index = 0,
    deeper = false;
  let view = "changes";
  const cache = new Map<number, Tally>();
  const current = () => data?.plans[index];
  function draw() {
    const plan = current();
    const original = view === "original" || !plan;
    const example = view === "example";
    const rings =
      original || example
        ? ""
        : plan.additions
            .map((e) => {
              const [x, y] = midpoint(e.cells as Edge, p.n);
              const r = e.kind === "xv" ? 0.245 : 0.195;
              return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#6442eb" stroke-width=".044"/>`;
            })
            .join("");
    art(original ? p : withMarkers(p, plan), undefined, rings, {
      solution: example ? plan?.example : undefined,
    });
    for (const v of ["original", "changes", "example"])
      btn(v).setAttribute("aria-pressed", String(view === v));
    get("caption").textContent = original
      ? "The current puzzle."
      : example
        ? goals.checked
          ? "This answer meets every intention."
          : "One answer with the proposed markers."
        : pending ? "Purple rings show additions. Other question marks become confirmed blanks."
          : "Purple rings show additions. Existing markers stay in place.";
  }
  const error = (message: string) => {
    get("status").textContent = message;
  };
  function showCount(total?: Tally) {
    const text = total
      ? total.capped
        ? ">" + total.count
        : total.count === 1
          ? "Unique"
          : String(total.count)
      : "Counting…";
    const added = current()!.additions.length;
    const noun = (dots ? "dot" : "marker") + (added === 1 ? "" : "s");
    get("result").innerHTML = `<span>${added} new ${noun}</span><b>${text}</b>`;
    if (total && (total.count !== 1 || total.capped)) get("result").lastElementChild!.append(" solutions");
  }
  function show() {
    tasks.cancel();
    const count = data?.plans.length ?? 0;
    const plan = current();
    get("views").hidden = get("details").hidden = get("pages").hidden = get("result").hidden = !plan;
    btn("more").hidden = !data || deeper || data.complete;
    btn("apply").disabled = !plan;
    btn("apply").textContent = pending ? "Resolve " + pending + (pending === 1 ? " edge" : " edges") : plan
      ? "Add " + plan.additions.length + " " + (plan.additions.length === 1 ? "marker" : "markers")
      : "Add markers";
    draw();
    if (!data) return;
    if (!plan) {
      get("status").textContent = data.unchanged
        ? "No additions needed for the answers checked."
        : !data.complete
          ? "No set found in this sample."
          : goals.checked
            ? "No set found for these intentions. Try without the filter."
            : "Adding markers on blank edges cannot restore a solution. Check the other clues.";
      return;
    }
    get("index").textContent = `Set ${index + 1} of ${count}`;
    btn("prev").hidden = btn("next").hidden = count === 1;
    btn("prev").disabled = index === 0;
    btn("next").disabled = index + 1 === count;
    get("status").textContent =
      (data.complete ? "" : "Sampled sets, fewest additions first. ") +
      (goals.checked ? "Counts use public clues only. " : "") +
      (data.unchanged ? "One answer also works without changes." : "");
    get("list").replaceChildren(
      ...(pending ? [`${pending - plan.additions.length} confirmed blank · `] : []),
      ...plan.additions.map((e) => {
        const line = document.createElement("div");
        line.textContent = label(e) + " · " + e.cells.map((i) => rc(i, p.n)).join("–");
        return line;
      }),
    );
    showCount(cache.get(index));
    if (!cache.has(index))
      tasks.run<Tally>(
        withMarkers(p, plan),
        { op: "count", cap },
        (total) => {
          cache.set(index, total);
          showCount(total);
        },
        error,
      );
  }
  function find(more = false) {
    index = 0;
    view = "changes";
    data = undefined;
    deeper = more;
    cache.clear();
    show();
    get("status").textContent = "Looking for sets of missing markers…";
    tasks.run<MarkerPlans>(
      p,
      { op: "complete-markers", request: { kind, protect: goals.checked, black: prefer.checked, deeper } },
      (result) => {
        data = result;
        show();
      },
      error,
    );
  }
  for (const v of ["original", "changes", "example"])
    btn(v).onclick = () => {
      view = v;
      draw();
    };
  btn("prev").onclick = () => {
    index--;
    show();
  };
  btn("next").onclick = () => {
    index++;
    show();
  };
  goals.onchange = prefer.onchange = () => find();
  btn("more").onclick = () => find(true);
  btn("apply").onclick = () => {
    const plan = current();
    if (plan) save(withMarkers(p, plan));
  };
  btn("back").onclick = back;
  find();
  btn("back").focus({ preventScroll: true });
  return () => tasks.cancel();
}
