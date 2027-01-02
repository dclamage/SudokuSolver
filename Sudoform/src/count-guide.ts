import { gridEngine, gridField, type CustomGrid } from "./custom-grid.js";
import { guideExamples, layoutExamples } from "./example-survey.js";
import type { Puzzle } from "./model.js";
import { countLayers, editCount, scopeAt, type CountField } from "./puzzle-types.js";

// A guide is temporary. Even on a hybrid board we only display its shading.
export interface CountGuide {
  layout: number[];
  counts: number[]; // -1 means this position cannot take a clue in the guide.
}

export function countGuides(q: Puzzle | CustomGrid, intended: boolean): CountGuide[] {
  if ("format" in q) {
    const f = gridField(q);
    const answers = layoutExamples(gridEngine(q, undefined, intended), f.clues);
    return answers.map((answer) => projectGuide(q.frame!.width, f, answer));
  }
  const f = q.field;
  if (f?.kind !== "template") throw Error("Choose a count grid.");
  return guideExamples(q, intended ? undefined : []).map((answer) => projectGuide(q.n, f, answer));
}

export function projectGuide(n: number, f: CountField, answer: number[]): CountGuide {
  const size = f.clues.length, height = size / n;
  const start = f.digits ? size : 0;
  const layout = answer.slice(start, start + size);
  if (layout.length !== size || layout.some((v) => v !== 1 && v !== 2))
    throw Error("Choose a complete shading.");
  const counts = new Array<number>(f.counts.length).fill(-1);
  for (const { tool, start, end } of countLayers(n, f.definition, height)) {
    for (let at = start; at < end; at++) {
      if (tool.fixed && layout[at - start] !== tool.fixed) continue;
      const cells = scopeAt(n, tool, at - start, height);
      if (!cells.length) continue;
      let total = 0;
      for (const i of cells) if (layout[i] === tool.tone) total++;
      counts[at] = total;
    }
  }
  return { layout, counts };
}

// The first position sets the action for the entire stroke. A revisit
// cannot toggle a clue back or remove a nudge on an unchanged position.
export function paintCounts(f: CountField, guide: CountGuide, positions: number[]) {
  if (!positions.length || guide.counts[positions[0]] < 0) return;
  const erase = f.counts[positions[0]] >= 0;
  let changed = 0;
  for (const at of positions) {
    const v = erase ? -1 : guide.counts[at];
    if (guide.counts[at] === undefined || guide.counts[at] < 0 || f.counts[at] === v) continue;
    editCount(f, at, v);
    changed++;
  }
  return changed;
}
