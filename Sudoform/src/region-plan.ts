import { afterExterior } from "./route.js";
import { quota } from "./field-rules.js";
import { matching } from "./matching.js";
import { zipperSupport } from "./zipper-support.js";
import { regionArrow } from "./region-measure.js";
import { sharesParameters } from "./link-parameters.js";
import { sharedLinks } from "./shared-links.js";
import { linkProgram } from "./linked.js";
import { followsRegions, unplaced } from "./chaos.js";
import { initialMask, range, type Puzzle } from "./model.js";
import { type Rule, type Board, bit, distinct, compileElement, compile } from "./rules.js";
import { ShapeGenerator, fitsDigits, type Shape } from "./region-shapes.js";

// Region labels are internal witnesses. Branch once per complete connected
// shape and give it the next label. No choice ever permutes those labels.
export { unplaced };
export interface RegionProbe {
  a: number;
  b: number;
  same: boolean;
  // Short witness searches may choose a different first shape. Each
  // branch still contains every admissible option exactly once.
  pivot?: number;
}
function preferShape(options: Shape[], probe?: RegionProbe) {
  if (!probe?.pivot || options.length < 2) return;
  const j = Math.min(options.length - 1, Math.floor(options.length * probe.pivot));
  const first = options[0];
  options[0] = options[j];
  options[j] = first;
}
export function regionOffset(p: Puzzle) {
  return afterExterior(p);
}

export function normalizeRegions(labels: ArrayLike<number>) {
  const ids = new Map<number, number>();
  return Array.from(labels, (x) => {
    if (!ids.has(x)) ids.set(x, ids.size);
    return ids.get(x)!;
  });
}

export class RegionPlan {
  readonly geometry: ShapeGenerator;
  private readonly offset: number;
  private readonly p: Puzzle;
  private readonly initial: Board;
  private readonly cells: number[];
  private readonly dynamic: boolean;
  private readonly occupied: Uint8Array;
  private byCell?: Shape[][];
  private priority: number[] = [];

  constructor(
    p: Puzzle,
    private readonly geometryOnly = false,
  ) {
    this.p = p;
    this.offset = regionOffset(p);
    this.geometry = new ShapeGenerator(p, {}, geometryOnly);
    this.cells = range(p.n * p.n);
    this.occupied = new Uint8Array(this.cells.length);
    this.initial = Uint16Array.from(this.cells, (i) => (geometryOnly ? (1 << p.n) - 1 : initialMask(p, i)));
    this.dynamic = p.elements.some((e) => e.kind !== "linked" && followsRegions(e));
  }

  // A compiled rule is shared by every digit branch below this partition.
  // Recompile only when the assignment of cells to regions changes.
  rule(): Rule {
    const { p, offset, cells, geometry: g } = this;
    // Probes share the shape catalog. Each compiled rule owns the last
    // partition together with all deductions derived from that partition.
    const last = new Uint16Array(cells.length);
    let active: Rule[] = [];
    const checks: Rule[] = [];
    // Direct membership checks can already read a partially placed
    // partition. Nested alternatives still see the complete layout.
    if (!this.geometryOnly) {
      const shared = sharedLinks(p, true);
      checks.push(...shared.rules);
      for (const e of p.elements)
        if (e.kind === "linked" && followsRegions(e) && !shared.joined.has(e))
          checks.push(linkProgram(p, e, true).rule);
    }
    for (const i of cells) {
      for (const j of g.same[i]) if (i < j) checks.push(distinct([i, j], p.n));
    }
    for (const i of g.centers) {
      let max = 0;
      for (const j of cells)
        if (
          Math.abs((i % p.n) - (j % p.n)) <= 1 &&
          Math.abs(Math.floor(i / p.n) - Math.floor(j / p.n)) <= 1 &&
          !g.incompatible[i].includes(j)
        )
          max++;
      const allowed = (1 << max) - 1;
      for (const e of p.elements)
        if (e.kind === "zipper" && e.cells.length % 2 && e.cells[e.cells.length >> 1] === i) {
          const r = zipperSupport(p, e.cells, max);
          if (r) checks.push(r);
        }
      checks.push({ cells: [i], filter: (b) => !!(b[i] &= allowed) });
    }
    // A chosen shape is complete, so every unplaced cell is outside
    // every placed region. For a clue only two labels matter, inside
    // and outside its origin. Keep the plan's unplaced sentinel intact.
    const scratch = new Uint16Array(cells.length + 1);
    const totals = g.marks.map(({ at, rays, include }) => {
      const path = [at, ...rays.flatMap((r) => r.slice(1))];
      const enclosed = g.neighbors[at].every((j) => rays.some((r) => r[1] === j));
      const rule = regionArrow(cells.length, rays, p.n, +!include, enclosed);
      return { at, path, rule };
    });
    const allowed = new Uint16Array(totals.length);
    return {
      cells: range(offset + cells.length),
      filter: (b) => {
        for (const r of checks) if (!r.filter(b)) return false;
        let changed = false;
        for (let i = 0; i < cells.length; i++)
          if (b[offset + i] !== last[i]) {
            changed = true;
            break;
          }
        if (changed) {
          for (let k = 0; k < totals.length; k++) {
            const { at, path, rule } = totals[k];
            const origin = b[offset + at];
            for (const j of path) {
              const label = b[offset + j];
              scratch[j] =
                j === at || g.same[at].includes(j)
                  ? 1
                  : g.incompatible[at].includes(j)
                    ? 2
                    : origin === unplaced && label === unplaced
                      ? 3
                      : label === origin
                        ? 1
                        : 2;
            }
            scratch[cells.length] = (1 << p.n) - 1;
            if (!rule.filter(scratch)) {
              last.fill(0);
              return false;
            }
            allowed[k] = scratch[cells.length];
          }
          last.set(b.subarray(offset, offset + cells.length));
          active = [];
          const areas = new Map<number, number[]>();
          for (const i of cells) {
            const id = last[i];
            if (id === unplaced) continue;
            if (!areas.has(id)) areas.set(id, []);
            areas.get(id)!.push(i);
          }
          for (const region of areas.values()) {
            active.push(matching(region));
            if (p.field?.kind === "stars" && p.field.regions) {
              const count = p.field.count,
                vars = region.map((i) => cells.length + i);
              active.push({ cells: vars, filter: (board) => quota(board, vars, count) });
            }
          }
          if (areas.size === p.n && this.dynamic) {
            const q = { ...p, chaos: undefined, regions: normalizeRegions(last) };
            for (const e of p.elements)
              if (e.kind !== "linked" && !sharesParameters(e) && followsRegions(e))
                active.push(...compileElement(q, e));
          }
        }
        for (let k = 0; k < totals.length; k++) if (!(b[totals[k].at] &= allowed[k])) return false;
        for (const r of active) if (!r.filter(b)) return false;
        return true;
      },
    };
  }

  private build() {
    // Only cache eliminations from public rules. Trial masks, private
    // intentions and earlier searches must never shrink this catalog.
    if (!this.geometryOnly) {
      const b = new Uint16Array(this.offset + this.cells.length).fill(unplaced);
      b.set(this.initial);
      const rules = [...compile(this.p), this.rule()];
      let change = true;
      while (change) {
        for (const r of rules)
          if (!r.filter(b)) {
            b[0] = 0;
            break;
          }
        if (!b[0]) break;
        change = false;
        for (const i of this.cells)
          if (b[i] !== this.initial[i]) {
            change = true;
            this.initial[i] = b[i];
          }
      }
    }
    const byCell = this.cells.map(() => [] as Shape[]);
    this.geometry.generate((s) => {
      if (!fitsDigits(s, this.initial)) return;
      for (const i of s.cells) byCell[i].push(s);
    });
    // On a sparse puzzle try a straight region first. This avoids a
    // pathological digit search under the very first irregular partition.
    for (let i = 0; i < byCell.length; i++) {
      const list = byCell[i],
        row = Math.floor(i / this.p.n);
      const first = list.findIndex((s) => s.cells.every((j) => Math.floor(j / this.p.n) === row));
      if (first > 0) [list[0], list[first]] = [list[first], list[0]];
    }
    this.byCell = byCell;
    this.priority = this.cells.slice().sort((a, b) => byCell[a].length - byCell[b].length);
  }

  // Pick a remaining cell with few supports. Checking every possible region
  // on an empty 9×9 at each node is costly, so stop after the most restricted
  // cells. This ordering is a heuristic only.
  choices(b: Board, probe?: RegionProbe) {
    const { offset, occupied, cells: generatorCells } = this;
    let placed = 0;
    for (const i of generatorCells) placed += occupied[i] = +(b[i + offset] !== unplaced);
    if (placed === generatorCells.length) return null;
    if (!this.byCell) this.build();
    const label = bit(1 + placed / this.p.n);
    let best: Shape[] | undefined;
    if (placed && !this.geometry.divisible(occupied)) return { label, options: [] };
    if (probe && !occupied[probe.a] && !occupied[probe.b]) {
      const list = this.byCell![probe.a];
      const options = list.filter(
        (s) =>
          s.cells.includes(probe.b) === probe.same && fitsDigits(s, b) && !s.cells.some((i) => occupied[i]),
      );
      preferShape(options, probe);
      return { label, options };
    }
    let scanned = 0;
    for (const pivot of this.priority) {
      if (occupied[pivot]) continue;
      const options: Shape[] = [];
      shapes: for (const s of this.byCell![pivot]) {
        for (const i of s.cells) if (occupied[i]) continue shapes;
        if (fitsDigits(s, b)) options.push(s);
        if (best && options.length >= best.length) break;
      }
      if (!best || options.length < best.length) best = options;
      if (!best.length || ++scanned >= (best.length > 150 ? 3 : 12)) break;
    }
    preferShape(best!, probe);
    return { label, options: best! };
  }
  place(b: Board, label: number, s: Shape) {
    for (const i of s.cells) b[i + this.offset] = label;
    if (!this.geometryOnly) for (let k = 0; k < s.counts.length; k += 2) b[s.counts[k]] &= s.counts[k + 1];
  }
}
