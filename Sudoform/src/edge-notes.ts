import { board, type View } from "./board.js";
import { setRegionEdge, type Boundaries, type Relation } from "./chaos.js";
import { edgeGesture } from "./edge-gesture.js";
import type { Puzzle } from "./model.js";
import { paintGrid } from "./paint-grid.js";
import { heading } from "./ui.js";

// Playtest marks belong to the current attempt, with a separate undo history.
// The overlay uses the same fog visibility as the playtest board.
export function edgeNotes(
  host: HTMLElement,
  p: Puzzle,
  view: View,
  prior: Boundaries,
  save: (b: Boundaries) => void,
) {
  const get = (id: string) => host.querySelector<HTMLButtonElement>("#notes-" + id)!;
  let marks = structuredClone(prior);
  const history: Boundaries[] = [];
  let tool: Relation = "border";
  const modes: Relation[] = ["border", "join", "off"];
  const c = (p.chaos ?? p.fill)!;
  const clues = c.borders.concat(c.joins);
  host.innerHTML =
    heading("Draw regions", "dismiss") +
    `
    <div class="brushes"><button class="btn" id="notes-border">Border</button><button class="btn" id="notes-join">Join</button><button class="btn" id="notes-off">Erase</button></div>
    <div class="paint-grid" id="notes-grid"></div>
    <div class="spread"><button class="link" id="notes-undo">Undo stroke</button><button class="link" id="notes-clear">Clear marks</button></div>
    <small>Tap an edge, tap two neighbors or drag across cells. Join each region or trace its boundary. The original clues stay in place.</small>
    <div class="lab-foot"><small>Only affects this playtest.</small><button class="primary" id="notes-done">Done</button></div>`;
  const grid = get("grid"),
    cells = paintGrid(grid, p, () => {}, false);
  const cancel = edgeGesture(
    grid,
    p.n,
    () => true,
    () => {},
    ([a, b], start) => {
      if (start) history.push(structuredClone(marks));
      if (clues.some(([i, j]) => i === a && j === b)) return;
      setRegionEdge(marks, [a, b], tool);
      draw();
    },
    (i) => cells.forEach((b, j) => b.classList.toggle("pending", j === i)),
  );
  function draw() {
    for (const k of modes) get(k).setAttribute("aria-pressed", String(k === tool));
    get("undo").disabled = !history.length;
    get("clear").disabled = !marks.joins.length && !marks.borders.length;
    grid.querySelector("svg")?.remove();
    grid.insertAdjacentHTML(
      "beforeend",
      `<svg class="paint-context" viewBox="0 0 ${p.n} ${p.n}" aria-hidden="true">${board(p, { ...view, boundaries: marks })}</svg>`,
    );
  }
  for (const k of modes)
    get(k).onclick = () => {
      cancel();
      tool = k;
      draw();
    };
  get("undo").onclick = () => {
    cancel();
    marks = history.pop()!;
    draw();
  };
  get("clear").onclick = () => {
    cancel();
    history.push(marks);
    marks = { joins: [], borders: [] };
    draw();
  };
  get("done").onclick = () => save(marks);
  draw();
}
