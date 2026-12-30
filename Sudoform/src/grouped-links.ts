import { type Puzzle, rc, nameOf } from "./model.js";
import { type Rule, bit, digits, size } from "./rules.js";
import type { Position } from "./logic.js";

// At least one of the named cells contains the digit. The cells need
// not see one another (for instance, two ends of a non-unique sum).
export interface RequiredDigit {
  cells: number[];
  digit: number;
  via: string;
}

export function groupedLinks(
  p: Puzzle,
  s: Position,
  rules: Rule[],
  required: RequiredDigit[],
  edges: number[][],
  reasons: string[][],
  node: (cell: number, d: number) => number,
  pair: (a: number, b: number, via: string) => void,
) {
  const n = p.n;
  const ids = new Map<string, number>();
  const groups = new Map<number, { cells: number[]; digit: number }>();
  const combined = new Set<string>();
  const distinct = rules.filter((r) => r.distinct);
  function group(cells: number[], d: number) {
    if (cells.length === 1) return node(cells[0], d);
    const ordered = cells.slice().sort((a, b) => a - b);
    const key = d + "@" + ordered.join();
    let id = ids.get(key);
    if (id !== undefined) return id;
    if (groups.size >= 1024) return -1;
    id = edges.length;
    ids.set(key, id);
    groups.set(id, { cells: ordered, digit: d });
    edges.push([], []);
    reasons.push([], []);
    const members = ordered.map((i) => node(i, d));
    // The OR excludes a candidate only when every member excludes it.
    // Edges to previously created groups give group-to-group links too.
    for (const target of new Set(edges[members[0]])) {
      if (target & 1 && members.every((member) => edges[member].includes(target)))
        pair(id, target ^ 1, "all positions conflict");
    }
    for (const member of members) pair(member, id ^ 1, "part of this group");
    return id;
  }
  function strong(a: number, b: number, via: string) {
    if (a < 0 || b < 0 || a === b) return;
    const key = Math.min(a, b) + "," + Math.max(a, b);
    if (combined.has(key)) return;
    combined.add(key);
    pair(a ^ 1, b ^ 1, via);
  }
  function split(cells: number[], d: number, via: string) {
    if (cells.length < 2 || cells.length > 8 || cells.some((i) => size[s.masks[i]] < 2)) return;
    if (cells.length === 2) {
      strong(node(cells[0], d), node(cells[1], d), via);
      return;
    }
    const cuts = new Set<string>();
    function divide(first: number[]) {
      if (
        !first.length ||
        first.length === cells.length ||
        first.length > 4 ||
        cells.length - first.length > 4
      )
        return;
      const rest = cells.filter((i) => !first.includes(i));
      const key = (first.includes(cells[0]) ? first : rest).join();
      if (cuts.has(key)) return;
      cuts.add(key);
      strong(group(first, d), group(rest, d), via);
    }
    for (const r of distinct) {
      const part = cells.filter((i) => r.cells.includes(i));
      if (part.length >= 2) divide(part);
    }
    if (via !== "house" && cells.length <= 4) for (const i of cells) divide([i]);
  }
  for (const q of required) split(q.cells, q.digit, q.via);
  const alsSeen = new Set<string>();
  for (const rule of distinct) {
    const cells = rule.cells;
    if (rule.house)
      for (let d = 1; d <= n; d++) {
        const possible = cells.filter((i) => s.masks[i] & bit(d));
        if (possible.length > 2) split(possible, d, rule.source ? nameOf(rule.source) : "house");
      }
    // In k distinct cells with k+1 available digits, at most one of
    // the digits can be absent. Every pair of digit groups is strong.
    const open = cells.filter((i) => size[s.masks[i]] >= 2 && size[s.masks[i]] <= 5);
    const chosen: number[] = [];
    function visit(at: number, mask: number) {
      for (let j = at; j < open.length; j++) {
        const union = mask | s.masks[open[j]];
        if (size[union] > 5) continue;
        chosen.push(open[j]);
        if (chosen.length >= 2 && size[union] === chosen.length + 1) {
          const key = chosen
            .slice()
            .sort((a, b) => a - b)
            .join();
          if (!alsSeen.has(key)) {
            alsSeen.add(key);
            const ds = digits(union);
            const via = `almost locked set ${chosen.map((i) => rc(i, n)).join(", ")} among ${ds.join(", ")}`;
            const links = ds.map((d) =>
              group(
                chosen.filter((i) => s.masks[i] & bit(d)),
                d,
              ),
            );
            for (let a = 0; a < links.length; a++)
              for (let b = 0; b < a; b++) strong(links[a], links[b], via);
          }
        }
        if (chosen.length < 4 && alsSeen.size < 512) visit(j + 1, union);
        chosen.pop();
      }
    }
    if (alsSeen.size < 512) visit(0, 0);
  }
  return groups;
}
