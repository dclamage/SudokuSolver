import { edgesOf, validateBoundaries } from "./chaos.js";
import type { Search } from "./engine.js";
import type { Fillomino } from "./fillomino.js";
import type { Puzzle } from "./model.js";

// A joined set is one indivisible piece with its own area. It may meet
// another piece on multiple sides. Keep exactly one adjacency in that case.
function pieces(n: number, f: Fillomino) {
  const parent = Int16Array.from({ length: n * n }, (_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }
  for (const [i, j] of f.joins) parent[root(i)] = root(j);
  const ids = new Map<number, number>();
  const group = Uint16Array.from(parent, (_, i) => {
    const r = root(i);
    if (!ids.has(r)) ids.set(r, ids.size);
    return ids.get(r)!;
  });
  const weight = new Uint16Array(ids.size);
  for (const j of group) weight[j]++;
  const list = () => Array.from({ length: ids.size }, () => [] as number[]);
  const adjacent = list(),
    apart = list();
  let valid = true;
  for (const [a, b] of f.borders) {
    const i = group[a],
      j = group[b];
    if (i === j) valid = false;
    apart[i].push(j);
    apart[j].push(i);
  }
  for (const [a, b] of edgesOf(n)) {
    const i = group[a],
      j = group[b];
    if (i === j || adjacent[i].includes(j) || apart[i].includes(j)) continue;
    adjacent[i].push(j);
    adjacent[j].push(i);
  }
  return { group, weight, adjacent, apart, valid };
}

// A quantity is either the number of selected cells in the anchor's
// component, or the number whose values are in an allowed set of sizes.
export type FillTest = {
  cells: number[];
  lo: number;
  hi: number;
  negate?: boolean;
} & ({ anchor: number; sizes?: never } | { sizes: number[]; anchor?: never });

function compileTest(test: FillTest, group: Uint16Array, maximum: number) {
  const allowed = new Uint8Array(maximum + 1);
  if (test.sizes) for (const d of test.sizes) allowed[d] = 1;
  return {
    ...test,
    allowed,
    anchor: test.anchor === undefined ? -1 : group[test.anchor],
    // Preserve multiplicities. Two selected cells joined by a bar still
    // count twice towards a requested quantity.
    cells: test.cells.map((i) => group[i]),
  };
}

type Condition = ReturnType<typeof compileTest>;

const restart = Symbol("Retry with Fillomino extension checks");
const exhausted = Symbol("Fillomino search budget");

// Standalone Fillomino has no digit houses. Grow numbered components first,
// then choose sizes in remaining pockets. A size can be as large as the
// whole board. An empty cell can start a region with no given whatsoever.
export class FillSearch {
  private readonly contact = new Uint8Array(257);
  private readonly external = new Uint16Array(256);
  private readonly graph: ReturnType<typeof pieces>;
  private readonly length: number;
  private readonly maximum: number;
  private readonly value: Uint16Array;
  private readonly banned: Uint8Array;
  private readonly trail: Uint32Array;
  private cursor = 0;
  private readonly component: Int16Array;
  private readonly area: Uint16Array;
  private readonly exits: Uint16Array;
  private readonly extension: Int16Array;
  private readonly queue: Uint16Array;
  private readonly seen: Uint32Array;
  private readonly tests: Condition[];
  private readonly distance: Uint16Array;
  private readonly hit: Int8Array;
  private stamp = 0;
  private readonly activity: Uint32Array;
  private pivot = -1;
  private choice = 0;
  private bound = 0;
  private limit = Infinity;
  private remaining = 0;
  private found = 0;
  private keep = 0;
  private samples: number[][] = [];
  visits = 0;

  constructor(
    p: Pick<Puzzle, "n" | "givens" | "fill" | "givenMarks" | "centerHints">,
    tests: FillTest[] = [],
    private readonly selected?: Uint32Array,
  ) {
    const { n, fill: f, givens } = p;
    if (
      !f ||
      !Number.isInteger(n) ||
      n < 1 ||
      n > 16 ||
      !Number.isInteger(f.max) ||
      f.max < 1 ||
      f.max > 256 ||
      givens.length !== n * n ||
      !givens.every((d) => Number.isInteger(d) && d >= 0 && d <= f.max)
    )
      throw Error("Choose a valid Fillomino grid.");
    validateBoundaries(n, f);
    this.graph = pieces(n, f);
    const { group, weight } = this.graph;
    const m = (this.length = weight.length);
    this.maximum = Math.min(n * n, f.max);
    this.tests = tests.map((t) => compileTest(t, group, this.maximum));
    this.hit = new Int8Array(this.tests.length ? n * n : 0);
    this.distance = new Uint16Array(this.tests.length ? m : 0);
    this.activity = new Uint32Array(m);
    this.value = new Uint16Array(m);
    // Keys below m denote newly assigned pieces. All other keys undo
    // an excluded size, so no per-branch board copies are needed.
    this.banned = new Uint8Array(m * (this.maximum + 1));
    this.trail = new Uint32Array(this.banned.length);
    this.component = new Int16Array(m);
    this.area = new Uint16Array(m);
    this.exits = new Uint16Array(m);
    this.extension = new Int16Array(m);
    this.queue = new Uint16Array(m);
    this.seen = new Uint32Array(m);
    for (let i = 0; i < givens.length; i++) {
      const mask = p.givenMarks?.center[i] ?? 0;
      const large = p.givenMarks?.largeSizes?.center[i];
      if (!p.centerHints && (mask || large?.length))
        for (let d = 1; d <= this.maximum; d++) {
          const allowed = d > 16 ? large?.includes(d) : mask & (1 << (d - 1));
          if (!allowed && !this.exclude(group[i], d)) this.graph.valid = false;
        }
      if (givens[i] && !this.assign(group[i], givens[i])) this.graph.valid = false;
    }
  }

  private exclude(i: number, d: number) {
    if (this.value[i]) return this.value[i] !== d;
    const key = d * this.length + i;
    if (!this.banned[key]) {
      this.banned[key] = 1;
      this.trail[this.cursor++] = key;
    }
    return true;
  }

  private assign(i: number, d: number) {
    if (this.value[i]) return this.value[i] === d;
    if (d > this.maximum || d < this.graph.weight[i] || this.banned[d * this.length + i]) return false;
    this.trail[this.cursor++] = i;
    this.value[i] = d;
    const neighbors = this.graph.apart[i];
    for (let k = 0; k < neighbors.length; k++) if (!this.exclude(neighbors[k], d)) return false;
    return true;
  }

  private restore(at: number) {
    while (this.cursor > at) {
      const key = this.trail[--this.cursor];
      if (key < this.length) this.value[key] = 0;
      else this.banned[key] = 0;
    }
  }

  private mark() {
    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    return this.stamp;
  }

  private components() {
    const { component, value, area, queue } = this;
    const { adjacent, weight } = this.graph;
    component.fill(-1);
    for (let i = 0; i < value.length; i++) {
      const d = value[i];
      if (!d || component[i] >= 0) continue;
      queue[0] = i;
      component[i] = i;
      let end = 1,
        total = 0;
      for (let k = 0; k < end; k++) {
        const j = queue[k],
          near = adjacent[j];
        total += weight[j];
        if (total > d) return false;
        for (let h = 0; h < near.length; h++) {
          const t = near[h];
          if (component[t] === -1 && value[t] === d) {
            component[t] = i;
            queue[end++] = t;
          }
        }
      }
      area[i] = total;
    }
    return true;
  }

  private exitsForBlanks() {
    const { component, area, value, seen, exits, extension, length, banned, activity } = this;
    const { adjacent, weight } = this.graph;
    exits.fill(0);
    extension.fill(-1);
    for (let i = 0; i < length; i++) {
      if (value[i]) continue;
      const near = adjacent[i];
      for (let k = 0; k < near.length; k++) {
        const id = component[near[k]];
        if (id < 0) continue;
        let repeat = false;
        for (let h = 0; h < k; h++) if (component[near[h]] === id) repeat = true;
        if (repeat) continue;
        const d = value[id];
        if (banned[d * length + i]) continue;
        let total = weight[i];
        const stamp = this.mark();
        // Adding this piece coalesces all touching regions of size d.
        for (let h = 0; h < near.length; h++) {
          const other = component[near[h]];
          if (other < 0 || seen[other] === stamp || value[other] !== d) continue;
          seen[other] = stamp;
          total += area[other];
        }
        if (total > d) {
          this.exclude(i, d);
        } else {
          exits[id]++;
          if (extension[id] < 0 || activity[i] >= activity[extension[id]]) extension[id] = i;
        }
      }
    }
  }

  // Reachable area is an upper bound. Stop immediately when there is slack.
  private capacity(i: number) {
    const { value, seen, queue, banned, length } = this;
    const { adjacent, weight } = this.graph;
    const d = value[i],
      stamp = this.mark();
    seen[i] = stamp;
    queue[0] = i;
    let end = 1,
      total = 0;
    for (let k = 0; k < end; k++) {
      const j = queue[k];
      total += weight[j];
      if (total > d) return true;
      const near = adjacent[j];
      for (let h = 0; h < near.length; h++) {
        const t = near[h];
        if (
          seen[t] !== stamp &&
          (value[t] === d || (!value[t] && !banned[d * length + t] && weight[t] <= d))
        ) {
          seen[t] = stamp;
          queue[end++] = t;
        }
      }
    }
    if (total < d) return false;
    for (let k = 0; k < end; k++) if (!this.assign(queue[k], d)) return false;
    return true;
  }

  // Once the given regions are complete, a new size can only occupy
  // unassigned pieces in its own connected pocket.
  private pocket() {
    const { value, queue, seen } = this;
    const { adjacent, weight } = this.graph;
    const stamp = this.mark();
    this.pivot = -1;
    this.bound = Infinity;
    this.choice = 0;
    // A membership question can otherwise sit behind every unrelated
    // partition of a large pocket. Choose its reference size up front.
    for (let k = 0; k < this.tests.length; k++) {
      const anchor = this.tests[k].anchor;
      if (anchor >= 0 && !value[anchor]) {
        this.pivot = anchor;
        this.bound = this.maximum;
        return;
      }
    }
    for (let i = 0; i < value.length; i++) {
      if (value[i] || seen[i] === stamp) continue;
      let end = 1,
        total = 0,
        big = i;
      queue[0] = i;
      seen[i] = stamp;
      for (let k = 0; k < end; k++) {
        const t = queue[k],
          near = adjacent[t];
        total += weight[t];
        if (weight[t] > weight[big]) big = t;
        for (let h = 0; h < near.length; h++) {
          const j = near[h];
          if (!value[j] && seen[j] !== stamp) {
            seen[j] = stamp;
            queue[end++] = j;
          }
        }
      }
      if (total < this.bound) {
        this.pivot = big;
        this.bound = total;
      }
    }
    this.bound = Math.min(this.bound, this.maximum);
  }

  // A size larger than an empty pocket has to extend an existing
  // numbered component. Only a size reaching its perimeter can do so.
  private blanks() {
    const { value, seen, queue, banned, length, maximum } = this;
    const { adjacent, weight } = this.graph;
    const stamp = this.mark();
    for (let i = 0; i < length; i++) {
      if (value[i] || seen[i] === stamp) continue;
      let end = 1,
        total = 0,
        extra = 0;
      queue[0] = i;
      seen[i] = stamp;
      this.contact.fill(0);
      for (let k = 0; k < end; k++) {
        const j = queue[k],
          near = adjacent[j];
        total += weight[j];
        for (let h = 0; h < near.length; h++) {
          const t = near[h],
            d = value[t];
          if (d) {
            if (!banned[d * length + j] && !this.contact[d]) {
              this.contact[d] = 1;
              this.external[extra++] = d;
            }
          } else if (seen[t] !== stamp) {
            queue[end++] = t;
            seen[t] = stamp;
          }
        }
      }
      const high = Math.min(total, maximum);
      cell: for (let k = 0; k < end; k++) {
        const j = queue[k];
        let choice = 0;
        for (let d = weight[j]; d <= high; d++) {
          if (banned[d * length + j]) continue;
          if (choice) continue cell;
          choice = d;
        }
        for (let l = 0; l < extra; l++) {
          const d = this.external[l];
          if (d <= high || banned[d * length + j]) continue;
          if (choice) continue cell;
          choice = d;
        }
        if (!choice || !this.assign(j, choice)) return false;
      }
    }
    return true;
  }

  // Lower bounds on path length in the piece graph. With all regions
  // grown, this flood visits precisely the anchor's connected component.
  private reach(anchor: number) {
    const { value, queue, seen, distance, banned, length, maximum } = this;
    const d = value[anchor],
      stamp = this.mark();
    queue[0] = anchor;
    seen[anchor] = stamp;
    distance[anchor] = 1;
    let end = 1;
    for (let k = 0; k < end; k++) {
      const j = queue[k],
        next = distance[j] + 1;
      if (next > (d || maximum)) continue;
      const near = this.graph.adjacent[j];
      for (let h = 0; h < near.length; h++) {
        const t = near[h];
        if (seen[t] === stamp) continue;
        if (d && (value[t] ? value[t] !== d : banned[d * length + t])) continue;
        seen[t] = stamp;
        distance[t] = next;
        queue[end++] = t;
      }
    }
    return stamp;
  }

  private condition(c: Condition) {
    const { cells, allowed, anchor } = c;
    const { value, component, seen, distance, area } = this;
    const region = anchor >= 0;
    const d = region ? value[anchor] : 0;
    const stamp = region ? this.reach(anchor) : 0;
    let sure = 0,
      possible = 0;
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k],
        v = value[i];
      let state: number;
      if (!region) state = !v ? 0 : allowed[v] ? 1 : -1;
      else if (i === anchor || (d && component[i] === component[anchor])) state = 1;
      else if (seen[i] !== stamp || (d && area[component[anchor]] === d) || (v && distance[i] > v))
        state = -1;
      else state = 0;
      this.hit[k] = state;
      if (state > 0) sure++;
      if (state >= 0) possible++;
    }
    let { lo, hi } = c;
    if (c.negate) {
      if (sure < lo && possible > hi) return true;
      if (sure < lo) {
        hi = lo - 1;
        lo = 0;
      } else if (possible > hi) {
        lo = hi + 1;
        hi = cells.length;
      } else return false;
    }
    if (sure > hi || possible < lo) return false;
    if (sure === possible || (sure !== hi && possible !== lo)) return true;

    const required = possible === lo;
    for (let k = 0; k < cells.length; k++) {
      if (this.hit[k]) continue;
      const i = cells[k];
      if (!region) {
        for (let v = this.graph.weight[i]; v <= this.maximum; v++)
          if (!!allowed[v] !== required && !this.exclude(i, v)) return false;
      } else if (required) {
        // Equal size is necessary. The flood above still has to prove
        // connectivity after all paths have been assigned.
        if (value[anchor] && !this.assign(i, value[anchor])) return false;
        if (value[i] && !this.assign(anchor, value[i])) return false;
        if (!value[anchor]) for (let v = 1; v < distance[i]; v++) this.exclude(anchor, v);
      } else if (d && distance[i] === 2 && !this.exclude(i, d)) return false;
    }
    return true;
  }

  private propagate() {
    const { component, value, area, exits, extension } = this;
    for (;;) {
      if (!this.components()) return false;
      if (this.tests.length) {
        const before = this.cursor;
        // Rebuild labels after a forced assignment before checking the
        // next goal. Two newly filled pieces may still have label -1.
        for (let k = 0; k < this.tests.length && before === this.cursor; k++)
          if (!this.condition(this.tests[k])) return false;
        if (before !== this.cursor) continue;
      }
      this.exitsForBlanks();
      const start = this.cursor;
      let best = Infinity,
        pick = -1;
      for (let i = 0; i < value.length; i++) {
        if (component[i] !== i || area[i] === value[i]) continue;
        if (!exits[i]) return false;
        if (exits[i] === 1) {
          if (!this.assign(extension[i], value[i])) return false;
        } else {
          // Start with few exits, breaking ties by remaining area. Five
          // immediate conflicts halve the score of this choice.
          const score = (exits[i] * 512 + value[i] - area[i]) / (1 + this.activity[extension[i]] * 0.2);
          if (score < best) {
            best = score;
            pick = i;
          }
        }
      }
      if (this.cursor !== start) continue;
      if (!this.blanks()) return false;
      if (this.cursor !== start) continue;
      if (pick < 0) {
        this.pocket();
        return true;
      }
      for (let i = 0; i < value.length; i++) {
        if (component[i] !== i || area[i] === value[i]) continue;
        if (!this.capacity(i)) return false;
      }
      if (this.cursor !== start) continue;
      this.pivot = extension[pick];
      this.choice = value[pick];
      return true;
    }
  }

  // Favor decisions that immediately expose contradictions in a sibling
  // branch. A failure deeper in the tree can belong to an unrelated region.
  private tryExtension(i: number) {
    const visits = this.visits,
      found = this.found;
    this.walk();
    if (this.visits === visits + 1 && this.found === found) this.activity[i]++;
  }

  // A single failed extension, or a failed exclusion, fixes that choice
  // for the whole search. Run this extra pass only after a stalled start.
  private reduceExtensions() {
    const { value, banned, length } = this;
    for (let i = 0; i < length; i++) {
      if (value[i]) continue;
      const near = this.graph.adjacent[i];
      for (let j = 0; j < near.length; j++) {
        const d = value[near[j]];
        if (!d || banned[d * length + i]) continue;
        let repeat = false;
        for (let k = 0; k < j; k++) if (value[near[k]] === d) repeat = true;
        if (repeat) continue;
        if (++this.visits > this.limit) throw exhausted;
        const start = this.cursor;
        const fits = this.assign(i, d) && this.propagate();
        this.restore(start);
        if (!fits) {
          this.exclude(i, d);
          if (!this.propagate()) return false;
          if (value[i]) break;
        } else {
          if (++this.visits > this.limit) throw exhausted;
          const skip = this.exclude(i, d) && this.propagate();
          this.restore(start);
          if (!skip) {
            if (!this.assign(i, d) || !this.propagate()) return false;
            break;
          }
        }
      }
    }
    return this.propagate();
  }

  private walk(deduce = false) {
    if (++this.visits > this.limit) throw exhausted;
    if (this.visits === 221 && this.limit >= 500 && !this.selected && this.found < 2) throw restart;
    if (!this.propagate()) return;
    if (deduce && !this.reduceExtensions()) return;
    const i = this.pivot,
      d = this.choice;
    if (i < 0) {
      this.found++;
      if (this.samples.length < this.keep)
        this.samples.push(Array.from(this.graph.group, (k) => this.value[k]));
      this.remaining--;
      return;
    }
    const start = this.cursor;
    if (d) {
      // An extension and its complement partition the answers. Growing the
      // same region in different orders must never inflate the count.
      if (this.assign(i, d)) this.tryExtension(i);
      this.restore(start);
      if (this.remaining && this.exclude(i, d)) this.tryExtension(i);
    } else {
      const bound = this.bound;
      for (let k = 0; k < bound && this.remaining; k++) {
        const next = k || bound;
        if (this.assign(i, next)) this.walk();
        this.restore(start);
      }
    }
  }

  // Branch only on the selected answers. Once they are fixed, a single
  // completion certifies that tuple regardless of the hidden remainder.
  private selectedPiece() {
    for (let j = 0; j < this.selected!.length; j++) {
      const i = this.graph.group[this.selected![j]];
      if (!this.value[i]) return i;
    }
    return -1;
  }

  private completeOnce() {
    const left = this.remaining;
    this.remaining = 1;
    this.walk();
    const hit = this.remaining === 0;
    this.remaining = left - Number(hit);
    return hit;
  }

  private projected() {
    if (++this.visits > this.limit) throw exhausted;
    if (!this.propagate()) return;
    const i = this.selectedPiece();
    if (i < 0) {
      this.completeOnce();
      return;
    }
    const start = this.cursor;
    for (let d = this.graph.weight[i]; d <= this.maximum && this.remaining; d++) {
      if (this.assign(i, d)) this.projected();
      this.restore(start);
    }
  }

  // Each random path contributes the reciprocal of its probability if
  // it completes. Projected answers need only one hidden completion.
  estimate(trials = 512, random = Math.random) {
    let hits = 0,
      total = 0;
    this.keep = this.visits = this.found = 0;
    this.remaining = trials;
    const base = this.cursor;
    try {
      if (this.graph.valid)
        for (let t = 0; t < trials; t++) {
          this.restore(base);
          let weight = 1;
          while (this.propagate()) {
            const i = this.selected ? this.selectedPiece() : this.pivot;
            if (i < 0) {
              if (!this.selected || this.completeOnce()) {
                total += weight;
                hits++;
              }
              break;
            }
            const d = this.choice;
            if (!this.selected && d) {
              weight *= 2;
              const valid = random() < 0.5 ? this.assign(i, d) : this.exclude(i, d);
              if (!valid) break;
            } else {
              const end = this.selected ? this.maximum : this.bound;
              const first = this.graph.weight[i];
              let count = 0;
              for (let k = first; k <= end; k++) if (!this.banned[k * this.length + i]) count++;
              if (!count) break;
              let skip = Math.floor(random() * count);
              let v = first;
              for (; v <= end; v++) {
                if (this.banned[v * this.length + i]) continue;
                if (skip === 0) break;
                skip--;
              }
              weight *= count;
              if (v > end || !this.assign(i, v)) break;
            }
          }
        }
    } finally {
      this.restore(base);
    }
    return { estimate: total / trials, hits, trials };
  }

  search(cap = 2, keep = 1): Search {
    this.visits = 0;
    try {
      return this.count(cap, keep, false);
    } catch (error) {
      if (error !== restart) throw error;
    }
    // The previous pass is fully unwound. Discard its samples but keep
    // all its visits against the same budget.
    return this.count(cap, keep, true);
  }
  private count(cap: number, keep: number, deduce: boolean): Search {
    this.found = 0;
    this.keep = keep;
    this.activity.fill(0);
    this.samples = [];
    this.remaining = cap + 1;
    const base = this.cursor;
    try {
      if (this.graph.valid) {
        if (this.selected) this.projected();
        else this.walk(deduce);
      }
      return {
        count: Math.min(cap, this.found),
        capped: this.found > cap,
        visits: this.visits,
        solution: this.samples[0] ?? [],
        samples: this.samples,
      };
    } finally {
      this.restore(base);
    }
  }

  // Commit only deterministic root deductions. Candidate probes share
  // this state and its exclusions even when a probe exhausts its budget.
  prepareSizes() {
    if (this.graph.valid && !this.propagate()) this.graph.valid = false;
    const allowed = new Uint8Array(this.graph.group.length * this.maximum);
    if (!this.graph.valid) return allowed;
    for (let i = 0; i < this.graph.group.length; i++) {
      const g = this.graph.group[i],
        v = this.value[g];
      if (v) allowed[i * this.maximum + v - 1] = 1;
      else
        for (let d = this.graph.weight[g]; d <= this.maximum; d++) {
          if (!this.banned[d * this.length + g]) allowed[i * this.maximum + d - 1] = 1;
        }
    }
    return allowed;
  }

  withSize(cell: number, d: number, cap: number, keep: number, limit: number) {
    if (
      !Number.isInteger(cell) ||
      cell < 0 ||
      cell >= this.graph.group.length ||
      !Number.isInteger(d) ||
      d < 1
    )
      throw Error("Choose a valid cell and size.");
    const base = this.cursor;
    try {
      if (!this.assign(this.graph.group[cell], d))
        return { count: 0, capped: false, samples: [], solution: [], visits: 0 };
      return this.boundedSearch(cap, keep, limit);
    } finally {
      this.restore(base);
    }
  }

  boundedSearch(cap: number, keep: number, limit: number) {
    this.limit = limit;
    try {
      return this.search(cap, keep);
    } catch (e) {
      if (e !== exhausted) throw e;
    } finally {
      this.limit = Infinity;
    }
  }
}
