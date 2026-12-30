import { type Puzzle, nameOf, rc, symbol } from "./model.js";
import { type Rule, bit, digits, size } from "./rules.js";
import type { Move, Position } from "./logic.js";

export interface LinkPoint {
  cell: number;
  digit: number;
  on: boolean;
  via: string;
}

// Even nodes mean a candidate is true. The next odd node is its negation.
// Weak links rule out two truths and strong links rule out two falsehoods.
export function chains(p: Puzzle, s: Position, rules: Rule[]): Move[] {
  const n = p.n;
  const node = (cell: number, d: number) => 2 * (cell * n + d - 1);
  const length = 2 * n ** 3;
  const edges: number[][] = Array.from({ length }, () => []);
  const reasons: string[][] = Array.from({ length }, () => []);
  const pair = (a: number, b: number, via: string) => {
    edges[a].push(b ^ 1);
    edges[b].push(a ^ 1);
    reasons[a].push(via);
    reasons[b].push(via);
  };
  function group(ids: number[], required: boolean, via: string) {
    for (let i = 0; i < ids.length; i++) for (let j = 0; j < i; j++) pair(ids[i], ids[j], via);
    if (required && ids.length === 2) pair(ids[0] ^ 1, ids[1] ^ 1, via);
  }
  const candidates = s.masks.map((mask, i) => (s.values[i] || size[mask] < 2 ? [] : digits(mask)));
  candidates.forEach((ds, i) =>
    group(
      ds.map((d) => node(i, d)),
      true,
      "cell",
    ),
  );
  for (const rule of rules) {
    const { cells, distinct, allowed, source } = rule;
    const via = source ? nameOf(source) : "house";
    if (distinct) {
      for (let d = 1; d <= n; d++) {
        const ids: number[] = [];
        let fixed = false;
        for (const i of cells) {
          if (!(s.masks[i] & bit(d))) continue;
          if (candidates[i].length) ids.push(node(i, d));
          else fixed = true;
        }
        group(ids, !!rule.house && !fixed, via);
      }
    }
    if (!allowed) continue;
    const [i, j] = cells;
    if (!candidates[i].length || !candidates[j].length) continue;
    for (const a of candidates[i]) {
      // When i is not a, all remaining compatible pairs may force j to b.
      let other = 0;
      for (const d of candidates[i]) if (d !== a) other |= allowed[d] & s.masks[j];
      for (const b of candidates[j]) {
        if (!(allowed[a] & bit(b))) pair(node(i, a), node(j, b), via);
        if (other === bit(b)) pair(node(i, a) ^ 1, node(j, b) ^ 1, via);
      }
    }
  }

  const queue = new Uint16Array(length);
  const parent = new Uint16Array(length);
  const visited = new Uint16Array(length);
  const via: string[] = [];
  const result: Move[] = [];
  // Find a shortest contradiction for each assumption. Reuse the frontier
  // and mark nodes by search number to avoid clearing an n³ array per start.
  for (let start = 0; start < length; start++) {
    if (!edges[start].length) continue;
    const goal = start ^ 1;
    let end = 1;
    queue[0] = start;
    visited[start] = start + 1;
    for (let pos = 0; pos < end && visited[goal] !== start + 1; pos++) {
      const from = queue[pos];
      for (let t = 0; t < edges[from].length; t++) {
        const to = edges[from][t];
        if (visited[to] === start + 1) continue;
        visited[to] = start + 1;
        parent[to] = from;
        via[to] = reasons[from][t];
        queue[end++] = to;
        if (to === goal) break;
      }
    }
    if (visited[goal] !== start + 1) continue;
    const chain: LinkPoint[] = [];
    for (let at = goal; ; at = parent[at]) {
      const id = at >> 1;
      chain.push({
        cell: Math.floor(id / n),
        digit: (id % n) + 1,
        on: !(at & 1),
        via: at === start ? "" : via[at],
      });
      if (at === start) break;
    }
    chain.reverse();
    const { cell, digit, on } = chain[0];
    const steps = chain.map((point) => {
      const rule = point.via && !["cell", "house"].includes(point.via) ? ` (${point.via})` : "";
      return `${rc(point.cell, n)} ${point.on ? "=" : "≠"} ${symbol(point.digit)}${rule}`;
    });
    result.push({
      title: "Alternating inference chain",
      focus: [...new Set(chain.map((point) => point.cell))],
      reason: `Assume ${steps.join(" → ")}. This contradicts the assumption. Each dashed link rules out a candidate. Each solid link forces one.`,
      chain,
      place: on ? undefined : [cell, digit],
      remove: on ? [[cell, bit(digit)]] : [],
    });
  }
  return result.sort((a, b) => a.chain!.length - b.chain!.length);
}
