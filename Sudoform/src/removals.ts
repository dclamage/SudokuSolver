import { type Puzzle, groupCells, nameOf, physical } from "./model.js";
import { valueText } from "./values.js";
import { fieldName } from "./fields.js";

export interface Removal {
  kind:
    "given" | "center" | "element" | "field" | "route" | "links" | "blocked" | "walls" | "joins" | "borders";
  index: number;
  cells: number[];
  label: string;
}
export function removals(p: Puzzle) {
  const result: Removal[] = [];
  function add(kind: Removal["kind"], index: number, label: string, cells = [index]) {
    result.push({ kind, index, label, cells });
  }
  p.givens.forEach((v, i) => {
    if (v) add("given", i, (p.fill ? "Size " : "Given ") + valueText(p, v));
  });
  if (!p.centerHints)
    p.givenMarks?.center.forEach((mask, i) => {
      if (mask || p.givenMarks?.largeSizes?.center[i].length) add("center", i, "Center marks");
    });
  p.elements.forEach((e, i) => {
    if (!physical(e.kind)) return;
    const detail =
      e.kind === "dot" ? (e.value === 2 ? " · Black" : " · White") : e.value != null ? " · " + e.value : "";
    add("element", i, nameOf(e) + detail, groupCells([e]));
  });
  p.field?.clues.forEach((v, i) => {
    if (v) add("field", i, fieldName(p.field!, v));
  });
  p.route?.cells.forEach((v, i) => {
    if (v) add("route", i, v === 1 ? "Visit" : p.route!.cover === "open" ? "Block" : "Skip");
  });
  const bounds = p.fill ?? p.chaos;
  for (const k of ["joins", "borders"] as const)
    bounds?.[k].forEach((edge, i) => add(k, i, k === "joins" ? "Join" : "Border", edge));
  for (const k of ["links", "blocked", "walls"] as const)
    p.route?.[k].forEach((edge, i) =>
      add(k, i, k === "links" ? "Required step" : k === "blocked" ? "Blocked step" : "Wall", edge),
    );
  return result;
}

export function without(p: Puzzle, r: Removal) {
  const q = structuredClone(p);
  const { kind, index } = r;
  switch (kind) {
    case "given":
      q.givens[index] = 0;
      break;
    case "center":
      q.givenMarks!.center[index] = 0;
      if (q.givenMarks?.largeSizes) q.givenMarks.largeSizes.center[index] = [];
      break;
    case "element":
      q.elements.splice(index, 1);
      break;
    case "field":
      q.field!.clues[index] = 0;
      if (q.field?.kind === "tapa" && q.field.printOrder) q.field.printOrder[index] = "";
      break;
    case "route":
      q.route!.cells[index] = 0;
      break;
    case "joins":
    case "borders":
      (q.fill ?? q.chaos)![kind].splice(index, 1);
      break;
    default:
      q.route![kind].splice(index, 1);
  }
  return q;
}
