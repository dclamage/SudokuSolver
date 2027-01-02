import { placeName } from "./count-board.js";
import type { CountGuide } from "./count-guide.js";
import { rankCounts, type CountMap } from "./count-impact.js";
import type { CustomGrid } from "./custom-grid.js";
import type { Puzzle } from "./model.js";
import type { CountField, CountLayer } from "./puzzle-types.js";
import type { CountIdentity } from "./room-survey.js";
import { Tasks } from "./session.js";

const tasks = new Tasks();

// Keep the single-position comparison interactive during a larger survey.
// Moving the selection or switching tools can reuse this entire map.
export function countMap(
  host: HTMLElement,
  q: Puzzle | CustomGrid,
  f: CountField,
  context: () => { guide?: CountGuide; layer: CountLayer; identity: CountIdentity; cap: number },
  place: (at: number) => void,
) {
  const toggle = host.querySelector<HTMLButtonElement>("#ct-impact")!;
  const grid = host.querySelector<HTMLElement>("#ct-grid")!;
  const panel = host.querySelector<HTMLElement>("#ct-map")!;
  panel.innerHTML = `<small class="ct-legend"></small>
    <div class="spread"><small role="status"></small><button class="link" hidden>Finish map</button></div>
    <div id="ct-best"></div>`;
  const message = panel.querySelector<HTMLElement>("[role=status]")!;
  const legend = panel.querySelector<HTMLElement>(".ct-legend")!;
  const finish = panel.querySelector("button")!;
  const best = panel.querySelector<HTMLElement>("#ct-best")!;
  let active = false;
  let source: CountGuide | undefined, key = "", data: CountMap | undefined;
  function sizeBadges() {
    const b = grid.querySelector<HTMLElement>("[data-at]");
    const small = !!b && b.getBoundingClientRect().width < 31;
    grid.classList.toggle("ct-compact", small);
    const { cap, identity } = context();
    const unit = identity === "digits" ? "digit grids" : identity === "layout" ? "shadings" : "answers";
    legend.textContent = `Badges show ${unit} after a tap. Green means unique. + means more than ${cap}.` +
      (small ? " Zoom in to see the clues too." : "");
  }
  const resize = new ResizeObserver(sizeBadges);
  function show(result?: CountMap) {
    data = result;
    const { guide, layer, cap, identity } = context();
    const unit = identity === "digits" ? "digit grid" : identity === "layout" ? "shading" : "answer";
    const format = (count: number) => count + " " + unit + (count === 1 ? "" : "s");
    let open = 0, capped = 0, additions = 0;
    for (const b of grid.querySelectorAll<HTMLButtonElement>("button[data-at]:enabled")) {
      const i = +b.dataset.at!;
      const row = result?.rows[i];
      const count = row?.count;
      const adding = f.counts[i] < 0;
      if (adding) {
        additions++;
        if (row?.capped) capped++;
      }
      if (count === undefined) open++;
      b.classList.toggle("ct-one", active && count === 1 && !row?.capped);
      if (!b.dataset.action) b.dataset.action = b.getAttribute("aria-label")!;
      if (!active) {
        b.removeAttribute("data-impact");
        b.removeAttribute("title");
        b.setAttribute("aria-label", b.dataset.action);
        continue;
      }
      b.dataset.impact = count === undefined ? "…" : row?.capped ? "+" : count > 999 ? "999+" : String(count);
      b.title = count === undefined ? "Unchecked" : (row?.capped ? "More than " : "") + format(count);
      b.setAttribute("aria-label", b.dataset.action + ", " + b.title);
    }
    if (!active || !guide) return;
    const ranked = result ? rankCounts(result, f.counts, layer.start, layer.end) : [];
    finish.hidden = tasks.pending || !open;
    message.textContent = ranked.length
      ? (open ? "Fewest " + unit + "s found so far" : "Fewest " + unit + "s after adding a clue")
      : open ? (tasks.pending ? "Checking edits…" : "Some edits are still unchecked.")
      : !additions ? "Only removals are available here."
      : capped === additions ? "All additions leave more than " + format(cap) + ". Raise Limit to compare."
      : "No addition here reduces the current " + unit + " count.";
    best.replaceChildren();
    for (const i of ranked.slice(0, 3)) {
      const b = document.createElement("button");
      b.className = "outline";
      const after = result!.rows[i]!.count!;
      const name = placeName(layer, i);
      b.textContent = name.replace("Vertex ", "V").replace(", ", ",") + " = " + guide.counts[i];
      const total = document.createElement("small");
      total.textContent = format(after);
      b.append(total);
      b.title = "Place " + guide.counts[i] + " at " + name + " for " + format(after);
      b.setAttribute("aria-label", b.title);
      b.onclick = () => place(i);
      best.append(b);
    }
  }
  function reset() {
    tasks.cancel();
    resize.disconnect();
    grid.classList.remove("ct-compact");
    source = data = undefined;
    active = false;
  }
  function refresh(prove = false) {
    const { guide, cap, identity } = context();
    if (!guide) reset();
    toggle.hidden = !guide;
    toggle.setAttribute("aria-pressed", String(active));
    panel.hidden = !active;
    if (!active || !guide) return;
    sizeBadges();
    resize.observe(grid);
    const next = cap + "/" + identity + "/" + f.counts.join();
    if (!prove && guide === source && next === key) return show(data);
    source = guide;
    key = next;
    const framed = "format" in q;
    if (framed) q.template!.tips = f.tips;
    tasks.run<CountMap>(
      framed ? undefined : q,
      { op: "count-map", grid: framed ? q : undefined, guide, identity, cap, prove },
      show,
      (error) => {
        message.textContent = error;
        finish.hidden = false;
      },
      show,
    );
    show();
  }
  toggle.onclick = () => {
    if (active) {
      reset();
      show();
    } else active = true;
    refresh();
  };
  finish.onclick = () => refresh(true);
  return { refresh, reset };
}
