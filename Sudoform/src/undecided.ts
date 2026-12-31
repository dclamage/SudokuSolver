import { edgesOf, type Edge } from "./chaos.js";
import { edgeKey, eligible, isStamp } from "./recipe.js";
import { hasDigits } from "./route.js";
import type { ElementSpec, Puzzle } from "./model.js";

// An omitted edge is decided. Its meaning comes from the ordinary clues
// and negative rules. Only active exceptions need space in the document.
export interface Undecided {
  family: string;
  edges: Edge[];
}

export function markerFamily(e: ElementSpec) {
  if (e.kind === "dot" || e.kind === "ratio" || e.kind === "difference") return "dot";
  if (e.kind === "xv") return "xv";
  if (isStamp(e.recipe)) return e.recipe.family ? "family:" + e.recipe.family : "stamp:" + e.label;
}

export function negativeFamily(e: ElementSpec) {
  if (e.kind === "negativeRatio" || e.kind === "negativeDifference") return "dot";
  if (e.kind === "negativeXV") return "xv";
  if (isStamp(e.recipe) && e.recipe.negative) return markerFamily(e);
}

export function undecidedEdges(p: Puzzle, family: string) {
  return p.undecided?.find((d) => d.family === family)?.edges ?? [];
}

export function openCount(p: Puzzle) {
  return p.undecided?.reduce((n, d) => n + d.edges.length, 0) ?? 0;
}

export function isUndecided(p: Puzzle, family: string, [a, b]: Edge) {
  return undecidedEdges(p, family).some(([i, j]) => edgeKey(i, j) === edgeKey(a, b));
}

export function withUndecided(p: Puzzle, family: string, edges: Edge[]): Puzzle {
  const drafts = (p.undecided ?? []).filter((d) => d.family !== family);
  if (edges.length) drafts.unshift({ family, edges });
  const next = { ...p };
  if (drafts.length) next.undecided = drafts;
  else delete next.undecided;
  return next;
}

export function settleEdge(p: Puzzle, family: string, edge: Edge): Puzzle {
  if (!isUndecided(p, family, edge)) return p;
  return withUndecided(
    p,
    family,
    undecidedEdges(p, family).filter((e) => edgeKey(...e) !== edgeKey(...edge)),
  );
}

export function draftFamilies(p: Puzzle) {
  const keys = new Map<string, string>();
  for (const e of p.elements) {
    const key = negativeFamily(e);
    if (!key) continue;
    keys.set(key, key === "dot" ? "Kropki" : key === "xv" ? "XV" : key.slice(key.indexOf(":") + 1));
  }
  return keys;
}

export function familyEdges(p: Puzzle, family: string) {
  const rules = p.elements.filter((e) => negativeFamily(e) === family);
  return edgesOf(p.n).filter(([i, j]) =>
    rules.some((e) => !isStamp(e.recipe) || eligible(e.recipe.area, p.regions, p.n, i, j)),
  );
}

export function markedEdges(elements: ElementSpec[], family?: string) {
  const occupied = new Set<number>();
  function visit(e: ElementSpec) {
    if (e.group) e.group.children.forEach(visit);
    else if (family ? markerFamily(e) === family : !!markerFamily(e)) {
      if (e.marks) for (const edge of e.marks) occupied.add(edgeKey(...edge));
      else occupied.add(edgeKey(e.cells[0], e.cells[1]));
    }
  }
  elements.forEach(visit);
  return occupied;
}

export function blankEdges(p: Puzzle, family: string) {
  const occupied = markedEdges(p.elements, family);
  return familyEdges(p, family).filter((edge) => !occupied.has(edgeKey(...edge)));
}

// Ordinary palette edits, the global rule switches and region editing
// can all settle edges without going through the dedicated draft editor.
export function reconcileDrafts(p: Puzzle) {
  if (!p.undecided) return;
  if (!hasDigits(p) || p.fill) {
    delete p.undecided;
    return;
  }
  for (const { family, edges } of p.undecided) {
    const blank = new Set(blankEdges(p, family).map((e) => edgeKey(...e)));
    const left = edges.filter((e) => blank.has(edgeKey(...e)));
    if (left.length !== edges.length) p.undecided = withUndecided(p, family, left).undecided;
  }
  if (!p.undecided) delete p.undecided;
}

// Temporary rule groups and intention previews need the same edge
// coverage as the document they would commit.
export function editedElements(p: Puzzle, elements: ElementSpec[]) {
  const q = { ...p, elements };
  reconcileDrafts(q);
  return q;
}

export function validateDrafts(p: Puzzle) {
  const drafts = p.undecided;
  if (drafts === undefined) return;
  if (!hasDigits(p) || p.fill) throw Error("Draft markers need a digit grid.");
  const families = draftFamilies(p);
  if (!Array.isArray(drafts) || drafts.length > families.size) throw Error("Invalid marker drafts.");
  for (const d of drafts) {
    if (!d || !families.delete(d.family) || !Array.isArray(d.edges) || !d.edges.length)
      throw Error("Choose an active negative rule for each marker draft.");
    const available = new Set(blankEdges(p, d.family).map((e) => edgeKey(...e)));
    for (const e of d.edges) {
      if (
        !Array.isArray(e) ||
        e.length !== 2 ||
        e[0] >= e[1] ||
        !e.every((i) => Number.isInteger(i) && i >= 0 && i < p.n * p.n) ||
        !available.delete(edgeKey(e[0], e[1]))
      )
        throw Error("Undecided markers need distinct, unmarked edges covered by the rule.");
    }
  }
}
