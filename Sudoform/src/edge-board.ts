import { size } from "./rules.js";
import { board, type View } from "./board.js";
import { edgeGesture } from "./edge-gesture.js";
import { leaves, outside, range, rc, type Puzzle } from "./model.js";
import { outsideRecipe } from "./recipe.js";
import type { EditStatus } from "./edit-outcomes.js";
import type { Edge } from "./chaos.js";

export function midpoint([i, j]: Edge, n: number) {
  return [((i % n) + (j % n) + 1) / 2, (Math.floor(i / n) + Math.floor(j / n) + 1) / 2];
}

// Keep the gesture surface and keyboard focus stable while replacing only
// the artwork. External clues and their margin are outside the hit grid.
export function edgeBoard(
  host: HTMLElement,
  p: Puzzle,
  choose: (cells: Edge, start: boolean) => void,
  redraw: () => void,
) {
  const n = p.n;
  const pad =
    p.exterior || p.perimeterFog
      ? 1.04
      : leaves(p.elements).some((e) => outside.includes(e.kind) || outsideRecipe(e.recipe))
        ? 0.82
        : 0.04;
  const span = n + pad * 2;
  host.innerHTML = `<svg aria-hidden="true" viewBox="-${pad} -${pad} ${span} ${span}"></svg>
    <div class="edge-hit" style="--n:${n};inset:${(100 * pad) / span}%">${range(n * n)
      .map(
        (i) =>
          `<button type="button" data-cell="${i}" aria-label="${rc(i, n)}" tabindex="${i ? -1 : 0}"></button>`,
      )
      .join("")}</div>`;
  const grid = host.querySelector<HTMLElement>(".edge-hit")!;
  const svg = host.querySelector("svg")!;
  let pending = -1;
  const clear = edgeGesture(
    grid,
    n,
    () => true,
    () => {},
    choose,
    (i) => {
      if (pending === i) return;
      pending = i;
      redraw();
    },
  );
  grid.addEventListener("focusin", (ev) => {
    const button = ev.target as HTMLButtonElement;
    grid.querySelector<HTMLButtonElement>('[tabindex="0"]')!.tabIndex = -1;
    button.tabIndex = 0;
  });
  const draw = (q: Puzzle, cells: Edge | undefined, overlay = "", view: Partial<View> = {}) => {
    const selected = pending >= 0 ? [pending] : [];
    const focus = pending < 0 ? cells : undefined;
    const [x, y] = cells ? midpoint(cells, n) : [0, 0];
    const ring =
      cells && pending < 0
        ? `<circle cx="${x}" cy="${y}" r=".26" fill="none" stroke="#6442eb" stroke-width=".055"/>`
        : "";
    svg.innerHTML = board(q, { hidden: new Set(), selected, focus, ...view }) + overlay + ring;
  };
  return Object.assign(draw, { clear });
}

export function mapArt(rows: { cells: Edge; status: EditStatus }[], n: number) {
  return rows
    .map(({ status, cells }) => {
      if (status === "none" || status === "conflict") return "";
      const [x, y] = midpoint(cells, n);
      const [text, color] =
        status === "unique" ? ["1", "#087631"] : status === "multiple" ? ["+", "#6442eb"] : ["?", "#656578"];
      return `<circle cx="${x}" cy="${y}" r=".2" fill="${color}" stroke="white" stroke-width=".025"/>
      <text x="${x}" y="${y + 0.102}" font-size=".29" text-anchor="middle" font-weight="700" fill="white">${text}</text>`;
    })
    .join("");
}

export function candidateChanges(n: number, baseline?: number[], data?: number[]) {
  const highlight: number[] = [];
  let gained = 0,
    lost = 0,
    forced = 0;
  if (data && baseline && baseline[0] && data[0]) {
    for (let i = 0; i < n * n; i++) {
      if (data[i] === baseline[i]) continue;
      highlight.push(i);
      gained += size[data[i] & ~baseline[i]];
      lost += size[baseline[i] & ~data[i]];
      if (size[data[i]] === 1 && size[baseline[i]] > 1) forced++;
    }
  }

  return {
    highlight,
    summary: `Amber cells changed · ${gained} candidate${gained === 1 ? "" : "s"} gained · ${lost} lost · ${forced} newly forced`,
  };
}
