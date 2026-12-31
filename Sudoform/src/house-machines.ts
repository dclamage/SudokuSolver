import { compileMachine } from "./machine.js";
import type { ElementSpec } from "./model.js";
import { digit, low, size, type Rule } from "./rules.js";

const pathLimit = 20000;

// On distinct cells each step consumes a new digit, so the mask alone
// determines our position. Count accepting paths before reserving any
// bitsets. An ambiguous machine can accept a word along multiple paths.
// Repeated rows are harmless for support and never count as solutions.
function permutations(n: number, e: ElementSpec) {
  const cells = e.cells;
  const { count, start, accept, from, to, on } = compileMachine(e.machine!, n);
  const arcs = Array.from({ length: count }, () => [] as number[]);
  for (let k = 0; k < on.length; k++) arcs[from[k]].push(k);
  const full = (1 << n) - 1;
  const paths = new Int32Array(count << n).fill(-1);
  function suffix(state: number, used: number): number {
    const index = used * count + state;
    if (paths[index] >= 0) return paths[index];
    if (size[used] === cells.length) return (paths[index] = accept[state]);
    let total = 0;
    for (const k of arcs[state]) {
      for (let m = on[k] & full & ~used; m; m &= m - 1) {
        total += suffix(to[k], used | low(m));
        if (total > pathLimit) return (paths[index] = pathLimit + 1);
      }
    }
    return (paths[index] = total);
  }
  let rows = 0;
  for (let s = 0; s < count; s++)
    if (start[s]) {
      rows += suffix(s, 0);
      if (rows > pathLimit) return;
    }
  if (!rows) return { cells, filter: () => false };

  // Each (position, digit) has one bit for every path using it. Paths
  // with the same prefix occupy consecutive rows in depth-first order.
  const stride = (rows + 31) >>> 5;
  const table = new Uint32Array(cells.length * n * stride);
  let first = 0;
  function record(state: number, used: number) {
    const j = size[used];
    if (j === cells.length) {
      first++;
      return;
    }
    for (const k of arcs[state]) {
      for (let m = on[k] & full & ~used; m; m &= m - 1) {
        const d = low(m),
          next = used | d;
        const length = paths[next * count + to[k]];
        if (!length) continue;
        const base = (j * n + digit(d) - 1) * stride;
        for (let r = first; r < first + length; r++) table[base + (r >>> 5)] |= 1 << (r & 31);
        record(to[k], next);
      }
    }
  }
  for (let s = 0; s < count; s++) if (start[s] && paths[s]) record(s, 0);
  return pathSupport(n, cells, table, rows, stride);
}

function pathSupport(n: number, cells: number[], table: Uint32Array, rows: number, stride: number): Rule {
  const full = (1 << n) - 1;
  const alive = new Uint32Array(stride);
  const scratch = new Uint32Array(stride);
  return {
    cells,
    filter(b) {
      alive.fill(-1);
      alive[stride - 1] >>>= stride * 32 - rows;
      for (let j = 0; j < cells.length; j++) {
        const set = b[cells[j]];
        if (set === full) continue;
        // Within a position the digit bitsets partition the paths. For a
        // wide domain it is cheaper to subtract the few disallowed digits.
        const invert = size[set] > n / 2 ? -1 : 0;
        scratch.fill(0);
        for (let m = set ^ (invert & full); m; m &= m - 1) {
          const base = (j * n + digit(low(m)) - 1) * stride;
          for (let k = 0; k < stride; k++) scratch[k] |= table[base + k];
        }
        let any = 0;
        for (let k = 0; k < stride; k++) any |= alive[k] &= invert ^ scratch[k];
        if (!any) return false;
      }
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          set = b[i];
        if (size[set] === 1) continue;
        let keep = 0;
        for (let m = set; m; m &= m - 1) {
          const base = (j * n + digit(low(m)) - 1) * stride;
          for (let k = 0; k < stride; k++) {
            if (alive[k] & table[base + k]) {
              keep |= low(m);
              break;
            }
          }
        }
        if (!keep) return false;
        b[i] = keep;
      }
      return true;
    },
  };
}

// Install after the cheaper class and count rewrites. Delay setup on
// easy edits. A table can replace the ordinary filter mid-search because
// it uses the same cells and all its restrictions hold in every branch.
export function prepareHouseMachines(n: number, rules: Rule[]) {
  if (n > 9) return;
  const units = rules.filter((r) => r.distinct);
  let remaining = 16;
  for (let j = 0; j < rules.length; j++) {
    const r = rules[j],
      e = r.source;
    if (e?.kind !== "machine" || e.cuts?.length) continue;
    const cells = e.cells;
    if (
      cells.length < 4 ||
      cells.length > n ||
      new Set(cells).size !== cells.length ||
      !units.some((u) => cells.every((i) => u.cells.includes(i)))
    )
      continue;
    let delay = 512,
      active = r;
    rules[j] = {
      cells,
      filter(b) {
        if (delay > 0 && --delay === 0 && remaining > 0) {
          remaining--;
          active = permutations(n, e) ?? r;
        }
        return active.filter(b);
      },
    };
  }
}
