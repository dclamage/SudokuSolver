import { renban } from "./renban.js";
import { searchSum } from "./sum-support.js";
import { bit, digit, low, size, type Board, type Rule } from "./rules.js";

interface Lock {
  cell: number;
  // Absent for ordinary pointing, which only removes the required digit.
  support?: Uint16Array;
}

type Locks = (Lock[] | undefined)[];

interface Unit {
  cells: number[];
  // Cells seeing every position in a subset of the unit.
  locks?: Locks;
}

interface Edge {
  cell: number;
  support: Uint16Array;
}

// Compile shared exclusions once. A singleton then updates its peers
// directly, before any expensive sum, disjunction or automaton runs.
export class DigitQueue {
  private readonly peers: number[][];
  private readonly watch: number[][];
  private negativeCount = 0;
  private readonly forbidden: (Rule[] | undefined)[] = [];
  private readonly filters: Rule[] = [];
  private readonly units: Unit[] = [];
  private readonly previous: Board;
  private readonly singles: Uint16Array;
  private readonly edges: (Edge[] | undefined)[];
  private readonly activeEdges: (Uint8Array | undefined)[];
  private readonly sources: Uint16Array;
  private readonly pending: Uint8Array;
  private readonly fast: Uint32Array;
  private readonly slow: Uint32Array;
  private readonly queued: Uint16Array;
  private readonly membership?: Uint16Array;
  private readonly pairs: Uint32Array;
  private epoch = 0;
  private ns = 0;
  private ne = 0;
  private nf = 0;
  private nr = 0;

  constructor(n: number, length: number, rules: Rule[]) {
    const seen = Array.from({ length }, () => new Set<number>());
    this.pairs = new Uint32Array(1 << n);
    // At 16 symbols a full pair table needs 65,536 entries in each
    // direction. Keep sparse pair filters for wide alphabets.
    const dense = n <= 11;
    this.watch = Array.from({ length }, () => []);
    this.previous = new Uint16Array(length);
    this.singles = new Uint16Array(length);
    this.edges = new Array(length);
    this.sources = new Uint16Array(length);
    this.pending = new Uint8Array(length);
    this.fast = new Uint32Array(rules.length);
    this.slow = new Uint32Array(rules.length);
    this.queued = new Uint16Array(rules.length);
    const relations: Rule[] = [];
    const full = (1 << n) - 1;
    for (const r of rules) {
      if (r.rejectLast) {
        this.negativeCount++;
        for (const i of r.cells) (this.forbidden[i] ??= []).push(r);
        continue;
      }
      if (r.distinct) {
        for (const i of r.cells) for (const j of r.cells) if (i !== j) seen[i].add(j);
        if (r.cells.length > 2)
          this.units.push({
            cells: r.cells,
            locks: r.house ? (dense ? new Array(full + 1).fill(undefined) : []) : undefined,
          });
        continue;
      }
      if (r.allowed && r.cells.length === 2) {
        let unequal = true,
          exact = true;
        for (let d = 1; d <= n; d++) {
          if (r.allowed[d] & bit(d)) unequal = false;
          if (r.allowed[d] !== (full ^ bit(d))) exact = false;
        }
        const [a, b] = r.cells;
        if (a !== b && unequal) {
          seen[a].add(b);
          seen[b].add(a);
          if (exact) continue;
        }
        if (dense && a !== b && r.allowed.length === n + 1) {
          relations.push(r);
          continue;
        }
      }
      const filter = searchSum(r);
      // Multiple mentions in a rule must enqueue a newly fixed cell once.
      const unique = new Set(filter.cells);
      this.filters.push(unique.size === filter.cells.length ? filter : { ...filter, cells: [...unique] });
    }
    this.peers = seen.map((s) => [...s]);
    // Collect exclusions first. Even if a pair rule allows equality, a
    // common house or another constraint may rule it out on this edge.
    const tables = new Map<string, PairTable>();
    for (const r of relations) {
      const [a, b] = r.cells;
      const { left, right } = pairLookup(r.allowed!, n, seen[a].has(b), tables);
      (this.edges[a] ??= []).push({ cell: b, support: right });
      (this.edges[b] ??= []).push({ cell: a, support: left });
    }
    // A broad domain can still support every value on every outgoing
    // edge. In that case changing the source cannot narrow a neighbor.
    this.activeEdges = this.edges.map((edges) => {
      if (!edges) return;
      const active = new Uint8Array(full + 1);
      for (const { support } of edges)
        for (let m = 1; m <= full; m++) if (support[m] !== full) active[m] = 1;
      return active;
    });
    const masks = new Uint16Array(length);
    for (let id = 0; id < this.units.length; id++) {
      const { cells, locks } = this.units[id];
      for (const i of cells) this.watch[i].push(id);
      if (locks && dense) {
        this.buildLocks(cells, locks, masks);
        if (relations.length) this.buildPairLocks(cells, locks, masks, n);
      }
    }
    for (let j = 0; j < this.filters.length; j++) {
      const { cells, source, connection } = this.filters[j];
      if (connection) {
        this.membership ??= new Uint16Array(rules.length);
        this.membership[j + this.units.length] = connection.mask;
      }
      if (source?.kind === "renban" && cells.length <= Math.min(n, 11)) {
        // Only line cells trigger the rule. The queue records eliminations
        // outside the line directly, without adding extra watchers.
        const locks: Locks = new Array(1 << cells.length);
        this.buildLocks(cells, locks, masks);
        this.filters[j] = renban(n, cells, true, (b, required) => this.lock(b, cells, locks, required));
      }
      for (const i of cells) this.watch[i].push(j + this.units.length);
    }
  }

  private buildLocks(cells: number[], locks: Locks, masks: Uint16Array) {
    masks.fill(0);
    for (let j = 0; j < cells.length; j++) for (const peer of this.peers[cells[j]]) masks[peer] |= 1 << j;
    for (let i = 0; i < masks.length; i++) {
      const mask = masks[i];
      if (size[mask] < 2 || cells.includes(i)) continue;
      addLock(locks, mask, { cell: i });
    }
  }

  private buildPairLocks(cells: number[], locks: Locks, masks: Uint16Array, n: number) {
    // A target joined to every possible home of d can only hold a value
    // supported by at least one of those placements. Include d itself if
    // the target can be a home. Taking the union over extra edges is safe
    // for smaller subsets too, and lets them all share one lookup.
    masks.fill(0);
    const supports = new Map<number, Uint16Array>();
    for (let j = 0; j < cells.length; j++) {
      const i = cells[j];
      masks[i] |= 1 << j;
      const edges = this.edges[i];
      if (!edges) continue;
      for (const { cell, support } of edges) {
        masks[cell] |= 1 << j;
        let union = supports.get(cell);
        if (!union) supports.set(cell, (union = new Uint16Array(n + 1)));
        for (let d = 1; d <= n; d++) union[d] |= support[bit(d)];
      }
    }
    for (const [cell, support] of supports) {
      if (size[masks[cell]] < 2) continue;
      if (cells.includes(cell)) for (let d = 1; d <= n; d++) support[d] |= bit(d);
      addLock(locks, masks[cell], { cell, support });
    }
  }

  // A dense family of negative paths is almost inert near the root.
  // Rank the remaining rules instead. House digits influence their
  // peers, while a layer with two connected colors constrains either
  // decision immediately. Weight that layer by the scope it controls.
  initialPriorities(weights: Uint32Array, houses: number[][]) {
    if (this.negativeCount < weights.length || this.negativeCount < this.filters.length) return false;
    const main = new Uint8Array(weights.length),
      colors = new Uint16Array(weights.length);
    for (const cells of houses) for (const i of cells) main[i] = 1;
    for (const r of this.filters)
      if (r.connection)
        for (const i of r.cells) {
          if (colors[i] && !(colors[i] & r.connection.mask)) main[i] = 2;
          colors[i] |= r.connection.mask;
        }
    weights.fill(1);
    for (const rule of this.filters)
      for (const i of rule.decisionCells ?? rule.cells)
        weights[i] += main[i] === 2 ? rule.cells.length : main[i];
    return true;
  }

  private changed(i: number, mask: number, lost: number) {
    if (size[mask] === 1) this.singles[this.ns++] = i;
    // All outgoing relations share one queue entry. A changed neighbor
    // schedules the reverse lookup only if it actually lost a candidate.
    if (this.activeEdges[i]?.[mask] && !this.pending[i]) {
      this.sources[this.ne++] = i;
      this.pending[i] = 1;
    }
    const ids = this.watch[i];
    for (let j = 0; j < ids.length; j++) {
      const id = ids[j];
      const prior = this.queued[id];
      if (id < this.units.length) {
        this.queued[id] = prior | lost;
        if (!prior) this.fast[this.nf++] = id;
      } else if (!prior) {
        // A connection reads only whether each cell is forced inside,
        // forced outside or undecided. Changes within one state are free.
        const set = this.membership?.[id];
        if (set) {
          const becameRequired = !(mask & ~set) && (lost & ~set);
          const becameExcluded = !(mask & set) && (lost & set);
          if (!becameRequired && !becameExcluded) continue;
        }
        this.queued[id] = 1;
        this.slow[this.nr++] = id;
      }
    }
  }

  private unit(b: Board, unit: Unit, lost: number) {
    const { cells, locks } = unit;
    const { pairs } = this;
    let union = 0,
      twice = 0,
      fixed = 0,
      paired = 0;
    if (this.epoch >= 0xfffffffe) {
      pairs.fill(0);
      this.epoch = 0;
    }
    const epoch = (this.epoch += 2);
    for (let j = 0; j < cells.length; j++) {
      const mask = b[cells[j]];
      twice |= union & mask;
      union |= mask;
      fixed |= mask * Number(size[mask] === 1);
      if (size[mask] === 2) {
        if (pairs[mask] >= epoch) {
          if (paired & mask) return false;
          paired |= mask;
          pairs[mask] = epoch + 1;
        } else pairs[mask] = epoch;
      }
    }
    if (size[union] < cells.length) return false;
    const unique = locks ? union & ~twice & ~fixed : 0;
    if (paired || unique) {
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          m = b[i],
          only = m & unique;
        if (size[m] === 2 && pairs[m] > epoch) {
          if (only) return false;
          continue;
        }
        const keep = only || m & ~paired;
        if (!keep || size[only] > 1) return false;
        if (m !== keep) this.changed(i, (b[i] = keep), m ^ keep);
      }
    }
    // In a full house a new lock requires a lost position.
    return !locks?.length || this.lock(b, cells, locks, twice & lost);
  }

  private lock(b: Board, cells: number[], locks: Locks, required: number) {
    for (let m = required; m; m &= m - 1) {
      const d = low(m);
      let positions = 0;
      // Pack the same digit bit from every cell without a branch per
      // position, then shift the whole set down to start at bit zero.
      for (let j = 0; j < cells.length; j++) positions |= (b[cells[j]] & d) << j;
      positions >>>= digit(d) - 1;
      const outside = locks[positions];
      if (!outside) continue;
      for (let j = 0; j < outside.length; j++) {
        const { cell, support } = outside[j];
        const lost = b[cell] & (support ? ~support[digit(d)] : d);
        if (lost) {
          if (!(b[cell] ^= lost)) return false;
          this.changed(cell, b[cell], lost);
        }
      }
    }
    return true;
  }

  // The parent is already at a fixed point. Only one cell changed.
  propagate(b: Board, cell: number, lost: number) {
    this.ns = this.ne = this.nf = this.nr = 0;
    this.queued.fill(0);
    this.pending.fill(0);
    this.changed(cell, b[cell], lost);
    while (this.ns || this.ne || this.nf || this.nr) {
      if (this.ns) {
        const i = this.singles[--this.ns],
          d = b[i],
          peers = this.peers[i];
        for (let j = 0; j < peers.length; j++) {
          const p = peers[j];
          if (b[p] & d) {
            if (!(b[p] &= ~d)) return false;
            this.changed(p, b[p], d);
          }
        }
        // Negative paths cannot prune until at most one position is
        // open. Revisit them only when a new position becomes fixed.
        const paths = this.forbidden[i];
        if (paths) {
          next: for (let k = 0; k < paths.length; k++) {
            const r = paths[k],
              cells = r.cells;
            let open = -1;
            for (let j = 0; j < cells.length; j++) {
              if (size[b[cells[j]]] === 1) continue;
              if (open >= 0) continue next;
              open = j;
            }
            if (open < 0) open = 0;
            const lost = r.rejectLast!(b, open);
            if (lost) {
              const at = cells[open];
              if (!(b[at] &= ~lost)) return false;
              this.changed(at, b[at], lost);
            }
          }
        }
      } else if (this.ne) {
        const i = this.sources[--this.ne],
          edges = this.edges[i]!,
          mask = b[i];
        this.pending[i] = 0;
        for (let j = 0; j < edges.length; j++) {
          const edge = edges[j],
            p = edge.cell,
            prior = b[p],
            keep = prior & edge.support[mask];
          if (keep === prior) continue;
          if (!keep) return false;
          this.changed(p, (b[p] = keep), prior ^ keep);
        }
      } else if (this.nf) {
        const id = this.fast[--this.nf],
          removed = this.queued[id];
        this.queued[id] = 0;
        if (!this.unit(b, this.units[id], removed)) return false;
      } else {
        const id = this.slow[--this.nr],
          rule = this.filters[id - this.units.length];
        const cells = rule.cells,
          previous = this.previous;
        this.queued[id] = 0;
        for (let j = 0; j < cells.length; j++) previous[j] = b[cells[j]];
        if (!rule.filter(b)) return false;
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (previous[j] === b[i]) continue;
          if (!b[i]) return false;
          this.changed(i, b[i], previous[j] ^ b[i]);
        }
      }
    }
    return true;
  }
}

function addLock(locks: Locks, mask: number, effect: Lock) {
  for (let m = mask; m; m = (m - 1) & mask) if (m & (m - 1)) (locks[m] ??= []).push(effect);
}

interface PairTable {
  left: Uint16Array;
  right: Uint16Array;
}

// For a relation on a small alphabet, close the digit rows under union
// once. At propagation time both directions cost one indexed read.
function pairLookup(rows: Uint16Array, n: number, unequal: boolean, tables: Map<string, PairTable>) {
  const key = Number(unequal) + ":" + rows.join();
  if (!tables.has(key)) {
    const right = new Uint16Array(1 << n),
      left = right.slice();
    for (let a = 1; a <= n; a++) {
      const allowed = unequal ? rows[a] & ~bit(a) : rows[a];
      right[bit(a)] = allowed;
      for (let m = allowed; m; m &= m - 1) left[low(m)] |= bit(a);
    }
    for (let m = 1; m < right.length; m++) {
      const prior = m & (m - 1);
      right[m] = right[prior] | right[low(m)];
      left[m] = left[prior] | left[low(m)];
    }
    tables.set(key, { left, right });
  }
  return tables.get(key)!;
}
