import { checkYajilin, addYajilin, seedYajilin, type Yajilin } from "./yajilin.js";
import { type Segment, type Lattice, checkSegment, pairKey } from "./grid-geometry.js";
import { loopParity } from "./loop-parity.js";
import { pearlRule, type Pearl } from "./pearls.js";
import { groupedProblem } from "./answer-groups.js";
import type { Board, Rule } from "./rules.js";

export const pearlRules =
  "Draw one loop through all pearls. Go straight through white and turn in at least one adjacent cell. Turn at black and go straight in both adjacent cells.";
export const borderRules =
  "Draw a single loop along cell borders. Each number counts how many of the four sides the loop uses.";
export const loopNames = { cells: "Centers", borders: "Borders" };
export type Layer = keyof typeof loopNames;
export interface Link {
  layer: Layer;
  edge: Segment;
  value: 1 | 2;
}
export interface Loops {
  only?: Layer;
  yajilin?: Yajilin;
  pearls?: Record<number, Pearl>;
  numbers: Record<number, number>;
  portals: Segment[];
  marks: Link[];
  intentions: Link[];
  separate: boolean;
}
export const emptyLoops = (only?: Layer): Loops => ({
  ...(only ? { only } : {}),
  ...(only === "cells" ? { pearls: {} } : {}),
  numbers: {},
  portals: [],
  marks: [],
  intentions: [],
  separate: false,
});

export function loopGeometry(board: Lattice, p: Loops) {
  const cells = p?.only === "borders" ? [] : board.inside.map((s) => s.cells as Segment);
  const borders = p?.only === "cells" ? [] : Array.from(board.sides.values(), (s) => s.corners);
  const slots = {
    cells: new Map(cells.map((e, i) => [pairKey(...e), i])),
    borders: new Map<number, number>(),
  };
  if (!p || typeof p.separate !== "boolean" || !Array.isArray(p.portals) || p.portals.length > 26)
    throw Error("Invalid loop setup.");
  if (
    p.only !== undefined &&
    ((p.only !== "cells" && p.only !== "borders") || p.separate || p.portals.length)
  )
    throw Error("Single loops use adjacent points without portals.");
  const mesh = p.yajilin !== undefined ? checkYajilin(board, p.yajilin) : undefined;
  if (mesh && (p.only !== "cells" || p.pearls !== undefined))
    throw Error("Yajilin uses only center lines and arrow clues.");
  if (p.only === "cells" && !mesh) {
    if (
      !p.pearls ||
      typeof p.pearls !== "object" ||
      Array.isArray(p.pearls) ||
      Object.entries(p.pearls).some(
        ([id, color]) =>
          String(+id) !== id || !board.index.has(+id) || (color !== "black" && color !== "white"),
      )
    )
      throw Error("Put black and white pearls on active cells.");
  } else if (p.pearls !== undefined) throw Error("Use a Masyu board for pearl clues.");
  const ends = new Set<number>();
  for (const edge of p.portals) {
    checkSegment(edge);
    const k = pairKey(...edge);
    if (edge.some((id) => !board.index.has(id) || ends.has(id)) || slots.cells.has(k))
      throw Error("Connect two unused, nonadjacent centers for a portal.");
    edge.forEach((id) => ends.add(id));
    slots.cells.set(k, cells.length);
    cells.push(edge);
  }
  borders.forEach((e, i) => slots.borders.set(pairKey(...e), i + cells.length));
  const rings = new Map<number, number[]>();
  if (borders.length)
    for (const [id, sides] of board.around)
      rings.set(
        id,
        sides.map((s) => slots.borders.get(s.key)!),
      );
  if (
    !p.numbers ||
    typeof p.numbers !== "object" ||
    Array.isArray(p.numbers) ||
    Object.entries(p.numbers).some(
      ([id, n]) => String(+id) !== id || !rings.has(+id) || !Number.isInteger(n) || n < 0 || n > 4,
    )
  )
    throw Error("Use a count from 0 to 4 on an active square.");
  const slot = ({ layer, edge }: Link) => slots[layer].get(pairKey(...edge))!;
  for (const list of [p.marks, p.intentions]) {
    const seen = new Set<number>();
    if (!Array.isArray(list) || list.length > cells.length + borders.length)
      throw Error("Invalid segment list.");
    for (const mark of list) {
      if (!mark || !["cells", "borders"].includes(mark.layer) || ![1, 2].includes(mark.value))
        throw Error("Invalid segment.");
      checkSegment(mark.edge);
      const i = slot(mark);
      if (i === undefined || seen.has(i)) throw Error("Each mark needs its own available segment.");
      seen.add(i);
    }
  }
  return { cells, borders, rings, slots, slot, mesh, inside: board.inside };
}
export type LoopGeometry = ReturnType<typeof loopGeometry>;

export function publicLoops(p: Loops): Loops {
  return {
    ...(p.only ? { only: p.only } : {}),
    ...(p.pearls ? { pearls: { ...p.pearls } } : {}),
    ...(p.yajilin
      ? {
          yajilin: {
            ...(p.yajilin.plainArrows ? { plainArrows: true as const } : {}),
            arrows: Object.fromEntries(
              Object.entries(p.yajilin.arrows).map(([id, a]) => [
                id,
                a === "block" ? a : { count: a.count, direction: a.direction },
              ]),
            ),
            marks: { ...p.yajilin.marks },
            intentions: {},
          },
        }
      : {}),
    numbers: { ...p.numbers },
    portals: p.portals.map(([a, b]) => [a, b]),
    separate: p.separate,
    marks: p.marks.map(({ layer, value, edge: [a, b] }) => ({ layer, value, edge: [a, b] })),
    intentions: [],
  };
}

export function setLink(list: Link[], mark: Link | Omit<Link, "value">, value?: 1 | 2) {
  const k = pairKey(...mark.edge);
  const i = list.findIndex((m) => m.layer === mark.layer && pairKey(...m.edge) === k);
  if (i >= 0) list.splice(i, 1);
  if (value) list.push({ layer: mark.layer, edge: mark.edge, value });
}

// Edge masks are 1 for drawn and 2 for absent. A vertex has degree
// zero or two. A square clue instead fixes an exact incident edge count.
function degree(cells: number[], target?: number): Rule {
  return {
    cells,
    filter(b) {
      let fixed = 0,
        possible = 0;
      for (const i of cells) {
        fixed += +(b[i] === 1);
        possible += b[i] & 1;
      }
      const need = target ?? (fixed ? 2 : possible < 2 ? 0 : -1);
      if (need === -1) return true;
      if (fixed > need || possible < need) return false;
      if (possible === need || fixed === need) {
        const state = possible === need ? 1 : 2;
        for (const i of cells) if (b[i] === 3) b[i] = state;
      }
      return true;
    },
  };
}

// A simple loop lies entirely in one biconnected block. A bridge can
// never belong to it, even if it is the only portal joining two islands.
// Compute blocks once per edit, after seeding the known missing segments.
function restrictBlocks(board: Board, start: number, incident: number[][], a: Uint16Array, b: Uint16Array) {
  const order = new Uint16Array(incident.length);
  const low = new Uint16Array(incident.length);
  const block = new Uint16Array(a.length);
  const stack: number[] = [];
  let time = 0,
    count = 0;
  function visit(u: number, parent: number) {
    order[u] = low[u] = ++time;
    for (const slot of incident[u]) {
      const i = slot - start;
      if (i === parent || !(board[slot] & 1)) continue;
      const v = a[i] === u ? b[i] : a[i];
      if (order[v] >= order[u]) continue;
      stack.push(i);
      if (order[v]) {
        low[u] = Math.min(low[u], order[v]);
        continue;
      }
      visit(v, i);
      low[u] = Math.min(low[u], low[v]);
      if (low[v] < order[u]) continue;
      if (low[v] > order[u]) {
        stack.pop();
        board[slot] &= 2;
      } else {
        ++count;
        let next;
        do {
          next = stack.pop()!;
          block[next] = count;
        } while (next !== i);
      }
    }
  }
  for (let u = 0; u < incident.length; u++) if (!order[u]) visit(u, -1);
  if (count < 2) return;
  for (let i = 0; i < a.length; i++) {
    if (board[start + i] !== 1) continue;
    for (let j = 0; j < a.length; j++) if (block[j] !== block[i]) board[start + j] &= 2;
    break;
  }
}

function cycle(edges: Segment[], start: number, filters: Rule[]) {
  const nodes = new Map<number, number>();
  function node(i: number) {
    if (!nodes.has(i)) nodes.set(i, nodes.size);
    return nodes.get(i)!;
  }
  const a = Uint16Array.from(edges, (e) => node(e[0])),
    b = Uint16Array.from(edges, (e) => node(e[1]));
  const incident = Array.from(nodes, () => [] as number[]);
  const cells = edges.map((_, i) => i + start);
  for (let i = 0; i < edges.length; i++) {
    incident[a[i]].push(i + start);
    incident[b[i]].push(i + start);
  }
  for (const at of incident) filters.push(degree(at));
  const parent = new Uint16Array(nodes.size);
  const active = new Uint8Array(nodes.size);
  function find(x: number) {
    while (x !== parent[x]) x = parent[x] = parent[parent[x]];
    return x;
  }
  // Enqueue the global checks first on a change. The stack then runs
  // cheap degree and clue rules before scanning the entire graph.
  // Close exactly one component. Reuse the forest on every call.
  filters.unshift({
    cells,
    filter(board: Board) {
      for (let j = 0; j < parent.length; j++) parent[j] = j;
      active.fill(0);
      let components = 0;
      let closed = -1,
        possible = false;
      for (let i = 0; i < edges.length; i++) {
        const state = board[start + i];
        if (state & 1) possible = true;
        if (state !== 1) continue;
        if (!active[a[i]]) {
          active[a[i]] = 1;
          components++;
        }
        if (!active[b[i]]) {
          active[b[i]] = 1;
          components++;
        }
        const u = find(a[i]),
          v = find(b[i]);
        if (u !== v) {
          parent[u] = v;
          components--;
        } else if (closed !== -1) return false;
        else closed = u;
      }
      if (closed >= 0) {
        const root = find(closed);
        for (let i = 0; i < edges.length; i++) {
          if (board[start + i] === 1) {
            if (find(a[i]) !== root) return false;
          } else board[start + i] = 2;
        }
      } else if (components > 1) {
        // Closing any one strand would exclude the other lines. Then
        // include undecided edges to test whether the strands can meet.
        for (let i = 0; i < edges.length; i++)
          if (board[start + i] === 3 && active[a[i]] && active[b[i]] && find(a[i]) === find(b[i]))
            board[start + i] = 2;
        let base = -1;
        for (let i = 0; i < edges.length; i++) {
          if (board[start + i] === 1) base = a[i];
          if (board[start + i] !== 3) continue;
          const u = find(a[i]),
            v = find(b[i]);
          if (u !== v) parent[u] = v;
        }
        const root = find(base);
        for (let i = 0; i < edges.length; i++)
          if (board[start + i] !== 2 && find(a[i]) !== root) {
            if (board[start + i] === 1) return false;
            board[start + i] = 2;
          }
      }
      return possible;
    },
  });
  return (board: Board) => restrictBlocks(board, start, incident, a, b);
}

// Following constrained endpoints works well for Masyu. On border
// counts, scan the grid for the first answers. A targeted probe then
// focuses on junctions near segments still lacking enough witnesses.
function loopPicker(p: Loops, g: LoopGeometry) {
  const borders = p.only === "borders",
    edges = g[p.only!];
  const choice: [number, number] = [-1, 1];
  const at = new Map<number, number[]>();
  const base = new Uint8Array(edges.length);
  for (let j = 0; j < edges.length; j++)
    for (const i of edges[j]) {
      if (!at.has(i)) at.set(i, []);
      at.get(i)!.push(j);
      if (p.pearls?.[i]) base[j]++;
    }
  const groups = [...at.values()],
    vertices = groups.length;
  for (const id of Object.keys(p.numbers)) {
    const ring = g.rings.get(+id)!;
    groups.push(ring);
    for (const i of ring) base[i]++;
  }
  const scores = new Uint16Array(edges.length),
    empty = !base.some(Boolean);
  return (b: Board, covered?: Board) => {
    if ((borders && !covered) || empty) {
      const i = b.indexOf(3);
      if (i < 0) return;
      choice[0] = i;
      choice[1] = covered?.[i] === 2 ? 1 : 2;
      return choice;
    }
    scores.set(base);
    for (let j = 0; j < groups.length; j++) {
      const slots = groups[j];
      let open = 0,
        used = 0,
        missing = 0;
      for (let k = 0; k < slots.length; k++) {
        const i = slots[k],
          state = b[i];
        if (state === 3) open++;
        else {
          used += Number(state === 1);
          if (covered && !(state & covered[i])) missing++;
        }
      }
      if (!open) continue;
      // A missing witness outranks any junction degree or pearl.
      const score = borders ? (j >= vertices ? 2 : 1) * (4 - open) + 60 * missing : (used ? 6 : 0) + 4 - open;
      for (let k = 0; k < slots.length; k++) scores[slots[k]] += score;
    }
    let best = -1,
      high = -1;
    for (let i = 0; i < edges.length; i++)
      if (b[i] === 3 && scores[i] > high) {
        high = scores[i];
        best = i;
      }
    if (best < 0) return;
    choice[0] = best;
    choice[1] = borders ? (covered?.[best] === 2 ? 1 : 2) : covered?.[best] === 1 ? 2 : 1;
    return choice;
  };
}

export function loopProblem(p: Loops, g: LoopGeometry, honor = false) {
  const cells = new Uint16Array(g.cells.length).fill(3),
    borders = new Uint16Array(g.borders.length).fill(3);
  if (p.only !== "borders" && !cells.length) throw Error("Keep at least two neighboring cells.");
  const prepare: ((board: Board) => void)[] = [];
  const problem = groupedProblem(
    [
      { id: "cells", role: "answer" as const, domains: cells },
      { id: "borders", role: "answer" as const, domains: borders },
      { id: "shade", role: "answer" as const, domains: new Uint16Array(g.mesh?.active.length ?? 0).fill(3) },
    ].filter((group) => group.domains.length),
    (slot) => {
      const filters: Rule[] = [];
      if (cells.length) prepare.push(cycle(g.cells, slot("cells"), filters));
      if (borders.length) prepare.push(cycle(g.borders, slot("borders"), filters));
      if (p.yajilin) addYajilin(p.yajilin, g.mesh!, g.cells, filters, slot("shade"));
      if (p.pearls)
        for (const [id, color] of Object.entries(p.pearls))
          filters.push(pearlRule(g.slots.cells, +id, color));
      for (const [id, n] of Object.entries(p.numbers)) filters.push(degree(g.rings.get(+id)!, n));
      if (p.separate)
        g.inside.forEach((side, i) => {
          const j = g.slots.borders.get(side.key)!;
          filters.push({
            cells: [i, j],
            filter(b) {
              if (b[i] === 1) b[j] &= 2;
              if (b[j] === 1) b[i] &= 2;
              return !!(b[i] && b[j]);
            },
          });
        });
      if (p.only) filters.unshift(loopParity(p, g));
      return filters;
    },
  );
  if (p.only) {
    problem.prefer = loopPicker(p, g);
    problem.shareCandidates = true;
  }
  for (const m of p.marks) problem.domains[g.slot(m)] &= m.value;
  if (honor) for (const m of p.intentions) problem.domains[g.slot(m)] &= m.value;
  for (const [id, n] of Object.entries(p.numbers)) {
    if (n === 0 || n === 4) for (const i of g.rings.get(+id)!) problem.domains[i] &= n === 0 ? 2 : 1;
  }
  if (p.yajilin) seedYajilin(problem.domains, p.yajilin, g.mesh!, g.cells, honor);
  for (const prune of prepare) prune(problem.domains);
  return problem;
}
