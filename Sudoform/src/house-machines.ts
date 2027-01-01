import { compileMachine, separator } from "./machine.js";
import { deterministic } from "./deterministic.js";
import { houseEdges } from "./machine-houses.js";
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

// A second visit must read the very same digit. A used-digit mask no
// longer identifies a prefix. Follow arcs with one domain per cell and
// expand the remaining choices only at accepting leaves. Abandon broad
// languages before installing any part of the table.
function repeatedPermutations(n: number, e: ElementSpec, cells: number[]) {
  const { count, start, accept, from, to, on } = compileMachine(e.machine!, n);
  const arcs = Array.from({ length: count }, () => [] as number[]);
  for (let k = 0; k < on.length; k++) arcs[from[k]].push(k);
  const order = e.cells.map((i) => cells.indexOf(i));
  const width = cells.length;
  const allowed = new Uint16Array(width).fill((1 << n) - 1);
  const words = new Uint8Array(pathLimit * width);
  let rows = 0,
    budget = 400000;
  function complete(pos: number, used: number): boolean {
    if (--budget < 0) return false;
    if (pos === width) {
      if (rows === pathLimit) return false;
      for (let j = 0; j < width; j++) words[rows * width + j] = digit(allowed[j]) - 1;
      rows++;
      return true;
    }
    const old = allowed[pos];
    if (!(old & (old - 1))) return complete(pos + 1, used);
    for (let m = old & ~used; m; m &= m - 1) {
      allowed[pos] = low(m);
      if (!complete(pos + 1, used | low(m))) return false;
    }
    allowed[pos] = old;
    return true;
  }
  function visit(pos: number, state: number, used: number): boolean {
    if (pos === order.length) return !accept[state] || complete(0, used);
    const j = order[pos],
      old = allowed[j],
      remaining = old & (old - 1) ? old & ~used : old;
    for (const k of arcs[state]) {
      if (--budget < 0) return false;
      const m = remaining & on[k];
      if (!m) continue;
      allowed[j] = m;
      if (!visit(pos + 1, to[k], m & (m - 1) ? used : used | m)) return false;
    }
    allowed[j] = old;
    return true;
  }
  for (let s = 0; s < count; s++) if (start[s] && !visit(0, s, 0)) return;
  return wordSupport(n, cells, words, rows);
}

function wordSupport(n: number, cells: number[], words: Uint8Array, rows: number) {
  if (!rows) return { cells, filter: () => false };
  const width = cells.length;
  const stride = (rows + 31) >>> 5;
  const table = new Uint32Array(width * n * stride);
  for (let r = 0; r < rows; r++)
    for (let j = 0; j < width; j++)
      table[(j * n + words[r * width + j]) * stride + (r >>> 5)] |= 1 << (r & 31);
  return pathSupport(n, cells, table, rows, stride);
}

// Opposing clues often accept far too many permutations separately. Walk
// the two machines together, spending a fixed budget across all alternatives.
// A broad language falls back to the original pair of filters.
function sharedWords(n: number, cells: number[], left: ElementSpec[], right: ElementSpec[]) {
  const width = cells.length;
  const words = new Uint8Array(pathLimit * width),
    word = new Uint8Array(width);
  let rows = 0,
    budget = 400000;
  for (const first of left) {
    const a = deterministic(first, n);
    if (!a) return;
    for (const second of right) {
      const b = deterministic(second, n);
      if (!b) return;
      const visit = (pos: number, x: number, y: number, remaining: number): boolean => {
        if (pos === width) {
          if (!a.accept[x] || !b.accept[y]) return true;
          if (rows === pathLimit) return false;
          words.set(word, width * rows++);
          return true;
        }
        for (let m = remaining; m; m &= m - 1) {
          if (--budget < 0) return false;
          const bit = low(m),
            d = digit(bit) - 1;
          const xx = a.next[x * n + d],
            yy = b.next[y * n + d];
          if (xx === a.accept.length || yy === b.accept.length) continue;
          word[pos] = d;
          if (!visit(pos + 1, xx, yy, remaining ^ bit)) return false;
        }
        return true;
      };
      if (!visit(0, a.start, b.start, (1 << n) - 1)) return;
    }
  }
  return wordSupport(n, cells, words, rows);
}

function pairHouseClues(n: number, rules: Rule[], units: Rule[]) {
  const first = new Map<string, { index: number; variants: ElementSpec[] }>();
  let total = 0;
  for (let i = 0; i < rules.length && total < 16; i++) {
    const right = rules[i],
      e = right.source;
    if (!e || !(e.kind === "machine" || e.group?.join === "any")) continue;
    const variants = e.group?.children ?? [e],
      cells = variants[0].cells;
    if (
      cells.length !== n ||
      variants.length > 4 ||
      new Set(cells).size !== n ||
      !variants.every(
        (v) =>
          v.kind === "machine" &&
          !v.machine?.wide &&
          !v.cuts?.length &&
          v.cells.length === n &&
          v.cells.every((c, j) => c === cells[j]),
      ) ||
      !units.some((u) => cells.every((c) => u.cells.includes(c)))
    )
      continue;
    const key = cells.join(","),
      prior = first.get(key);
    if (!prior) {
      first.set(key, { index: i, variants });
      continue;
    }
    first.delete(key);
    total++;
    const left = rules[prior.index];
    let delay = 64,
      table: Rule | undefined;
    rules[prior.index] = {
      cells,
      filter(b) {
        if (delay && --delay === 0) table = sharedWords(n, cells, prior.variants, variants);
        return table ? table.filter(b) : left.filter(b) && right.filter(b);
      },
    };
    rules.splice(i--, 1);
  }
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

// Short programs can cross multiple houses or revisit a cell. Compile
// accepted assignments including only globally valid peer exclusions.
// Abort on either limit without installing partial support.
function crossingWords(n: number, e: ElementSpec, cells: number[], units: Rule[]) {
  const a = compileMachine(e.machine!, n);
  const arcs = Array.from({ length: a.count }, () => [] as number[]);
  for (let k = 0; k < a.on.length; k++) arcs[a.from[k]].push(k);
  const seen = new Set<number>(),
    steps: number[] = [],
    peers: number[][] = [];
  for (let i = 0; i < e.cells.length; i++) {
    if (e.cuts?.includes(i)) steps.push(-1);
    const c = e.cells[i],
      j = cells.indexOf(c);
    if (j < 0) return;
    peers[j] ??= [...seen].filter((k) =>
      units.some((u) => u.cells.includes(c) && u.cells.includes(cells[k])),
    );
    steps.push(j);
    seen.add(j);
  }
  if (seen.size !== cells.length) return;
  const full = (1 << n) - 1,
    word = new Uint16Array(cells.length),
    words = new Uint8Array(pathLimit * cells.length);
  let rows = 0,
    budget = 500000;
  function visit(pos: number, s: number): boolean {
    if (pos === steps.length) {
      if (!a.accept[s]) return true;
      if (rows === pathLimit) return false;
      for (let j = 0; j < word.length; j++) words[rows * word.length + j] = digit(word[j]) - 1;
      rows++;
      return true;
    }
    const j = steps[pos],
      prev = j < 0 ? 0 : word[j];
    let allowed = j < 0 ? separator : prev || full;
    if (j >= 0 && !prev) for (const k of peers[j]) allowed &= ~word[k];
    const out = arcs[s];
    for (let i = 0; i < out.length; i++) {
      if (--budget < 0) return false;
      const k = out[i];
      for (let m = a.on[k] & allowed; m; m &= m - 1) {
        if (j >= 0) word[j] = low(m);
        if (!visit(pos + 1, a.to[k])) return false;
      }
    }
    if (j >= 0) word[j] = prev;
    return true;
  }
  for (let s = 0; s < a.count; s++) if (a.start[s] && !visit(0, s)) return;
  return wordSupport(n, cells, words, rows);
}

// Install after the cheaper class and count rewrites. Delay setup on
// easy edits. A table can replace the ordinary filter mid-search because
// it uses the same cells and all its restrictions hold in every branch.
export function prepareHouseMachines(n: number, rules: Rule[]) {
  if (n > 9) return;
  const units = rules.filter((r) => r.distinct);
  pairHouseClues(n, rules, units);
  let remaining = 16;
  for (let j = 0; j < rules.length; j++) {
    const r = rules[j],
      e = r.source;
    if (e?.kind !== "machine") continue;
    const cells = r.cells;
    if (e.machine?.wide) {
      const short = e.cells.length <= 7;
      if (
        short
          ? e.cuts?.length && e.machine.boundary !== "symbol"
          : e.cells.length > 32 ||
            e.cuts?.length ||
            e.cells.length !== cells.length ||
            new Set(e.cells).size !== e.cells.length
      )
        continue;
      let delay = short ? 48 : 64,
        active = r;
      rules[j] = {
        cells,
        filter(b) {
          if (delay > 0 && --delay === 0 && remaining > 0) {
            remaining--;
            active = (short ? crossingWords(n, e, cells, units) : houseEdges(n, e, units)) ?? r;
          }
          return active.filter(b);
        },
      };
      continue;
    }
    if (e.cuts?.length) continue;
    if (
      cells.length < 4 ||
      cells.length > n ||
      e.cells.length > 3 * n ||
      !units.some((u) => cells.every((i) => u.cells.includes(i)))
    )
      continue;
    const repeated = e.cells.length !== cells.length;
    let delay = repeated ? 64 : 512,
      active = r;
    rules[j] = {
      cells,
      filter(b) {
        if (delay > 0 && --delay === 0 && remaining > 0) {
          remaining--;
          active = (repeated ? repeatedPermutations(n, e, cells) : permutations(n, e)) ?? r;
        }
        return active.filter(b);
      },
    };
  }
}
