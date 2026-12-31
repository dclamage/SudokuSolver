import type { CandidateTargets } from "./candidate-targets.js";
import type { ElementSpec } from "./model.js";
import { bit, digit, low, type Board, type Rule } from "./rules.js";

// Suppose the marked cell contains d. Every equality with it just asks
// whether the other cell belongs to d's placement. A test returns the
// mask of possible labels for the whole placement, including conditional
// rules such as "1 and 5 must have no match, all other digits need one".
type Test = (occupied: Uint8Array) => number;

function placementTest(e: ElementSpec, center: number, length: number): Test | undefined {
  if (e.kind === "values" && e.cells.length === 1 && e.cells[0] === center) {
    const mask = e.numbers!.reduce((m, d) => m | bit(d), 0);
    return () => mask;
  }
  if ((e.kind === "palindrome" || e.kind === "unique") && e.cells.length === 2) {
    const [a, b] = e.cells;
    const other = a === center ? b : b === center ? a : -1;
    if (!Number.isInteger(other) || other < 0 || other >= length) return;
    return e.kind === "palindrome" ? (used) => -used[other] : (used) => used[other] - 1;
  }
  if (e.kind !== "group" || !e.group) return;
  const { join, children } = e.group;
  if (join !== "all" && join !== "any") return;
  const terms: Test[] = [];
  for (const child of children) {
    const term = placementTest(child, center, length);
    if (!term) return;
    terms.push(term);
  }
  if (join === "all")
    return (used) => {
      let mask = -1;
      for (let j = 0; j < terms.length && mask; j++) mask &= terms[j](used);
      return mask;
    };
  return (used) => {
    let mask = 0;
    for (let j = 0; j < terms.length && mask !== -1; j++) mask |= terms[j](used);
    return mask;
  };
}

// Generate a position in each row, checking columns and all other
// distinct groups. Three words hold a placement on grids up to 9x9.
// A loose puzzle can have 9! placements per label. Fall back before
// reserving the search stack when there are too many to scan cheaply.
function placements(n: number, root: Board, rules: Rule[]) {
  const length = n * n;
  if (n < 4 || n > 9 || root.length !== length || rules.length < 4 * n) return;
  let choices = 0;
  for (const r of rules) {
    if (r.distinct) continue;
    if (r.source?.kind !== "group" || r.source.group?.join !== "any") return;
    choices++;
  }
  if (choices < 2 * n) return;
  const tests = new Map<number, Test>();
  const units: number[][] = [];
  let rows = 0,
    columns = 0;
  for (const r of rules) {
    if (r.distinct) {
      const cells = r.cells;
      if (cells.length > n || new Set(cells).size !== cells.length) return;
      if (cells.length === n) {
        const row = Math.floor(cells[0] / n),
          col = cells[0] % n;
        if (cells.every((i) => Math.floor(i / n) === row)) {
          rows |= 1 << row;
          continue;
        }
        if (cells.every((i) => i % n === col)) {
          columns |= 1 << col;
          continue;
        }
      }
      units.push(cells);
      continue;
    }
    const e = r.source!;
    const center = e.cells[0];
    if (!Number.isInteger(center) || center < 0 || center >= length || tests.has(center)) return;
    const test = placementTest(e, center, length);
    if (!test) return;
    tests.set(center, test);
  }
  const full = (1 << n) - 1;
  if (rows !== full || columns !== full) return;
  const watch = Array.from({ length }, (_, i) => tests.get(i));
  const previous = Array.from({ length }, () => [] as number[]);
  const houses = units.filter((cells) => cells.length === n);
  for (const cells of units) for (const i of cells) for (const j of cells) if (j < i) previous[i].push(j);

  const occupied = new Uint8Array(length);
  const positions = new Uint8Array(n);
  const lists = Array.from({ length: n }, () => [] as number[]);
  let count = 0;
  function extend(row: number, available: number, labels: number): boolean {
    if (row === n) {
      // Extra houses need a hit even if none of their cells conflict.
      house: for (let j = 0; j < houses.length; j++) {
        const cells = houses[j];
        for (let k = 0; k < n; k++) if (occupied[cells[k]]) continue house;
        return true;
      }
      let a = 0,
        b = 0,
        c = 0;
      for (let j = 0; j < n; j++) {
        const i = positions[j],
          test = watch[i];
        if (test && !(labels &= test(occupied))) return true;
        if (i < 32) a |= 1 << i;
        else if (i < 64) b |= 1 << (i - 32);
        else c |= 1 << (i - 64);
      }
      for (; labels; labels &= labels - 1) {
        if (++count > 36000) return false;
        lists[digit(low(labels)) - 1].push(a, b, c);
      }
      return true;
    }
    col: for (let m = available; m; m &= m - 1) {
      const col = low(m),
        i = row * n + digit(col) - 1,
        possible = labels & root[i];
      if (!possible) continue;
      const peers = previous[i];
      for (let j = 0; j < peers.length; j++) if (occupied[peers[j]]) continue col;
      positions[row] = i;
      occupied[i] = 1;
      if (!extend(row + 1, available ^ col, possible)) return false;
      occupied[i] = 0;
    }
    return true;
  }
  if (extend(0, full, full)) return lists.map((list) => Int32Array.from(list));
}

// Each answer is exactly one disjoint placement per digit. Keep the lists
// for each depth separate so a failed probe never affects its siblings.
export function digitCover(n: number, root: Board, rules: Rule[], stats = { visits: 0 }) {
  const lists = placements(n, root, rules);
  if (!lists) return;
  const stack = Array.from({ length: n }, () => lists.map((list) => new Int32Array(list.length)));
  const lengths = Array.from({ length: n }, () => new Int32Array(n));
  const unions = new Int32Array(n * 3);
  const result = new Uint16Array(root.length);
  let found = 0,
    limit = 0;
  let seed = 1;
  let save: (board: Board) => void;
  let targets: CandidateTargets | undefined;

  // Remove placements touching the chosen digit. If a cell is reachable
  // by only one remaining digit, every placement of that digit must hit it.
  function restrict(
    depth: number,
    rest: number,
    a: number,
    b: number,
    c: number,
    leftA: number,
    leftB: number,
    leftC: number,
  ) {
    const values = stack[depth],
      next = stack[depth + 1],
      len = lengths[depth],
      num = lengths[depth + 1];
    let anyA = 0,
      anyB = 0,
      anyC = 0,
      twiceA = 0,
      twiceB = 0,
      twiceC = 0;
    for (let m = rest; m; m &= m - 1) {
      const k = digit(low(m)) - 1,
        list = values[k],
        out = next[k];
      let at = 0,
        sa = 0,
        sb = 0,
        sc = 0;
      for (let j = 0; j < len[k]; j += 3) {
        const x = list[j],
          y = list[j + 1],
          z = list[j + 2];
        if ((x & a) | (y & b) | (z & c)) continue;
        out[at++] = x;
        out[at++] = y;
        out[at++] = z;
        sa |= x;
        sb |= y;
        sc |= z;
      }
      if (!at) return false;
      num[k] = at;
      unions[3 * k] = sa;
      unions[3 * k + 1] = sb;
      unions[3 * k + 2] = sc;
      twiceA |= sa & anyA;
      twiceB |= sb & anyB;
      twiceC |= sc & anyC;
      anyA |= sa;
      anyB |= sb;
      anyC |= sc;
    }
    if (anyA !== leftA || anyB !== leftB || anyC !== leftC) return false;
    if (twiceA === anyA && twiceB === anyB && twiceC === anyC) return true;
    for (let m = rest; m; m &= m - 1) {
      const k = digit(low(m)) - 1;
      if (num[k] === 3) continue;
      const x = unions[3 * k] & ~twiceA,
        y = unions[3 * k + 1] & ~twiceB,
        z = unions[3 * k + 2] & ~twiceC;
      if (!(x | y | z)) continue;
      const list = next[k];
      let at = 0;
      for (let j = 0; j < num[k]; j += 3) {
        if ((x & ~list[j]) | (y & ~list[j + 1]) | (z & ~list[j + 2])) continue;
        list[at++] = list[j];
        list[at++] = list[j + 1];
        list[at++] = list[j + 2];
      }
      if (!at) return false;
      num[k] = at;
    }
    return true;
  }

  function pick(depth: number, remaining: number, leftA: number, leftB: number, leftC: number): boolean {
    stats.visits++;
    const len = lengths[depth];
    let best = Infinity,
      id = 0;
    for (let m = remaining; m; m &= m - 1) {
      const k = digit(low(m)) - 1;
      if (len[k] < best) {
        best = len[k];
        id = k;
      }
    }
    const list = stack[depth][id],
      bit = 1 << id,
      rest = remaining ^ bit;
    // Vary the starting placement so neighboring probes find different
    // witnesses. Each list still gets one full turn in deterministic order.
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    let r = 3 * Math.floor((seed / 4294967296) * (best / 3));
    for (let t = 0; t < best; t += 3, r += 3) {
      if (r === best) r = 0;
      const a = list[r],
        b = list[r + 1],
        c = list[r + 2];
      if (rest && !restrict(depth, rest, a, b, c, leftA ^ a, leftB ^ b, leftC ^ c)) continue;
      for (let m = a; m; m &= m - 1) result[digit(low(m)) - 1] = bit;
      for (let m = b; m; m &= m - 1) result[digit(low(m)) + 31] = bit;
      for (let m = c; m; m &= m - 1) result[digit(low(m)) + 63] = bit;
      if (rest) {
        if (pick(depth + 1, rest, leftA ^ a, leftB ^ b, leftC ^ c)) return true;
      } else {
        save(result);
        if (++found >= limit || targets?.switchToProbes) return true;
      }
    }
    return false;
  }
  const word = (start: number) => {
    const bits = Math.min(32, Math.max(0, root.length - start));
    return bits === 32 ? -1 : (1 << bits) - 1;
  };
  return {
    search(board: Board, cap: number, visit: (board: Board) => void, goals?: CandidateTargets) {
      found = 0;
      limit = cap;
      save = visit;
      targets = goals;
      for (let k = 0; k < n; k++) {
        const bit = 1 << k;
        let a = 0,
          b = 0,
          c = 0;
        for (let i = 0; i < board.length; i++)
          if (board[i] & bit) {
            if (i < 32) a |= 1 << i;
            else if (i < 64) b |= 1 << (i - 32);
            else c |= 1 << (i - 64);
          }
        const list = lists[k],
          out = stack[0][k];
        let at = 0;
        for (let j = 0; j < list.length; j += 3) {
          if ((list[j] & ~a) | (list[j + 1] & ~b) | (list[j + 2] & ~c)) continue;
          out[at++] = list[j];
          out[at++] = list[j + 1];
          out[at++] = list[j + 2];
        }
        if (!at) return 0;
        lengths[0][k] = at;
      }
      pick(0, (1 << n) - 1, word(0), word(32), word(64));
      return found;
    },
  };
}
