import { compileMachine, separator } from "./machine.js";
import type { ElementSpec, Puzzle } from "./model.js";
import { digit, low, size, type Board, type Rule } from "./rules.js";
import { splitAt } from "./segments.js";
import { sharedHouse } from "./sum-support.js";

// Prove that once a short cage has been read, only its total matters.
// The last state is a rejecting sink. A missing arc participates in
// the proof just like an ordinary transition.
function totals(e: ElementSpec, n: number) {
  const a = compileMachine(e.machine!, n);
  const start = a.start.indexOf(1);
  const sink = a.count,
    stride = n + 1;
  if (start !== a.start.lastIndexOf(1) || a.count > 512) return;
  const table = new Uint16Array((a.count + 1) * stride).fill(sink);
  for (let k = 0; k < a.on.length; k++) {
    for (let m = a.on[k]; m; m &= m - 1) {
      const d = m === separator ? 0 : digit(low(m)),
        i = a.from[k] * stride + d;
      if (table[i] !== sink && table[i] !== a.to[k]) return;
      table[i] = a.to[k];
    }
  }
  const cache = new Map<number, Int16Array>();
  function next(s: number, len: number, last: boolean) {
    const key = s * 8 + len * 2 + Number(last);
    const known = cache.get(key);
    if (known) return known;
    const row = new Int16Array(28).fill(-1);
    for (let x = 1; x <= n; x++)
      for (let y = 1; y <= n; y++) {
        if (x === y) continue;
        const q = table[table[s * stride + x] * stride + y];
        for (let z = len === 3 ? 1 : 0; z <= (len === 3 ? n : 0); z++) {
          if (z === x || z === y) continue;
          const dest = z ? table[q * stride + z] : q;
          const t = last ? (a.accept[dest] ? 0 : sink) : table[dest * stride];
          const sum = x + y + z;
          if (row[sum] !== -1 && row[sum] !== t) return;
          row[sum] = t;
        }
      }
    cache.set(key, row);
    return row;
  }
  return { start, sink, next };
}

function allowedTotals(e: ElementSpec, n: number, runs: number[][]) {
  const a = totals(e, n);
  if (!a) return;
  let state = a.start;
  const permitted = new Uint32Array(runs.length);
  for (let i = 0; i < runs.length; i++) {
    const row = a.next(state, runs[i].length, i === runs.length - 1);
    if (!row) return;
    state = -1;
    for (let s = 1; s < row.length; s++)
      if (row[s] >= 0 && row[s] !== a.sink) {
        if (state >= 0 && state !== row[s]) return;
        state = row[s];
        permitted[i] |= 1 << s;
      }
    if (state < 0) return false;
  }
  return permitted;
}

// A count is sufficient only if every word with that count is accepted
// and every other word is rejected. Track both outcomes, including paths
// that have already stopped in the sink.
function quota(e: ElementSpec, n: number, runs: number[][], allowed: Uint32Array, choices: number) {
  const a = totals(e, n);
  if (!a) return;
  const left = new Uint32Array(a.sink + 1),
    right = left.slice();
  for (let targets = choices; targets; targets &= targets - 1) {
    const target = low(targets);
    let before = left,
      after = right;
    before.fill(0);
    before[a.start] = 1;
    for (let i = 0; i < runs.length; i++) {
      after.fill(0);
      for (let s = 0; s < before.length; s++)
        if (before[s]) {
          const row = a.next(s, runs[i].length, i === runs.length - 1);
          if (!row) return;
          for (let m = allowed[i]; m; m &= m - 1) {
            const dest = row[digit(low(m)) - 1];
            after[dest] |= before[s] << Number(low(m) === target);
          }
        }
      const t = before;
      before = after;
      after = t;
    }
    const yes = before[0];
    if (!yes) return false;
    if (!(yes & (yes - 1)) && !(yes & before[a.sink])) return { target, count: digit(yes) - 1 };
  }
}

function plan(n: number, runs: number[][], rules: ElementSpec[]) {
  const allowed = allowedTotals(rules[0], n, runs);
  if (!allowed) return allowed;
  const choices = allowed.reduce((m, v) => m | v, 0);
  const needed = new Map<number, number>();
  let remaining = choices;
  for (let i = 1; i < rules.length; i++) {
    const q = quota(rules[i], n, runs, allowed, remaining);
    if (!q) return q;
    remaining &= ~q.target;
    needed.set(q.target, q.count);
  }
  if (remaining) return;
  const length = 1 << needed.size;
  const required = new Uint8Array(length),
    sums = new Uint32Array(length);
  let end = 1;
  for (const [target, count] of needed) {
    for (let i = 0; i < end; i++) {
      sums[i + end] = sums[i] | target;
      required[i + end] = required[i] + count;
    }
    end *= 2;
  }
  if (required[length - 1] !== runs.length) return;
  return { allowed, required, sums };
}

// The same ordered cages occur in every alternative. Check only mandatory
// uniqueness, and never infer semantics from the machine's name or examples.
export function segmentCounts(p: Puzzle, branches: ElementSpec[]): Rule | undefined {
  if (p.n > 9 || branches.length < 2 || branches.length > 64 || p.chaos) return;
  const first = branches[0].group?.children[0];
  if (!first?.cuts?.length || first.kind !== "machine" || first.cuts.length > 29) return;
  const { cells, cuts } = first;
  if (new Set(cells).size !== cells.length || cells.some((i) => i >= p.n * p.n)) return;
  const runs = splitAt(cells, cuts);
  if (
    !runs.every(
      (r) =>
        (r.length === 2 || r.length === 3) &&
        (sharedHouse(p, r) ||
          p.elements.some((e) => e.kind === "unique" && r.every((i) => e.cells.includes(i)))),
    )
  )
    return;
  const plans = [];
  for (const branch of branches) {
    const group = branch.group;
    if (
      group?.join !== "all" ||
      group.children.length < 2 ||
      group.children.length > 7 ||
      !group.children.every(
        (e) =>
          e.kind === "machine" &&
          e.machine?.boundary === "symbol" &&
          e.cells.join() === cells.join() &&
          e.cuts?.join() === cuts.join(),
      )
    )
      return;
    const item = plan(p.n, runs, group.children);
    if (item === false) continue;
    if (!item) return;
    plans.push(item);
  }
  return counted(runs, cells, plans);
}

type Plan = Exclude<ReturnType<typeof plan>, false | undefined>;
function counted(runs: number[][], cells: number[], plans: Plan[]): Rule {
  const supports = runs.map(() => new Uint16Array(28 * 3));
  const previous = new Uint16Array(256);
  const possible = new Uint32Array(runs.length),
    union = possible.slice(),
    valid = possible.slice();
  const slots = new Uint32Array(64);
  function read(b: Board, i: number) {
    const r = runs[i],
      x = r[0],
      y = r[1],
      z = r[2];
    if (b[x] === previous[x] && b[y] === previous[y] && (z === undefined || b[z] === previous[z]))
      return possible[i];
    previous[x] = b[x];
    previous[y] = b[y];
    if (z !== undefined) previous[z] = b[z];
    const support = supports[i];
    support.fill(0);
    let sums = 0;
    for (let ma = b[x]; ma; ma &= ma - 1)
      for (let mb = b[y] & ~low(ma); mb; mb &= mb - 1) {
        const sum = digit(low(ma)) + digit(low(mb));
        if (z === undefined) {
          sums |= 1 << sum;
          support[sum] |= low(ma);
          support[sum + 28] |= low(mb);
        } else
          for (let mc = b[z] & ~(low(ma) | low(mb)); mc; mc &= mc - 1) {
            const s = sum + digit(low(mc));
            sums |= 1 << s;
            support[s] |= low(ma);
            support[s + 28] |= low(mb);
            support[s + 56] |= low(mc);
          }
      }
    return (possible[i] = sums);
  }
  // For each subset of totals, enough cages must be able to supply it.
  // If there are exactly enough, no other total can use those cages.
  function apply({ allowed, required, sums }: Plan) {
    for (let i = 0; i < runs.length; i++) if (!(valid[i] = allowed[i] & possible[i])) return;
    for (let j = 1; j < sums.length - 1; j++) {
      const one = low(j);
      if (j === one) {
        let candidates = 0;
        for (let i = 0; i < runs.length; i++) if (valid[i] & sums[j]) candidates |= 1 << i;
        slots[j] = candidates;
      } else slots[j] = slots[one] | slots[j ^ one];
      const count = size[slots[j] & 65535] + size[slots[j] >>> 16];
      if (count < required[j]) return;
      if (count === required[j]) for (let m = slots[j]; m; m &= m - 1) valid[digit(low(m)) - 1] &= sums[j];
    }
    for (let i = 0; i < runs.length; i++) if (!valid[i]) return;
    for (let i = 0; i < runs.length; i++) union[i] |= valid[i];
  }
  return {
    cells,
    filter(b) {
      for (let i = 0; i < runs.length; i++) if (!read(b, i)) return false;
      union.fill(0);
      for (let j = 0; j < plans.length; j++) apply(plans[j]);
      for (let i = 0; i < runs.length; i++) {
        if (!union[i]) return false;
        let x = 0,
          y = 0,
          z = 0;
        const support = supports[i];
        for (let m = union[i]; m; m &= m - 1) {
          const s = digit(low(m)) - 1;
          x |= support[s];
          y |= support[s + 28];
          z |= support[s + 56];
        }
        const run = runs[i];
        b[run[0]] = x;
        b[run[1]] = y;
        if (run.length === 3) b[run[2]] = z;
      }
      return true;
    },
  };
}
