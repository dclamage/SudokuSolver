import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { digit, low, size, type Board, type Rule } from "./rules.js";

type DFA = NonNullable<ReturnType<typeof deterministic>>;
interface Partition {
  compact: Uint16Array;
  expand: Uint16Array;
  k: number;
}

// Two digits are interchangeable inside this machine only if every
// possible state, including the rejecting sink, sends them to the same
// destination. Missing transitions therefore cannot create a witness.
function partition(a: DFA, n: number, length: number) {
  const reps: number[] = [];
  const classes = new Uint16Array(n);
  for (let d = 0; d < n; d++) {
    let index = reps.findIndex((v) => {
      for (let s = 0; s < a.next.length; s += n) if (a.next[s + d] !== a.next[s + v]) return false;
      return true;
    });
    if (index < 0) {
      index = reps.length;
      reps.push(d);
      if (length * reps.length > 16) return;
    }
    classes[d] = 1 << index;
  }
  if (reps.length > 1 && reps.length < n) return { reps, classes };
}

function classMasks(n: number, k: number, classes: Uint16Array) {
  const compact = new Uint16Array(1 << n);
  const expand = new Uint16Array(1 << k);
  for (let m = 1; m < compact.length; m++) compact[m] = compact[m & (m - 1)] | classes[digit(low(m)) - 1];
  for (let m = 1; m < expand.length; m++) for (let d = 0; d < n; d++) if (classes[d] & m) expand[m] |= 1 << d;
  return { compact, expand };
}

function build(a: DFA, n: number, length: number, reps: number[], classes: Uint16Array) {
  const k = reps.length;
  const { compact, expand } = classMasks(n, k, classes);

  // Use k bits per position. Each accepted word contributes one bit
  // per position. Union over all subsets to get the supported classes
  // for every possible combination of input domains in a single lookup.
  const table = new Uint16Array(1 << (k * length));
  function visit(pos: number, state: number, code: number) {
    if (pos === length) {
      if (a.accept[state]) table[code] = code;
      return;
    }
    for (let j = 0; j < k; j++) visit(pos + 1, a.next[state * n + reps[j]], code | (1 << (pos * k + j)));
  }
  visit(0, a.start, 0);
  for (let step = 1; step < table.length; step *= 2)
    for (let pos = step; pos < table.length; pos += 2 * step)
      for (let i = pos; i < pos + step; i++) table[i] |= table[i - step];
  return { compact, expand, table, k };
}

export function classTables(n: number) {
  const cache = new Map<string, ReturnType<typeof build>>();
  // Bound table storage per search even for a large authored rule library.
  let remaining = 1 << 19;
  return (e: ElementSpec): (Rule & Partition) | undefined => {
    const cells = e.cells,
      length = cells.length;
    if (n > 9 || e.kind !== "machine" || length < 4 || length > 8 || new Set(cells).size !== length) return;
    const a = deterministic(e, n);
    if (!a) return;
    const parts = partition(a, n, length);
    if (!parts) return;
    const key = [length, a.start, a.accept.join(""), a.next.join()].join("/");
    let cached = cache.get(key);
    if (!cached) {
      const size = 1 << (length * parts.reps.length);
      if (remaining < size) return;
      remaining -= size;
      cached = build(a, n, length, parts.reps, parts.classes);
      cache.set(key, cached);
    }
    const { compact, expand, table, k } = cached;
    const mask = (1 << k) - 1;
    return {
      cells,
      compact,
      expand,
      k,
      filter(b) {
        let index = 0;
        for (let j = 0; j < length; j++) index |= compact[b[cells[j]]] << (j * k);
        let keep = table[index];
        if (!keep) return false;
        if (keep !== index) {
          for (let j = 0; j < length; j++) {
            b[cells[j]] &= expand[keep & mask];
            keep >>>= k;
          }
        }
        return true;
      },
    };
  };
}

// In a full house each digit occurs once. A group of three digits must
// therefore occupy exactly three cells even before we know their order.
function quota(cells: number[], groups: number[], gate?: { active: boolean }): Rule {
  return {
    cells,
    filter(b) {
      if (gate?.active === false) return true;
      for (let j = 0; j < groups.length; j++) {
        const group = groups[j],
          need = size[group];
        let forced = 0,
          possible = 0;
        for (let t = 0; t < cells.length; t++) {
          const mask = b[cells[t]];
          if (mask & group) {
            possible++;
            if (!(mask & ~group)) forced++;
          }
        }
        if (forced > need || possible < need) return false;
        if (forced === possible) continue;
        if (forced === need) {
          for (let t = 0; t < cells.length; t++) if (b[cells[t]] & ~group) b[cells[t]] &= ~group;
        } else if (possible === need) {
          for (let t = 0; t < cells.length; t++) if (b[cells[t]] & group) b[cells[t]] &= group;
        }
      }
      return true;
    },
  };
}

export function prepareClasses(n: number, rules: Rule[]): (Partition & { cells: number[] }) | undefined {
  const compile = classTables(n);
  const paths: (Rule & Partition)[] = [];
  let other = 0;
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    const path = r.source?.kind === "machine" && compile(r.source);
    if (path) {
      rules[i] = path;
      paths.push(path);
    } else if (!r.distinct && r.cells.length > 1) other += r.cells.length;
  }
  // Class-first branching pays when most clues see the same partition.
  // Keep the compact filters independently of this ordering heuristic.
  if (paths.length <= n || other > n) return;
  const { compact, expand, k } = paths[0];
  if (paths.some((p) => p.k !== k || p.expand.some((m, j) => m !== expand[j]))) return;
  const houses = rules.filter((r) => r.house && r.distinct && r.cells.length === n);
  if (houses.length < n) return;
  const groups = Array.from({ length: k }, (_, j) => expand[1 << j]);
  for (const house of houses) rules.push(quota(house.cells, groups));
  const cells = [...new Set(paths.flatMap((p) => p.cells))].sort((a, b) => a - b);
  return { compact, expand, k, cells };
}

// A custom edge can be directional. Two digits must agree both as the
// first and the second endpoint in every table to share a class.
function sameEndpoints(table: Uint16Array, x: number, y: number) {
  if (table[x + 1] !== table[y + 1]) return false;
  for (let i = 1; i < table.length; i++)
    if (((table[i] >>> x) & 1) !== ((table[i] >>> y) & 1)) return false;
  return true;
}

export function prepareConnectedClasses(n: number, rules: Rule[]) {
  if (n > 9) return;
  const connection = rules.find((r) => r.connection && !r.connection.separateLayer && r.cells.length === n * n)?.connection;
  if (!connection || connection.mask === (1 << n) - 1) return;
  const houses = rules.filter((r) => r.house && r.distinct && r.cells.length === n);
  if (houses.length < n) return;
  const classes = Uint16Array.from({ length: n }, (_, i) => (connection.mask & (1 << i) ? 1 : 2));
  const plan = {
    ...classMasks(n, 2, classes),
    cells: Array.from({ length: n * n }, (_, i) => i),
    k: 2,
    active: false,
  };
  const masks = [connection.mask];
  return { plan, quotas: houses.map((h) => quota(h.cells, masks, plan)) };
}

export function preparePairClasses(n: number, rules: Rule[]) {
  if (n > 9 || !rules.some((r) => r.source?.kind === "custom")) return;
  const edges = rules.filter((r) => r.source?.kind === "custom" && r.allowed);
  if (edges.length < 2 * n) return;
  const representatives: number[] = [];
  const classes = new Uint16Array(n);
  for (let d = 0; d < n; d++) {
    let j = representatives.findIndex((v) => edges.every((r) => sameEndpoints(r.allowed!, d, v)));
    if (j < 0) {
      if (representatives.length === 3) return;
      j = representatives.length;
      representatives.push(d);
    }
    classes[d] = 1 << j;
  }
  const k = representatives.length;
  if (k < 2 || k === n) return;
  const { compact, expand } = classMasks(n, k, classes);
  // Branching on classes pays on dense networks that mix same-class
  // edges with other relations on those classes, e.g. parity or residues.
  const same = (r: Rule) => r.allowed!.every((mask, d) => !d || mask === expand[classes[d - 1]]);
  if (!edges.some(same) || edges.every(same)) return;
  const houses = rules.filter((r) => r.house && r.distinct && r.cells.length === n);
  if (houses.length < n) return;
  const groups = Array.from({ length: k }, (_, j) => expand[1 << j]);
  const cells = [...new Set(edges.flatMap((r) => r.cells))].sort((a, b) => a - b);
  const plan = { compact, expand, k, cells, active: false };
  return { plan, quotas: houses.map((h) => quota(h.cells, groups, plan)) };
}

// A global choice can assign opposite meanings to the same set of
// symbols. In one branch, for example, loop turns require odd digits,
// and in the other, even digits. Find a cell that separates the two
// branches. Splitting its domain once settles the choice everywhere.
export function choiceQuotas(domains: Board, rules: Rule[]) {
  for (const { source } of rules) {
    const g = source?.group;
    if (g?.join !== "any" || g.children.length !== 2) continue;
    const [a, b] = g.children.map((c) => c.group);
    if (a?.join !== "all" || b?.join !== "all" || a.children.length !== b.children.length) continue;
    const pairs = a.children;
    if (
      pairs.length < 4 ||
      !pairs.every((p, k) => {
        const other = b.children[k];
        return (
          p.kind === "custom" &&
          other.kind === "custom" &&
          p.cells.length === 2 &&
          other.cells.length === 2 &&
          p.cells[0] === other.cells[0] &&
          p.cells[1] === other.cells[1]
        );
      })
    )
      continue;
    for (let k = 0; k < pairs.length; k++) {
      const [shape, cell] = pairs[k].cells;
      let left = 0,
        right = 0;
      for (let m = domains[shape]; m; m &= m - 1) {
        const row = digit(low(m)) - 1;
        left |= pairs[k].table![row];
        right |= b.children[k].table![row];
      }
      if (!left || !right || left & right) continue;
      // The alphabet of a house may be narrower than the overall
      // symbol range, particularly with auxiliary shape variables.
      const quotas: Rule[] = [];
      for (const r of rules) {
        if (!r.house || !r.distinct) continue;
        const alphabet = r.cells.reduce((m, i) => m | domains[i], 0);
        const group = alphabet & left;
        if (size[alphabet] === r.cells.length && group && group !== alphabet)
          quotas.push(quota(r.cells, [group]));
      }
      if (!quotas.length) continue;
      quotas[0].pivots = [{ cell, mask: left }];
      return rules.concat(quotas);
    }
  }
  return rules;
}
