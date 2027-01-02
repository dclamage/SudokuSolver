import { arithmeticRule } from "./tomtom.js";
import { rellik } from "./rellik.js";
import { renban } from "./renban.js";
import { undecidedEdges } from "./undecided.js";
import { xSumHouse, skyHouse, hiddenSky } from "./outside-house.js";
import { lunchbox } from "./lunchbox.js";
import { sandwich } from "./sandwich.js";
import { signedHouses } from "./signed-houses.js";
import { fullRank, noRankTies } from "./full-rank.js";
import { sharedLinks } from "./shared-links.js";
import { linkProgram } from "./linked.js";
import { equalTotals, sharedHouse } from "./sum-support.js";
import { matching } from "./matching.js";
import { countingCircles } from "./counting-circles.js";
import { regionCircleBounds } from "./circle-regions.js";
import { regionRays } from "./region-clues.js";
import { orthogonal, followsRegions } from "./chaos.js";
import { runLayout } from "./one-up.js";
import { shadeRule } from "./shading.js";
import { choiceRules } from "./choices.js";
import {
  leaves,
  type Puzzle,
  type ElementSpec,
  range,
  groups,
  geometry,
  enabled,
  coversNegative,
  negativeValues,
} from "./model.js";

import { isSumLine } from "./recipe.js";
import { sumLineHouse } from "./sum-line.js";
import { compileRecipe } from "./recipe-rules.js";
import { regionCuts, splitAt } from "./segments.js";
import { machineRules, type CompiledMachine } from "./machine.js";
import { patternRule } from "./pattern.js";

export type Board = Uint16Array;
export const bit = (digit: number) => 1 << (digit - 1);
export const digit = (mask: number) => 32 - Math.clz32(mask);
export const low = (mask: number) => mask & -mask;
export const size = new Uint8Array(65536);
for (let i = 1; i < size.length; i++) size[i] = size[i >> 1] + (i & 1);
export const digits = (mask: number) => {
  const result: number[] = [];
  for (; mask; mask &= mask - 1) result.push(digit(low(mask)));
  return result;
};

export interface Rule {
  // Independent part of a machine. Keep the complete source for logical explanations.
  segment?: CompiledMachine;
  signed?: { weights: number[]; target: number };
  connection?: { mask: number; target?: number; separateLayer?: boolean; width?: number };
  // Reuse the actual compiled branches to apply unconditional exclusions.
  sumChoices?: Rule[][];
  // Each alternative equates the totals of two disjoint runs.
  runChoices?: number[][][];
  // Compiled alternatives of an inclusive OR. The branches can overlap.
  alternatives?: { branches: Rule[][]; layouts: boolean };
  derivedSums?: { count: number; expand: (offset: number) => Rule[] };
  runs?: number[][];
  comparison?: { left: number[]; right: number[]; difference: number; absolute: boolean };
  // A useful binary choice for exploring conditional rules, never a placement.
  pivots?: { cell: number; mask: number }[];
  // Count direct inputs for branch ordering. A lookup still watches
  // all possible targets even though each assignment reads just one.
  decisionCells?: number[];
  // A forbidden word can remove just one digit when every other slot is fixed.
  rejectLast?: (b: Board, position: number) => number;
  // Restrict requeuing to inputs when the other slots only receive eliminations.
  watchCells?: number[];
  // Required values at marked positions in a shared scope.
  markedDigits?: number;
  // A separate binary layer represented by two connected colors.
  colorLayer?: boolean;
  // Row width of a two-color layer with noncrossing inner and outer faces.
  shadeWidth?: number;
  // A branch can select which subset of cells contributes to a total.
  variableSum?: boolean;
  // Bind a standalone count to the unconditional groups in this search.
  distinctCount?: { out: number; positions: number[]; offset: number };
  // The label deciding whether two values are equal or different.
  equalitySelector?: number;
  // Optional dynamic tie breaker for standalone two-color fields.
  shadingWeight?: Float64Array;
  rankShading?: (b: Board, priority: Uint32Array) => number;
  prefer?: (board: Board, covered?: Board) => [number, number] | undefined;
  regionProbe?: import("./region-plan.js").RegionProbe;
  pieces?: (b: Board, depth: number) => import("./pieces.js").Placement[] | undefined;
  regionCheck?: import("./region-plan.js").RegionPlan;
  cells: number[];
  // Mutate only these cells. The scheduler detects changes and requeues dependents.
  filter: (b: Board) => boolean;
  house?: boolean;
  distinct?: boolean;
  // Binary support and distinct groups also supply links for human deductions.
  allowed?: Uint16Array;
  source?: ElementSpec;
}

export function distinct(cells: number[], n: number): Rule {
  const full = cells.length === n;
  return {
    cells,
    house: full,
    distinct: true,
    filter(b) {
      let fixed = 0,
        once = 0,
        twice = 0;
      for (let j = 0; j < cells.length; j++) {
        const mask = b[cells[j]];
        if ((mask & (mask - 1)) === 0) {
          if (mask === 0 || fixed & mask) return false;
          fixed |= mask;
        }
        twice |= once & mask;
        once |= mask;
      }
      if (size[once] < cells.length) return false;
      const required = full ? once & ~twice : 0;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          mask = b[i];
        if (size[mask] === 1) continue;
        const only = mask & required;
        if (size[only] > 1 || !(b[i] = only || mask & ~fixed)) return false;
      }
      return true;
    },
  };
}

export function negativePair(n: number, e: ElementSpec) {
  const values = negativeValues(e);
  return binary(n, (a, b) => {
    const value = e.kind === "negativeXV" ? a + b
      : e.kind === "negativeDifference" ? Math.abs(a - b)
      : Math.max(a, b) / Math.min(a, b);
    return !values.includes(value);
  });
}

type Relation = (a: number, b: number) => boolean;
export function binary(n: number, test: Relation) {
  const allowed = new Uint16Array(n + 1);
  for (let a = 1; a <= n; a++) for (let b = 1; b <= n; b++) if (test(a, b)) allowed[a] |= bit(b);
  return (i: number, j: number): Rule => ({
    cells: [i, j],
    allowed,
    filter(b) {
      let left = 0,
        right = 0;
      for (let m = b[i]; m; m &= m - 1) {
        const d = low(m),
          support = allowed[digit(d)] & b[j];
        if (support) {
          left |= d;
          right |= support;
        }
      }
      b[i] = left;
      b[j] = right;
      return left !== 0;
    },
  });
}

// For a small sum, retain exactly the digits in at least one valid tuple.
// For a + b = total, shifting the total domain by a leaves exactly
// the b values that complete the sum. Shift back to keep matching totals.
export function twoTermSum(total: number, x: number, y: number, distinct: boolean): Rule {
  return {
    cells: [x, y, total],
    filter(b) {
      const first = b[x],
        second = b[y],
        sums = b[total];
      let left = 0,
        right = 0,
        keep = 0;
      for (let m = first; m; m &= m - 1) {
        const at = low(m),
          d = digit(at);
        const pairs = (sums >>> d) & second & (distinct ? ~at : 65535);
        if (pairs) {
          right |= pairs;
          left |= at;
          keep |= pairs << d;
        }
      }
      if (!keep) return false;
      b[x] = left;
      b[y] = right;
      b[total] = keep;
      return true;
    },
  };
}

// Long sums use bounds propagation to avoid enumerating factorially many tuples.
export function equation(positive: number[], negative: number[], total: number, unique = false): Rule {
  const cells = [...positive, ...negative],
    length = cells.length;
  const signs = cells.map((_, i) => (i < positive.length ? 1 : -1));
  const lo = new Int32Array(length + 1),
    hi = lo.slice();
  const support = new Uint16Array(length),
    tuple = support.slice();
  function visit(b: Board, j: number, rest: number, used: number): boolean {
    if (j === length) {
      if (rest !== 0) return false;
      let done = true;
      for (let t = 0; t < length; t++) {
        support[t] |= tuple[t];
        if (support[t] !== b[cells[t]]) done = false;
      }
      return done;
    }
    for (let m = b[cells[j]] & ~used; m; m &= m - 1) {
      const d = low(m),
        next = rest - signs[j] * digit(d);
      if (next < lo[j + 1] || next > hi[j + 1]) continue;
      tuple[j] = d;
      if (visit(b, j + 1, next, unique ? used | d : 0)) return true;
    }
    return false;
  }
  return {
    cells,
    filter(b) {
      let combinations = 1;
      for (let j = length - 1; j >= 0; j--) {
        const m = b[cells[j]],
          a = digit(low(m)),
          z = digit(m);
        lo[j] = lo[j + 1] + (signs[j] > 0 ? a : -z);
        hi[j] = hi[j + 1] + (signs[j] > 0 ? z : -a);
        combinations *= size[m];
      }
      if (total < lo[0] || total > hi[0]) return false;
      if (combinations <= 100000) {
        support.fill(0);
        if (visit(b, 0, total, 0)) return true;
        if (!support[0]) return false;
        for (let j = 0; j < length; j++) b[cells[j]] = support[j];
      } else {
        for (let j = 0; j < length; j++) {
          const min = total - hi[0] + hi[j] - hi[j + 1],
            max = total - lo[0] + lo[j] - lo[j + 1];
          let valid = 0;
          for (let m = b[cells[j]]; m; m &= m - 1) {
            const v = signs[j] * digit(low(m));
            if (v >= min && v <= max) valid |= low(m);
          }
          if (!(b[cells[j]] = valid)) return false;
        }
      }
      return true;
    },
  };
}

// Prefix dynamic programming for outside clues. Prefixes with the same
// used digits, running statistic and first digit have identical futures.
// Cache their feasibility and record every digit on a successful path.
export function lineClue(e: ElementSpec, unique: boolean, search = false): Rule {
  const { cells, kind, value: target } = e;
  if (kind === "hiddenSky") return hiddenSky(cells, target!, unique);
  if (unique && cells.length <= 9) {
    if (kind === "sandwich")
      return sandwich(cells, [{ bread: bit(cells.length) | 1, target: target! }], search);
    if (search && kind === "xsum") return xSumHouse(cells, target!);
    if (search && kind === "sky") return skyHouse(cells, target!);
  }
  const n = cells.length,
    both = bit(n) | 1;
  const support = new Uint16Array(n);
  const cache = new Map<number, boolean>();
  function scan(b: Board, pos: number, used: number, score: number, first: number): boolean {
    if (score > target!) return false;
    if (pos === n) return score === target && (kind !== "sandwich" || (used & both) === both);
    if (kind === "sky" && score + n - digit(used) < target!) return false;
    const key = ((pos * 65536 + used) * 257 + score) * 17 + first;
    const answer = cache.get(key);
    if (answer !== undefined) return answer;
    let found = false;
    const excluded = unique ? used : kind === "sandwich" ? used & both : 0;
    for (let m = b[cells[pos]] & ~excluded; m; m &= m - 1) {
      const d = low(m),
        v = digit(d);
      let delta = 0;
      if (kind === "sky") delta = d > used ? 1 : 0;
      if (kind === "sandwich" && !(d & both) && size[used & both] === 1) delta = v;
      if (kind === "xsum" && (!pos || pos < first)) delta = v;
      const heading = kind === "xsum" && !pos ? v : first;
      if (scan(b, pos + 1, used | d, score + delta, heading)) {
        support[pos] |= d;
        found = true;
      }
    }
    cache.set(key, found);
    return found;
  }
  return {
    cells,
    filter(b) {
      // Avoid a large subset table on sparse 16x16 boards. Revisit as the
      // line narrows, always checking fully assigned lines.
      if (n > 10 && cells.filter((i) => size[b[i]] > 1).length > 10) return true;
      support.fill(0);
      cache.clear();
      if (!scan(b, 0, 0, 0, 0)) return false;
      for (let j = 0; j < n; j++) b[cells[j]] &= support[j];
      return true;
    },
  };
}

// In a closed three-cell Whisper every pair is separated. A digit
// must fit the low, middle or high position of the sorted triple.
export function whisperTriangle(cells: number[], n: number, gap: number): Rule {
  let mask = 0;
  for (let d = 1; d <= n; d++)
    if (d + 2 * gap <= n || (d > gap && d + gap <= n) || d > 2 * gap) mask |= bit(d);
  return {
    cells: cells.slice(0, 3),
    decisionCells: [],
    filter: (b) => !!((b[cells[0]] &= mask) && (b[cells[1]] &= mask) && (b[cells[2]] &= mask)),
  };
}

export function compileElement(p: Puzzle, e: ElementSpec, withHouses = false, prefix = 0): Rule[] {
  // These rules are compiled against each actual partition by RegionPlan.
  if (p.chaos && followsRegions(e)) return [];
  const { n } = p,
    { kind: k, cells: c } = e;
  const rules: Rule[] = [];
  const add = (rule: Rule) => rules.push({ ...rule, source: e });
  const all = (cells: number[]) => add(distinct(cells, n));
  const chain = (test: Relation, distance = 1) => {
    const pair = binary(n, test);
    for (let j = distance; j < c.length; j++) add(pair(c[j - distance], c[j]));
  };
  const offsets = (pairs: number[][], test: Relation) => {
    const pair = binary(n, test);
    for (let i = 0; i < n * n; i++)
      for (const [dr, dc] of pairs) {
        const r = Math.floor(i / n) + dr,
          col = (i % n) + dc;
        if (r >= 0 && r < n && col >= 0 && col < n) add(pair(i, r * n + col));
      }
  };
  const end = c.length - 1;
  switch (k) {
    case "linked": {
      const rule = linkProgram(p, e, withHouses).rule;
      if (withHouses && rule.signed && e.linked!.inputs.every((input) => input.read === "digit")) {
        for (const r of signedHouses(p, rule)) add(r);
        break;
      }
      const connection = rule.connection;
      // A complete family of houses fixes the population of a value set.
      // Keep this out of the standalone clue tester and partial scopes.
      if (withHouses && connection?.target && rule.cells.length === n * n) {
        const inputs = e.linked!.inputs;
        const h = enabled(p);
        if (
          inputs.length === 1 &&
          inputs[0].read === "digit" &&
          (h.rows || h.columns || h.regions) &&
          connection.target !== n * size[connection.mask]
        ) {
          add({ cells: [], filter: () => false });
          break;
        }
      }
      add(rule);
      break;
    }
    case "shading":
      add(shadeRule(n, e.shading!));
      break;
    case "group":
      for (const rule of choiceRules(p, e.group!, withHouses)) add(rule);
      break;
    case "values": {
      const mask = e.numbers!.reduce((m, d) => m | bit(d), 0);
      for (const i of c) add({ cells: [i], filter: (b) => !!(b[i] &= mask) });
      break;
    }
    case "recipe":
      for (const rule of compileRecipe(p, e)) add(rule);
      break;
    case "fullRank":
      add(fullRank(n, c, e.value!, withHouses && enabled(p).rows && enabled(p).columns));
      break;
    case "noRankTies":
      add(noRankTies(n));
      break;
    case "lunchbox":
      all(c);
      add(lunchbox(c, n, e.value!));
      break;
    case "sandwich":
    case "hiddenSky":
    case "sky":
    case "xsum":
      add(
        lineClue(
          e,
          Math.abs(c[1] - c[0]) === 1 ? enabled(p).rows : enabled(p).columns,
          withHouses && c.length === n && new Set(c).size === n && sharedHouse(p, c),
        ),
      );
      break;
    case "little":
      add(c.length > 3 ? equalTotals(p, [c], e.value!, false, withHouses) : equation(c, [], e.value!));
      break;
    case "rowIndex":
    case "colIndex":
    case "boxIndex": {
      const houses = geometry(p, k === "boxIndex");
      const h = enabled(p);
      const unique = k === "rowIndex" ? h.columns : k === "colIndex" ? h.rows : h.regions;
      for (const i of c) {
        const idx =
          k === "rowIndex" ? n + (i % n) : k === "colIndex" ? Math.floor(i / n) : 2 * n + p.regions[i];
        const house = houses[idx],
          position = house.indexOf(i) + 1;
        house.forEach((j, t) => {
          if (i !== j)
            add(binary(n, (a, b) => (a === t + 1 ? b === position : !unique || b !== position))(i, j));
        });
      }
      break;
    }
    case "distance":
    case "taxicab":
      for (let d = k === "distance" ? e.value! : 1; d <= (k === "distance" ? e.value! : n); d++) {
        const steps: number[][] = [];
        for (let r = 0; r <= d; r++) {
          steps.push([r, d - r]);
          if (r > 0 && r < d) steps.push([r, r - d]);
        }
        offsets(steps, (a, b) => (k === "distance" ? a !== b : a !== d || b !== d));
      }
      break;
    case "diag":
    case "antiDiag":
      all(range(n).map((i) => i * n + (k === "diag" ? i : n - 1 - i)));
      break;
    case "knightmare":
    case "knight":
      offsets(
        [
          [1, 2],
          [2, 1],
          [1, -2],
          [2, -1],
        ],
        (a, b) => (k === "knightmare" ? a + b !== 5 && a + b !== 15 : a !== b),
      );
      break;
    case "diagonalNC":
    case "king":
      offsets(
        [
          [1, 1],
          [1, -1],
        ],
        (a, b) => (k === "diagonalNC" ? Math.abs(a - b) !== 1 : a !== b),
      );
      break;
    case "negativeRatio":
    case "negativeDifference":
    case "negativeXV": {
      const pair = negativePair(n, e);
      const marks = new Set<number>();
      const key = (i: number, j: number) => Math.min(i, j) * n * n + Math.max(i, j);
      for (const [a, b] of undecidedEdges(p, k === "negativeXV" ? "xv" : "dot")) marks.add(key(a, b));
      for (const mark of leaves(p.elements)) {
        if (coversNegative(p, k, mark)) marks.add(key(mark.cells[0], mark.cells[1]));
      }
      for (let i = 0; i < n * n; i++) {
        if (i % n < n - 1 && !marks.has(key(i, i + 1))) add(pair(i, i + 1));
        if (i + n < n * n && !marks.has(key(i, i + n))) add(pair(i, i + n));
      }
      break;
    }
    case "nc":
      offsets(
        [
          [1, 0],
          [0, 1],
        ],
        (a, b) => Math.abs(a - b) !== 1,
      );
      break;
    case "disjoint": {
      const boxes = geometry(p).slice(2 * n);
      for (let i = 0; i < n; i++) all(boxes.map((box) => box[i]));
      break;
    }
    case "clone":
      chain((a, b) => a === b);
      break;
    case "difference":
      chain((a, b) => Math.abs(a - b) === e.value);
      break;
    case "ratio":
      chain((a, b) => a === e.value! * b || b === e.value! * a);
      break;
    case "quad": {
      const required = e.numbers!.map(bit);
      const support = new Uint16Array(4);
      const tuple = support.slice();
      // Assign each required occurrence to a different cell. Unallocated
      // cells in a successful assignment support every current candidate.
      function visit(b: Board, used: number, at: number) {
        if (at === required.length) {
          for (let j = 0; j < 4; j++) support[j] |= used & (1 << j) ? tuple[j] : b[c[j]];
          return;
        }
        for (let j = 0; j < 4; j++) {
          if (used & (1 << j) || !(b[c[j]] & required[at])) continue;
          tuple[j] = required[at];
          visit(b, used | (1 << j), at + 1);
        }
      }
      add({
        cells: c,
        filter(b) {
          support.fill(0);
          visit(b, 0, 0);
          if (!support[0]) return false;
          for (let j = 0; j < 4; j++) b[c[j]] = support[j];
          return true;
        },
      });
      break;
    }
    case "multi": {
      all(c);
      const options = e.numbers!.map((total) => equation(c, [], total, true));
      const supported = new Uint16Array(n * n);
      const trial = supported.slice();
      add({
        cells: c,
        filter(b) {
          for (const i of c) supported[i] = 0;
          for (const option of options) {
            for (const i of c) trial[i] = b[i];
            if (option.filter(trial)) for (const i of c) supported[i] |= trial[i];
          }
          if (!supported[c[0]]) return false;
          for (const i of c) b[i] = supported[i];
          return true;
        },
      });
      break;
    }
    case "counting":
      add(countingCircles(n, c, withHouses ? groups(p).map((g) => distinct(g, n)) : []));
      break;
    case "unique":
      all(c);
      break;
    case "tomtom":
      if (e.value !== undefined) add(arithmeticRule(n, e, withHouses ? groups(p) : []));
      break;
    case "rellik":
      all(c);
      add(rellik(c, n, e.value!));
      break;
    case "killer":
    case "sum":
      if (k === "killer") all(c);
      add(
        c.length >= 3
          ? equalTotals(p, [c], e.value!, k === "killer", withHouses)
          : equation(c, [], e.value!, k === "killer"),
      );
      break;
    case "arrow":
      add(
        c.length > 3
          ? equalTotals(p, [c.slice(1), [c[0]]], undefined, false, withHouses)
          : c.length === 3
            ? twoTermSum(c[0], c[1], c[2], withHouses && sharedHouse(p, c.slice(1)))
            : equation(c.slice(1), [c[0]], 0),
      );
      break;
    case "double":
      add(
        c.length > 3
          ? equalTotals(p, [c.slice(1, -1), [c[0], c[end]]], undefined, false, withHouses)
          : equation(c.slice(1, -1), [c[0], c[end]], 0),
      );
      break;
    case "segmentSum":
    case "regionSum": {
      const runs = splitAt(c, k === "regionSum" ? regionCuts(c, p.regions) : e.cuts!);
      if (runs.length > 1) add({ ...equalTotals(p, runs, undefined, false, withHouses), runs });
      else if (e.crossRegions) add({ cells: c, filter: () => false });
      break;
    }
    case "zipper": {
      const mid = Math.floor(c.length / 2);
      const target = c.length % 2 ? [c[mid]] : [c[0], c[end]];
      for (let j = c.length % 2 ? 0 : 1; j < mid; j++) {
        const pair = [c[j], c[end - j]];
        // With a one-cell target the positive addends are already
        // strictly smaller than the center. Only the pair can repeat.
        add(equation(pair, target, 0, withHouses && target.length === 1 && sharedHouse(p, pair)));
      }
      break;
    }
    case "thermo":
      chain((a, b) => a < b);
      break;
    case "slow":
      chain((a, b) => a <= b);
      break;
    case "less":
      chain((a, b) => a < b);
      break;
    case "whispers":
      if (c.length === 4 && c[0] === c[3]) add(whisperTriangle(c, n, e.value ?? 5));
      chain((a, b) => Math.abs(a - b) >= (e.value ?? 5));
      break;
    case "dot":
      chain((a, b) => (e.value === 2 ? a === 2 * b || b === 2 * a : Math.abs(a - b) === 1));
      break;
    case "xv":
      chain((a, b) => a + b === (e.value === 5 ? 5 : 10));
      break;
    case "machine":
      machineRules(e.machine!, n, c, e.cuts, prefix).forEach(add);
      break;
    case "pattern":
      add(patternRule(e.pattern!, n, c));
      break;
    case "custom":
      chain((a, b) => !!(e.table![a - 1] & bit(b)));
      break;
    case "nabner": {
      const pair = binary(n, (a, b) => Math.abs(a - b) > 1);
      for (let j = 0; j < c.length; j++) for (let t = 0; t < j; t++) add(pair(c[j], c[t]));
      break;
    }
    case "entropy":
    case "modular": {
      const band = k === "entropy" ? (a: number) => Math.floor((a - 1) / 3) : (a: number) => a % 3;
      for (const distance of [1, 2]) chain((a, b) => band(a) !== band(b), distance);
      break;
    }
    case "palindrome": {
      const pair = binary(n, (a, b) => a === b);
      for (let j = 0; j < end - j; j++) add(pair(c[j], c[end - j]));
      break;
    }
    case "min":
    case "max": {
      const marked = new Set(p.elements.filter((x) => x.kind === k).flatMap((x) => x.cells));
      const pair = binary(n, (a, b) => (k === "min" ? a < b : a > b));
      for (const i of c)
        for (const j of [i - n, i + n, i - 1, i + 1]) {
          if (j >= 0 && j < n * n && Math.abs((j % n) - (i % n)) <= 1 && !marked.has(j)) add(pair(i, j));
        }
      break;
    }
    case "even":
    case "odd": {
      const mask = k === "even" ? 0xaaaa : 0x5555;
      for (const i of c) add({ cells: [i], filter: (b) => !!(b[i] &= mask) });
      break;
    }
    case "renban":
      all(c);
      add(renban(n, c));
      break;
    case "lockout":
    case "between": {
      const factor = k === "lockout" ? 1 << e.value! : 0;
      add({
        cells: c,
        filter(b) {
          let first = 0,
            last = 0,
            inside = 0;
          for (let a = b[c[0]]; a; a &= a - 1)
            for (let z = b[c[end]]; z; z &= z - 1) {
              const x = low(a),
                y = low(z);
              const lo = Math.min(x, y),
                hi = Math.max(x, y);
              if (hi < lo * factor) continue;
              const mask = factor ? (lo - 1) | ~(2 * hi - 1) : (hi - 1) & ~(2 * lo - 1);
              let ok = true;
              for (let j = 1; j < end; j++)
                if (!(b[c[j]] & mask)) {
                  ok = false;
                  break;
                }
              if (ok) {
                first |= x;
                last |= y;
                inside |= mask;
              }
            }
          b[c[0]] = first;
          b[c[end]] = last;
          for (let j = 1; j < end; j++) b[c[j]] &= inside;
          return !!first;
        },
      });
      break;
    }
  }
  return rules;
}

// Only do the extra set analysis for standalone machines that leave a
// house. Whole-house machines have their own specialization. A choice can
// contain thousands of alternative paths that never become active.
function machinePrefix(p: Puzzle, e: ElementSpec) {
  const c = e.cells;
  if (
    e.kind !== "machine" ||
    p.n > 9 ||
    p.chaos ||
    e.cuts?.length ||
    c.length < 4 ||
    sharedHouse(p, c)
  )
    return 0;
  let length = 0;
  for (let j = 3; j <= Math.min(p.n, c.length); j++) {
    const run = c.slice(0, j);
    if (run.some((i) => i >= p.n * p.n) || new Set(run).size !== j || !sharedHouse(p, run)) break;
    length = j;
  }
  return length;
}

export function runRules(runs: number[][], n: number) {
  const rules: Rule[] = [];
  for (const cells of runs) {
    if (cells.length < n) {
      const limit = (1 << cells.length) - 1;
      const complete = distinct(cells, cells.length);
      // A short run requires every digit up to its own length. Keep
      // this separate from whole-grid houses and their sum shortcuts.
      rules.push({
        cells,
        filter(b) {
          for (let j = 0; j < cells.length; j++) if (!(b[cells[j]] &= limit)) return false;
          return complete.filter(b);
        },
      });
    }
    if (cells.length > 1) rules.push(distinct(cells, n));
  }
  return rules;
}

function oneUpRules(p: Puzzle): Rule[] {
  const layout = runLayout(p.n, p.oneUp!.walls);
  if (!layout.balanced) return [{ cells: [], filter: () => false }];
  return runRules([...layout.across, ...layout.down], p.n);
}

export function compile(p: Puzzle): Rule[] {
  const shared = sharedLinks(p);
  const units = groups(p);
  const rules = [
    ...(p.oneUp ? oneUpRules(p) : []),
    ...units.map((g) => (p.chaos ? matching(g) : distinct(g, p.n))),
    ...p.elements.flatMap((e) =>
      shared.joined.has(e) ? [] : compileElement(p, e, true, machinePrefix(p, e)),
    ),
    ...shared.rules,
  ];
  if (p.chaos?.marks?.length && p.elements.some((e) => e.kind === "machine" || e.kind === "counting"))
    rules.push(...circleMarkBounds(p, rules, units));
  // Only unconditional paths may restrict the rest of a house.
  if (p.n <= 9) {
    for (const e of p.elements) {
      if (!isSumLine(e.recipe)) continue;
      const c = e.cells;
      // If two segments cannot fit, the line already has a fixed total.
      if (c.length < Math.max(3, 2 * Math.ceil(e.value! / p.n)) || c.length > p.n) continue;
      const house = units.find((unit) => unit.length === p.n && c.every((i) => unit.includes(i)));
      if (house) rules.push({ ...sumLineHouse(p.n, c, house, e.value!), source: e });
    }
  }
  return rules;
}

export function circleMarkBounds(p: Puzzle, rules: Rule[], units = groups(p)) {
  if (!p.chaos?.marks?.length) return [];
  const areas = p.chaos.marks.map((m) => {
    const rays = regionRays(p.n, m.at, m);
    return {
      at: m.at,
      cells: [m.at, ...rays.flatMap((r) => r.slice(1))],
      shift: +!m.include,
      enclosed: orthogonal(p.n, m.at).every((j) => rays.some((r) => r[1] === j)),
    };
  });
  return regionCircleBounds(p.n, units, rules, areas);
}
