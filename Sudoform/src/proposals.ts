import { reconcileDrafts } from "./undecided.js";
import { squareName } from "./exterior.js";
import { type Puzzle, type ElementSpec, nameOf } from "./model.js";
import { fieldName } from "./fields.js";
import { setRegionEdge, type Edge } from "./chaos.js";
import { hasDigits, markRoute } from "./route.js";
import { valueText } from "./values.js";

export type Family =
  "given" | "dot" | "xv" | "killer" | "arrow" | "thermo" | "renban" | "layout" | "tapa" | "route" | "steps" | "region";
export interface Proposal {
  family: Family;
  cells: number[];
  value: number;
}
export function families(p: Puzzle) {
  const result: Partial<Record<Family, string>> = {};
  if (hasDigits(p)) result.given = p.fill ? "Sizes" : "Givens";
  if (hasDigits(p) && !p.fill)
    Object.assign(result, {
      dot: "Kropki",
      xv: "XV",
      killer: "Cages",
      arrow: "Arrows",
      thermo: "Thermos",
      renban: "Renbans",
    });
  if (p.field?.kind === "tapa") result.tapa = "Tapa numbers";
  if (p.field) result.layout = "Layout";
  if (p.route) {
    if (p.route.cover !== "all") result.route = "Visits";
    result.steps = "Steps";
  }
  if (p.chaos || p.fill) result.region = "Borders";
  return result;
}

export function describeProposal(p: Puzzle, s: Proposal) {
  const { family, value } = s;
  switch (family) {
    case "given":
      return (p.fill ? "Size " : "Given ") + valueText(p, value);
    case "dot":
      return value === 1 ? "White dot" : "Black dot";
    case "xv":
      return value === 5 ? "V" : "X";
    case "tapa":
    case "layout":
      return fieldName(p.field!, value);
    case "region":
      return value === 1 ? "Join" : "Border";
    case "steps":
      return value === 1 ? "Use step" : "Block step";
    case "route":
      return value === 1 ? "Visit" : "Skip";
    case "killer":
      return "Cage · " + value;
    default:
      return nameOf({ kind: family, cells: s.cells });
  }
}
export function location(p: Puzzle, cells: number[]) {
  return cells.map((i) => squareName(p.n, i)).join(" → ");
}
export function propose(p: Puzzle, s: Proposal): Puzzle {
  const { family, value, cells } = s;
  const q = structuredClone(p);
  switch (family) {
    case "given":
      q.givens[cells[0]] = value;
      break;
    case "tapa":
    case "layout":
      q.field!.clues[cells[0]] = value;
      break;
    case "region":
      setRegionEdge((q.chaos ?? q.fill)!, cells as Edge, value === 1 ? "join" : "border");
      break;
    case "route":
      q.route!.cells[cells[0]] = value;
      break;
    case "steps":
      markRoute(q.route!, cells as Edge, value === 1 ? "links" : "blocked");
      break;
    default: {
      const e: ElementSpec = { kind: family, cells };
      if (value) e.value = value;
      q.elements.push(e);
      reconcileDrafts(q);
    }
  }
  return q;
}
