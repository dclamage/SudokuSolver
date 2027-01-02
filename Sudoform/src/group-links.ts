import type { Category } from "./color-facts.js";
import { digits } from "./rules.js";
import type { Sides } from "./group-options.js";

export interface Edge {
  left: number;
  right: number;
  via: string;
  allowed: Uint16Array;
}

interface Link {
  left: number;
  right: number;
  flip: number;
  evidence: Edge[];
  shared?: [number, number];
}
export interface Component {
  sides: Sides;
  edges: Link[];
}

// Project from the directed pair tables used by the ordinary solver.
export function project(edge: Edge, left: number, right: number, groups: Category[]) {
  return groups.map((g) => {
    let support = 0;
    for (const d of digits(g.mask & left)) support |= edge.allowed[d];
    return support & right;
  });
}

// Infer durable relations from the public rules, independently of the
// current pencilmarks. Only a two-group partition has an opposite side.
export function groupRelations(edges: Edge[], ids: number[], groups: Category[]) {
  const links: Link[] = [];
  const different = new Map<number, Map<number, Edge>>();
  function apart(a: number, b: number, edge: Edge) {
    if (!different.has(a)) different.set(a, new Map());
    different.get(a)!.set(b, edge);
  }
  const all = groups.reduce((m, g) => m | g.mask, 0);
  for (const edge of edges) {
    const { left, right } = edge;
    const l = ids[left],
      r = ids[right];
    const supports = project(edge, all, all, groups);
    let same = 0,
      other = 0;
    for (let k = 0; k < groups.length; k++) {
      same |= supports[k] & groups[k].mask;
      other |= supports[k] & ~groups[k].mask;
    }
    if (!same && !other) throw Error("No digit pair satisfies this clue.");
    if (same && other) continue;
    if (!same && l === r) throw Error("Matching labels cannot belong to different groups.");
    if (l === r) continue;
    if (!other || groups.length === 2) {
      links.push({ left: l, right: r, flip: Number(!!other), evidence: [edge] });
    } else if (groups.length === 3) {
      apart(l, r, edge);
      apart(r, l, edge);
    }
  }

  // If A and B are different, all their common neighbors need the
  // remaining group. This recognizes overlapping triples on a line,
  // crossings and arbitrary user-defined pair tables alike.
  for (const [a, neighbors] of different) {
    for (const [b, ab] of neighbors) {
      if (a >= b) continue;
      const others = different.get(b)!;
      let first: number | undefined;
      for (const c of neighbors.keys()) {
        if (!others.has(c)) continue;
        if (first === undefined) {
          first = c;
          continue;
        }
        links.push({
          left: first,
          right: c,
          flip: 0,
          shared: [a, b],
          evidence: [ab, neighbors.get(first)!, others.get(first)!, neighbors.get(c)!, others.get(c)!],
        });
      }
    }
  }
  return links;
}

export function orientations(relations: Link[], ids: number[]) {
  const components: Component[] = [];
  const part = new Int16Array(ids.length).fill(-1),
    side = new Int8Array(ids.length);
  const links: { to: number; edge: Link }[][] = ids.map(() => []);
  for (const edge of relations) {
    links[edge.left].push({ to: edge.right, edge });
    links[edge.right].push({ to: edge.left, edge });
  }
  for (const id of ids) {
    if (part[id] >= 0) continue;
    const c: Component = { sides: [[], []], edges: [] };
    part[id] = components.length;
    const queue = [id];
    for (const i of queue) {
      c.sides[side[i]].push(i);
      for (const { to, edge } of links[i]) {
        const next = side[i] ^ edge.flip;
        if (part[to] !== -1) {
          if (side[to] !== next) throw Error("These clues require both the same and opposite groups.");
          continue;
        }
        part[to] = components.length;
        side[to] = next;
        queue.push(to);
        c.edges.push(edge);
      }
    }
    components.push(c);
  }
  return { components, part, side };
}
