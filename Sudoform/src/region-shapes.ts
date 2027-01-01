import { markValue, regionRays } from "./region-clues.js";
import { orthogonal, regionClues, type Edge } from "./chaos.js";
import { range, rc, type Puzzle } from "./model.js";
import { bit, size, type Board } from "./rules.js";

export interface Shape {
  cells: number[];
  // For clues counting their own region, alternate cell and digit mask.
  counts: number[];
}

export function fitsDigits(s: Shape, b: Board) {
  let fixed = 0,
    possible = 0;
  for (const i of s.cells) {
    const m = b[i];
    if (size[m] === 1) {
      if (fixed & m) return false;
      fixed |= m;
    }
    possible |= m;
  }
  if (size[possible] < s.cells.length) return false;
  for (let k = 0; k < s.counts.length; k += 2) if (!(b[s.counts[k]] & s.counts[k + 1])) return false;
  return true;
}

export interface LocalRequest {
  anchor: number;
  include: number[];
  exclude: number[];
  pockets: boolean;
}

// Shared generator for a single inspected region and an unlabeled cover of
// the board. Cells left behind in separate areas cannot share a future region.
export class ShapeGenerator {
  readonly n: number;
  readonly total: number;
  readonly neighbors: number[][];
  readonly incompatible: number[][];
  readonly same: number[][];
  readonly centers: number[];
  readonly marks: { at: number; rays: number[][]; include: boolean }[];
  private readonly nearby: number[][];
  private readonly visited: Uint16Array;
  private readonly queue: Uint16Array;
  private stamp = 0;

  constructor(p: Puzzle, extra: { join?: Edge; apart?: Edge } = {}, geometryOnly = false) {
    this.n = p.n;
    this.total = p.n * p.n;
    const all = range(this.total),
      n = p.n;
    this.incompatible = all.map(() => []);
    this.same = all.map(() => []);
    const { joins, apart, centers } = regionClues(p);
    if (extra.join) joins.push(extra.join);
    if (extra.apart) apart.push(extra.apart);
    for (const [a, b] of joins) {
      this.same[a].push(b);
      this.same[b].push(a);
    }
    for (const [a, b] of apart) {
      this.incompatible[a].push(b);
      this.incompatible[b].push(a);
    }
    this.centers = centers;
    this.marks = geometryOnly
      ? []
      : (p.chaos?.marks ?? []).map((m) => ({ at: m.at, rays: regionRays(n, m.at, m), include: m.include }));
    this.neighbors = all.map((i) => orthogonal(n, i).filter((j) => !this.incompatible[i].includes(j)));
    this.nearby = all.map((i) =>
      all.filter(
        (j) => Math.abs((i % n) - (j % n)) <= 1 && Math.abs(Math.floor(i / n) - Math.floor(j / n)) <= 1,
      ),
    );
    this.visited = new Uint16Array(this.total);
    this.queue = new Uint16Array(this.total);
  }

  // Markers avoid clearing a board on every flood fill.
  divisible(blocked: ArrayLike<number>) {
    const { n, total, visited, queue, neighbors } = this;
    if (++this.stamp === 65535) {
      visited.fill(0);
      this.stamp = 1;
    }
    const tag = this.stamp;
    for (let i = 0; i < total; i++) {
      if (blocked[i] === 1 || visited[i] === tag) continue;
      let end = 1;
      visited[i] = tag;
      queue[0] = i;
      for (let k = 0; k < end; k++)
        for (const j of neighbors[queue[k]]) {
          if (visited[j] === tag || blocked[j] === 1) continue;
          queue[end++] = j;
          visited[j] = tag;
        }
      if (end % n) return false;
    }
    return true;
  }

  // Explain a contradiction without claiming that a partial shape can be
  // completed. Distinguish blocked access from unfillable leftover islands.
  explain(request: LocalRequest): string {
    const { n, same, incompatible, neighbors } = this;
    const name = (i: number) => rc(i, n);
    const must = new Set([request.anchor, ...request.include]);
    const forbidden = new Set(request.exclude);
    for (const i of must) for (const j of same[i]) must.add(j);
    for (const i of must) {
      if (forbidden.has(i)) return name(i) + " is both required and excluded.";
      for (const j of incompatible[i]) {
        if (must.has(j)) return name(i) + " and " + name(j) + " must be separate.";
        forbidden.add(j);
      }
    }
    if (must.size > n) return `These connections require ${must.size} cells. Only ${n} fit.`;
    const reached = new Set([request.anchor]);
    for (const i of reached) for (const j of neighbors[i]) if (!forbidden.has(j)) reached.add(j);
    for (const i of must)
      if (!reached.has(i))
        return name(i) + " cannot reach " + name(request.anchor) + " through the available cells.";
    if (reached.size < n)
      return `Only ${reached.size} cells are reachable from ${name(request.anchor)}. The region needs ${n}.`;
    if (request.pockets) {
      let shapes = 0;
      const sizes = new Set<number>();
      this.generate(
        (s) => {
          shapes++;
          if (shapes !== 1) return;
          const remaining = new Set(range(this.total).filter((i) => !s.cells.includes(i)));
          for (const root of remaining) {
            const area = new Set([root]);
            remaining.delete(root);
            for (const i of area) for (const j of neighbors[i]) if (remaining.delete(j)) area.add(j);
            if (area.size % n) sizes.add(area.size);
          }
        },
        { ...request, pockets: false },
      );
      if (shapes)
        return `All ${shapes} shapes leave an area that cannot divide into groups of ${n}. One leaves ${Array.from(sizes).join(" and ")} cells.`;
    }
    return "No connected shape of " + n + " cells fits these inclusions, exclusions and region clues.";
  }

  // Each sibling excludes all prior choices in the frontier. Any connected
  // set then has exactly one generating path, without sorting or a hash set.
  generate(add: (shape: Shape) => void, request?: LocalRequest) {
    const { n, total, neighbors, incompatible, same, centers, nearby } = this;
    const state = new Uint8Array(total),
      cells = new Uint16Array(n),
      frontier = new Uint16Array(total);
    const include = request?.include ?? [];
    // 0 unseen, 1 in this shape, 2 unavailable, 3 still in the frontier.
    for (const j of request?.exclude ?? []) state[j] = 2;
    const grow = (i: number, depth: number, begin: number, end: number) => {
      for (const j of incompatible[i]) if (state[j] === 1) return;
      for (const j of same[i]) if (state[j] === 2) return;
      state[i] = 1;
      cells[depth++] = i;
      if (depth === n) {
        let valid = true;
        for (const j of include) if (state[j] !== 1) valid = false;
        for (const member of cells) {
          for (const j of same[member]) if (state[j] !== 1) valid = false;
        }
        if (valid && (request?.pockets === false || this.divisible(state))) {
          const counts: number[] = [];
          for (const c of centers)
            if (state[c] === 1) {
              let value = 0;
              for (const j of nearby[c]) if (state[j] === 1) value++;
              counts.push(c, bit(value));
            }
          for (const m of this.marks)
            if (state[m.at] === 1) {
              const value = markValue(m.rays, m.include, state);
              counts.push(m.at, value ? bit(value) : 0);
            }
          add({ cells: Array.from(cells), counts });
        }
      } else {
        const prior = end;
        for (const j of neighbors[i])
          if (!state[j]) {
            state[j] = 3;
            frontier[end++] = j;
          }
        for (let k = begin; k < end; k++) {
          const j = frontier[k];
          grow(j, depth, k + 1, end);
          state[j] = 2;
        }
        for (let k = begin; k < end; k++) state[frontier[k]] = k < prior ? 3 : 0;
      }
      state[i] = 3;
    };
    if (request) {
      if (!state[request.anchor]) grow(request.anchor, 0, 0, 0);
    } else
      for (let i = 0; i < total; i++) {
        grow(i, 0, 0, 0);
        state[i] = 2;
      }
  }
}

export function localShapes(p: Puzzle, request: LocalRequest, b?: Board) {
  const g = new ShapeGenerator(p);
  const freq = range(g.total).fill(0);
  const examples: number[][] = [];
  let count = 0;
  g.generate((s) => {
    if (b && !fitsDigits(s, b)) return;
    count++;
    if (examples.length < 12) examples.push(s.cells);
    for (const i of s.cells) freq[i]++;
  }, request);
  return { freq, count, examples, reason: !count && !b ? g.explain(request) : undefined };
}
