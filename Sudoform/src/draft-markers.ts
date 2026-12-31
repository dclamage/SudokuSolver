import type { Edge } from "./chaos.js";
import { negativeValues, type ElementSpec, type Puzzle } from "./model.js";
import { edgeKey, isStamp } from "./recipe.js";
import { familyEdges, markedEdges, markerFamily, undecidedEdges, withUndecided } from "./undecided.js";

export interface Decision {
  cells: Edge;
  brush: string;
}

export interface Brush {
  id: string;
  label: string;
  mark?: ElementSpec;
}

export function brushes(p: Puzzle, family: string): Brush[] {
  const result: Brush[] = [{ id: "blank", label: "Blank" }];
  const add = (id: string, label: string, mark: ElementSpec) => {
    if (!result.some((b) => b.id === id)) result.push({ id, label, mark });
  };
  if (family === "dot") {
    add("white", "White", { kind: "dot", value: 1, cells: [] });
    add("black", "Black", { kind: "dot", value: 2, cells: [] });
    for (const rule of p.elements) {
      if (rule.kind === "negativeRatio")
        for (const value of negativeValues(rule))
          if (value !== 2) add("r" + value, "1∶" + value, { kind: "ratio", value, cells: [] });
      if (rule.kind === "negativeDifference")
        for (const value of negativeValues(rule))
          if (value !== 1) add("d" + value, "Diff " + value, { kind: "difference", value, cells: [] });
    }
  } else if (family === "xv") {
    add("x", "X", { kind: "xv", value: 10, cells: [] });
    add("v", "V", { kind: "xv", value: 5, cells: [] });
  } else {
    for (const [i, e] of p.elements.entries())
      if (isStamp(e.recipe) && markerFamily(e) === family) add("stamp" + i, e.label!, e);
  }
  return result;
}

// One pass over the old clues, even for a whole grid of decisions. A
// group owns its artwork and is never dismantled by an edge brush.
export function paintMarkers(p: Puzzle, family: string, edits: Decision[]): Puzzle {
  if (!edits.length) return p;
  const tools = brushes(p, family);
  const eligible = new Set(familyEdges(p, family).map((e) => edgeKey(...e)));
  const grouped = markedEdges(
    p.elements.filter((e) => e.group),
    family,
  );
  const previous = new Map<number, ElementSpec | null>();
  for (const e of p.elements) {
    if (markerFamily(e) !== family) continue;
    for (const [a, b] of e.marks ?? [e.cells]) {
      const key = edgeKey(a, b);
      previous.set(key, previous.has(key) ? null : e);
    }
  }
  const pending = new Set(undecidedEdges(p, family).map((e) => edgeKey(...e)));
  const changed = new Map<number, { cells: Edge; mark?: ElementSpec; open: boolean }>();
  for (const {
    cells: [i, j],
    brush,
  } of edits) {
    const key = edgeKey(i, j);
    if (!eligible.has(key)) throw Error("Choose an edge covered by this rule.");
    if (grouped.has(key)) throw Error("Edit the rule group that owns this marker.");
    const tool = tools.find((b) => b.id === brush);
    if (!tool && brush !== "open") throw Error("Choose a marker, blank or undecided.");
    const old = previous.get(key);
    if (old === null) throw Error("Edit stacked markers individually in Elements.");
    if (
      old &&
      (tool?.mark === old ||
        (!isStamp(old.recipe) && tool?.mark?.kind === old.kind && tool.mark.value === old.value))
    )
      continue;
    if (!old && !tool?.mark && pending.has(key) === (brush === "open")) continue;
    changed.set(key, { cells: [Math.min(i, j), Math.max(i, j)], mark: tool?.mark, open: brush === "open" });
  }
  if (!changed.size) return p;
  const edges = undecidedEdges(p, family).filter((e) => !changed.has(edgeKey(...e)));
  const elements: ElementSpec[] = [];
  for (const e of p.elements) {
    if (markerFamily(e) !== family) elements.push(e);
    else if (isStamp(e.recipe)) {
      const marks = e.marks!.filter((edge) => !changed.has(edgeKey(...edge)));
      for (const { cells, mark } of changed.values()) if (mark === e) marks.push(cells);
      elements.push({ ...e, marks });
    } else if (!changed.has(edgeKey(e.cells[0], e.cells[1]))) elements.push(e);
  }
  for (const { cells, mark, open } of changed.values()) {
    if (open) edges.push(cells);
    else if (mark && !isStamp(mark.recipe)) elements.push({ ...mark, cells });
  }
  return withUndecided({ ...p, elements }, family, edges);
}
