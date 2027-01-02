import { place } from "./inventory.js";
import { choiceQuotas } from "./class-table.js";
import { markedCounts } from "./marked-counts.js";
import { connectedLayers } from "./connected-layers.js";
import { selectedDigits } from "./selected-digits.js";
import { selectedSums } from "./selected-sums.js";
import { cageComplements, signedPartitions } from "./house-sums.js";
import { choiceCounts } from "./choice-counts.js";
import { bindDistinctCounts } from "./sequence-rules.js";
import { hasSight } from "./sight-lines.js";
import { PatternPool } from "./pattern-pool.js";
import { answerProjection, puzzleGroups, type VariableGroup, type AnswerSelection } from "./answer-groups.js";
import { sharedShortTotals, shortTotals } from "./sum-support.js";
import { complementCounts, combineCounts, countHouses, placementCounts } from "./machine-search.js";
import { DigitSearch } from "./digit-search.js";
import { digitCover } from "./digit-cover.js";
import { CandidateTargets } from "./candidate-targets.js";
import { SolutionPool } from "./solution-pool.js";
import { cyclicWitnesses } from "./cyclic.js";
import { cageSchedule } from "./cage-support.js";
import { sumNetwork } from "./sum-network.js";
import { fillRules } from "./fillomino.js";
import { exteriorRules } from "./exterior.js";
import { hasDigits, afterExterior, afterRoute } from "./route.js";
import { routeRules, seedRoute, routePicker } from "./route-rules.js";
import { RegionPlan, unplaced, type RegionProbe } from "./region-plan.js";
import { fieldRules } from "./field-rules.js";
import { initialMask, type Puzzle } from "./model.js";
import { type Board, type Rule, bit, compile, digit, low, size } from "./rules.js";

export interface Search {
  count: number;
  capped: boolean;
  visits: number;
  solution: number[];
  samples: number[][];
  workers?: number;
}

// Synchronous observers borrow the masks only for the duration of a call.
interface CandidateObservers {
  priority?: number;
  bounds?: (possible: Board) => void;
  preview?: (possible: Board, confirmed: Board, frequency: Uint32Array, settled?: Board) => void;
  checked?: (result: Search) => void;
  complete?: (solutions: SolutionPool) => void;
}

// Geometry-specific compilers can supply their own compact domain vector
// and watchers without creating an n by n Sudoku or synthetic cells.
export interface DomainProblem {
  groups?: readonly VariableGroup[];
  domains: Board;
  filters: Rule[];
  prefer?: Rule["prefer"];
  // Opt in only when each complete vector is a distinct answer, with
  // no unprojected helpers. Then probes can share capped witnesses.
  shareCandidates?: boolean;
  symbols: number;
  // All positions use the same digit alphabet, starting with a square
  // grid. Extra named inputs have no implicit houses of their own.
  digitGrid?: number;
  // Uniform digit positions with explicit constraints and no default
  // geometry. Full houses, if present, use the entire alphabet.
  uniformDigits?: boolean;
  interchangeable?: number;
}

// A nine-cell unit over 0–9 can still be a full house if its domains
// already exclude zero. Use only the permanent domains, never the trial
// assignment at a search node. Repeated copies of the same house add
// watchers and skew branching weights without adding any information.
function explicitHouses(domains: Board, rules: Rule[]) {
  const seen = new Set<string>();
  const schedule: Rule[] = [];
  for (const rule of rules) {
    if (!rule.distinct) {
      schedule.push(rule);
      continue;
    }
    const cells = rule.cells;
    const key = cells.slice().sort((a, b) => a - b).join();
    if (seen.has(key)) continue;
    seen.add(key);
    const required = size[cells.reduce((m, i) => m | domains[i], 0)] === cells.length;
    schedule.push(!rule.house && required ? { ...rule, house: true } : rule);
  }
  return schedule;
}

const exhausted = Symbol("probe budget");
const openingBudget = 512;

export class Engine {
  private digits?: DigitSearch;
  private readonly digitSize: number = 0;
  private readonly named: boolean = false;
  private readonly explicitBoard: boolean = false;
  private readonly choice?: { puzzle: Puzzle; index: number } & NonNullable<Rule["alternatives"]>;
  private maxVisits = Infinity;
  readonly rules: Rule[];
  private readonly schedule: Rule[];
  private readonly sums?: number[];
  readonly root: Board;
  private readonly pieces?: Rule["pieces"];
  private readonly plan?: RegionPlan;
  private readonly probe?: RegionProbe;
  private readonly answerLength: number;
  private readonly projection?: ReturnType<typeof answerProjection>;
  private readonly interchangeable: number;
  private readonly fullSymmetry: boolean;
  private readonly watchers: number[][];
  private readonly queued: Uint8Array;
  private readonly queue: Uint32Array;
  private readonly previous: Board;
  private readonly stack: Board[] = [];
  private readonly shadingPriority?: Uint32Array;
  private readonly rankShading?: Rule["rankShading"];
  private readonly shadingWeight?: Float64Array;
  private readonly shareCandidates?: boolean;
  private readonly scanStars?: boolean;
  private readonly pickRoute?: (b: Board) => number;
  private readonly prefer?: Rule["prefer"];
  visits = 0;

  constructor(input: Puzzle | DomainProblem, rules?: Rule[], selected?: AnswerSelection) {
    if ("domains" in input) {
      this.answerLength = input.domains.length;
      this.root = input.domains.slice();
      this.prefer = input.prefer;
      this.shareCandidates = input.shareCandidates;
      this.rules = rules = rules ?? input.filters;
      if (input.groups) this.projection = answerProjection(input.groups, selected, this.root.length, false);
      else if (selected) throw Error("This problem has no named groups.");
      this.interchangeable = this.projection ? 0 : input.interchangeable ?? 0;
      this.fullSymmetry = this.interchangeable === (1 << input.symbols) - 1;
      rules = connectedLayers(input.symbols, rules, this.root);
      if (input.uniformDigits) {
        this.digitSize = input.symbols;
        this.explicitBoard = true;
        rules = explicitHouses(this.root, rules);
        if (input.symbols > 9 && rules.some((r) => r.source?.kind === "machine")) {
          rules = combineCounts(input.symbols, rules, rules.filter((r) => r.distinct));
          rules = countHouses(input.symbols, rules);
          rules = selectedDigits(input.symbols, rules);
          rules = placementCounts(input.symbols, rules);
          rules = markedCounts(input.symbols, rules);
        }
      }
      if (input.digitGrid && input.digitGrid <= 9) {
        this.digitSize = input.digitGrid;
        this.named = true;
        rules = complementCounts(input.digitGrid, rules);
        rules = sharedShortTotals(rules);
        const network = sumNetwork({ n: input.digitGrid }, rules, this.root.length);
        if (network) {
          this.sums = network.slots;
          rules = network.schedule;
        }
      }
    } else {
      const p = input;
      const f = p.field;
      const digits = hasDigits(p);
      const offset = digits ? p.givens.length : 0;
      // A standalone layout has no digit variables. A hybrid stores the
      // layout immediately after its digits, sharing one propagation queue.
      this.answerLength = afterExterior(p);
      this.root = new Uint16Array(this.answerLength + (p.chaos ? p.n * p.n : 0));
      if (selected) this.projection = answerProjection(puzzleGroups(p), selected, this.root.length, !!p.chaos);
      if (p.chaos) {
        this.plan = rules?.find((r) => r.regionCheck)?.regionCheck ?? new RegionPlan(p);
        this.root.fill(unplaced, this.answerLength);
      }
      for (let i = 0; i < offset; i++) this.root[i] = initialMask(p, i);
      if (f)
        f.clues.forEach(
          (v, i) =>
            (this.root[i + offset] = !v ? 3 : v === 1 || v === 3 || (f.kind === "ships" && v > 3) ? 1 : 2),
        );
      if (p.exterior) {
        const start = afterRoute(p);
        p.exterior.cells.forEach((e, i) => (this.root[start + i] = e.value ? bit(e.value) : (1 << p.n) - 1));
      }
      this.scanStars =
        f?.kind === "stars" && f.count >= 2 && !digits && !p.route && !p.exterior && !p.chaos && !p.fill;
      if (p.route) {
        seedRoute(p, this.root);
        this.pickRoute = routePicker(p);
      }
      if (!rules) {
        rules = digits || p.elements.some((e) => e.linked) ? compile(p) : [];
        if (p.fill) rules.push(...fillRules(p));
        if (f) rules.push(...fieldRules(p, f));
        if (p.route) rules.push(...routeRules(p));
        if (p.exterior) rules.push(...exteriorRules(p));
      }
      if (this.plan)
        rules = [...rules.filter((r) => !r.regionCheck), { ...this.plan.rule(), regionCheck: this.plan }];
      this.rules = rules;
      if (f?.kind === "ships" || f?.kind === "park") {
        this.pieces = rules.find((r) => r.pieces)?.pieces;
        this.shareCandidates = !f.digits;
      }
      if (f?.kind === "nurikabe" && !digits && !p.route && !p.exterior && !p.chaos && !p.fill) {
        this.shareCandidates = true;
        this.prefer = rules.find((r) => r.prefer)?.prefer;
      } else if (p.fill) this.prefer = rules.find((r) => r.prefer)?.prefer;
      if (this.plan) this.probe = rules.find((r) => r.regionProbe)?.regionProbe;
      // Permuting any two unused symbols preserves a puzzle of only equality
      // and inequality constraints. One witness then proves every unused symbol.
      const free = ((1 << p.n) - 1) & ~p.givens.reduce((m, d) => (d ? m | bit(d) : m), 0);
      this.interchangeable =
        !f &&
        !p.chaos &&
        !p.fill &&
        !p.route &&
        !p.exterior &&
        !p.givenMarks?.center.some(Boolean) &&
        rules.every(
          (r) =>
            r.distinct ||
            (r.source &&
              ["diag", "antiDiag", "king", "knight", "palindrome", "clone", "unique", "disjoint"].includes(
                r.source.kind,
              )),
        )
          ? free
          : 0;
      // A permutation still pairs answers containing two interchangeable
      // digits. It may fix a selected pattern, so the factorial shortcut
      // applies only when counting full grids.
      this.fullSymmetry = !this.projection && size[this.interchangeable] === p.n;
      rules = cageSchedule(p, rules);
      if (p.n <= 9 && !p.chaos) rules = complementCounts(p.n, rules);
      rules = sharedShortTotals(rules);
      const network = sumNetwork(p, rules, this.root.length);
      if (network) {
        this.sums = network.slots;
        rules = network.schedule;
      }
    }
    rules = shortTotals(rules);
    rules = choiceCounts("domains" in input ? input.symbols : input.n, rules);
    if (this.explicitBoard) rules = cageComplements(this.root, signedPartitions(rules), this.digitSize);
    rules = selectedSums(rules, this.root, this.explicitBoard);
    rules = choiceQuotas(this.root, rules);
    rules = bindDistinctCounts(this.root, rules);
    this.schedule = rules;
    const length = this.root.length + (this.sums?.length ?? 0);
    if (
      !("domains" in input) &&
      input.n <= 9 &&
      // A jigsaw can have givens and irregular houses without any added
      // elements. Keep the low-setup path for empty symmetric boards.
      (input.elements.length || !this.fullSymmetry) &&
      !input.chaos &&
      !input.field &&
      !input.fill &&
      !input.route &&
      !input.exterior
    ) {
      this.digitSize = input.n;
      const index = this.rules.findIndex((r) => r.alternatives);
      if (index >= 0) {
        const option = this.rules[index].alternatives!;
        // With several independent ORs, checking one layout still pays
        // for every other choice on every trial.
        if (!option.layouts || this.rules.findLastIndex((r) => r.alternatives) === index)
          this.choice = { puzzle: input, index, ...option };
      }
    }
    this.watchers = Array.from({ length }, () => []);
    rules.forEach((r, j) => {
      // A rule can read a variable many times. Queue it once per change.
      for (const i of r.watchCells ?? r.cells) {
        const list = this.watchers[i];
        if (!list.length || list[list.length - 1] !== j) list.push(j);
      }
    });
    if (
      !("domains" in input) &&
      input.field &&
      (hasSight(input.field.kind) ||
        input.field.kind === "streams" ||
        input.field.kind === "template" ||
        input.field.kind === "aqre" ||
        input.field.kind === "mines" ||
        input.field.kind === "tapa" ||
        input.field.kind === "kurotto") &&
      !input.field.digits &&
      !input.route &&
      !input.exterior &&
      !input.chaos &&
      !input.fill
    ) {
      this.rankShading = rules.find((r) => r.rankShading)?.rankShading;
      this.shadingWeight = rules.find((rule) => rule.shadingWeight)?.shadingWeight;
      this.shadingPriority = this.shadingWeight
        ? new Uint32Array(length)
        : Uint32Array.from(this.watchers, (list) => list.length);
      if (input.field.kind !== "tapa") this.shareCandidates = true;
    }
    this.queued = new Uint8Array(rules.length);
    this.queue = new Uint32Array(rules.length);
    this.previous = new Uint16Array(length);
  }

  private expand(start: Board) {
    if (!this.sums || start.length === this.watchers.length) return start.slice();
    const b = new Uint16Array(this.watchers.length);
    b.set(start);
    b.set(this.sums, this.root.length);
    return b;
  }

  propagate(board: Board, changed = -1): boolean {
    if (this.sums && board.length === this.root.length) {
      const b = this.expand(board);
      if (!this.propagate(b)) return false;
      board.set(b.subarray(0, board.length));
      return true;
    }
    const { schedule: rules, queue, queued, previous, watchers } = this;
    let length = 0;
    queued.fill(0);
    if (changed < 0) {
      if (board.includes(0)) return false;
      for (let j = rules.length - 1; j >= 0; j--) {
        queue[length++] = j;
        queued[j] = 1;
      }
    } else {
      for (const j of watchers[changed]) {
        queue[length++] = j;
        queued[j] = 1;
      }
    }
    while (length) {
      const id = queue[--length],
        rule = rules[id],
        cells = rule.cells;
      queued[id] = 0;
      // A repeated input sequence may be longer than the board.
      for (let j = 0; j < cells.length; j++) previous[cells[j]] = board[cells[j]];
      if (!rule.filter(board)) return false;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j];
        if (board[i] === previous[i]) continue;
        if (!board[i]) return false;
        const affected = watchers[i];
        for (let t = 0; t < affected.length; t++) {
          const index = affected[t];
          if (!queued[index]) {
            queue[length++] = index;
            queued[index] = 1;
          }
        }
      }
    }
    return true;
  }

  private branch(b: Board, length = b.length) {
    // Stay in a single strip until its stars are resolved. Degree ties
    // otherwise favor interior cells and leave the boundaries for last.
    if (this.scanStars && !this.sums) return b.indexOf(3);
    if (this.pickRoute) {
      const edge = this.pickRoute(b);
      if (edge >= 0) return edge;
    }
    let best = -1,
      min = 17,
      degree = -1;
    for (let i = 0; i < length; i++) {
      const k = size[b[i]];
      if (k > 1 && (k < min || (k === min && this.watchers[i].length > degree))) {
        best = i;
        min = k;
        degree = this.watchers[i].length;
      }
    }
    return best;
  }

  // Binary cells tie on domain size. Revisit cells that led to dead
  // subtrees before branching in distant, almost unconstrained areas.
  // Only the recursive search uses this history. Partitions stay stable.
  private pickShading(b: Board, priority: Uint32Array) {
    if (this.rankShading && this.maxVisits > openingBudget) return this.rankShading(b, priority);
    let best = -1, score = -1;
    for (let i = 0; i < b.length; i++) {
      if (b[i] !== 3) continue;
      const weight = priority[i] + (this.shadingWeight?.[i] ?? 0);
      if (weight > score) {
        best = i;
        score = weight;
      }
    }
    return best;
  }

  // Every worker builds the same small breadth-first frontier. Round-robin
  // assignment partitions the solution space without sharing mutable boards.
  partition(target: number): Board[] {
    // Returning digit domains must preserve a disjoint partition even if
    // multiple partial sums could project to overlapping digit masks.
    const parts = this.frontier(target, true);
    return this.sums ? parts.map((b) => b.slice(0, this.root.length)) : parts;
  }
  private frontier(target: number, publicOnly = false, steps = Infinity): Board[] {
    const b = this.expand(this.root);
    if (!this.propagate(b)) return [];
    if (this.plan) return [b];
    const queue = [b],
      solved: Board[] = [];
    let next = 0;
    while (next < steps && next < queue.length && queue.length - next + solved.length < target) {
      const current = queue[next++];
      const i = this.projection
        ? this.publicBranch(current)
        : this.branch(current, publicOnly ? this.root.length : current.length);
      if (i < 0) {
        solved.push(current);
        continue;
      }
      for (let m = current[i]; m; m &= m - 1) {
        const child = current.slice();
        child[i] = low(m);
        if (this.propagate(child, i)) queue.push(child);
      }
    }
    return solved.concat(queue.slice(next));
  }

  // Progress reports are cumulative per worker. Counting one extra solution
  // is essential for distinguishing exactly the limit from a lower bound.
  countPart(limit: number, index: number, workers: number, progress?: (r: Search) => void): Search {
    // The generic frontier branches on single variables, while region
    // plans branch on connected shapes. Keep a region search on worker 0.
    if (this.plan)
      return index === 0
        ? this.search(limit, 10)
        : { count: 0, capped: false, visits: 0, solution: [], samples: [] };
    const frontier = this.frontier(workers * 8);
    const samples: number[][] = [];
    let count = 0;
    this.visits = 0;
    this.digits?.reset();
    const result = () => ({
      count: Math.min(limit, count),
      capped: count > limit,
      visits: this.visits,
      solution: samples[0] ?? [],
      samples,
    });
    for (let i = index; i < frontier.length && count <= limit; i += workers) {
      this.walk(frontier[i], 0, limit + 1 - count, (b) => {
        if (samples.length < 10) samples.push(this.sample(b));
        if ((++count & 8191) === 0) progress?.(result());
      });
    }
    return result();
  }

  // Delay the additional tables until propagation actually needs a guess.
  // A class split can leave both sides unresolved. Budget one extra
  // level per class a cell can lose before reverting to digit choices.
  // Views share one allocation. Keep lazy growth for unusually large inputs.
  private prepareDigits(b: Board) {
    if (!this.digitSize || this.digits || this.branch(b) < 0) return;
    this.digits = new DigitSearch(this.digitSize, b.length, this.schedule, b);
    if (b.length > 256) return;
    const levels = b.length + this.digits.extraDepth;
    const pool = new Uint16Array(b.length * levels);
    for (let i = 0; i < levels; i++) this.stack[i] = pool.subarray(i * b.length, (i + 1) * b.length);
  }

  private sample(b: Board) {
    return Array.from(this.sums ? b.subarray(0, this.root.length) : b, digit);
  }

  // Branch only on groups that distinguish answers. When they are fixed,
  // one completion proves existence, regardless of how many witnesses the
  // other groups admit. No hash table or per-answer allocation is needed.
  private publicBranch(b: Board) {
    const { slots, route } = this.projection!;
    if (route && this.pickRoute) {
      const edge = this.pickRoute(b);
      if (edge >= 0) return edge;
    }
    let best = -1, min = 17, degree = -1;
    for (let j = 0; j < slots.length; j++) {
      const i = slots[j], k = size[b[i]];
      if (k > 1 && (k < min || (k === min && this.watchers[i].length > degree))) {
        best = i;
        min = k;
        degree = this.watchers[i].length;
      }
    }
    return best;
  }

  private walk(
    b: Board,
    depth: number,
    remaining: number,
    visit?: (b: Board) => void,
    covered?: Board,
    targets?: CandidateTargets,
    patterns?: PatternPool,
  ): number {
    if (!this.projection) return this.walkJoint(b, depth, remaining, visit, covered, targets);
    if (!depth) this.prepareDigits(b);
    const region = this.projection.regions && this.plan?.choices(b, this.probe);
    const i = region ? -1 : this.publicBranch(b);
    if (!region && i < 0) return this.walkJoint(b, depth, 1, visit, patterns?.get(b) ?? covered);
    if (++this.visits > this.maxVisits) throw exhausted;
    const next = (this.stack[depth] ??= new Uint16Array(b.length));
    let found = 0;
    if (region) {
      for (const shape of region.options) {
        next.set(b);
        this.plan!.place(next, region.label, shape);
        if (this.propagate(next))
          found += this.walk(next, depth + 1, remaining - found, visit, covered, undefined, patterns);
        if (found >= remaining) break;
      }
    } else {
      for (let m = b[i]; m && found < remaining;) {
        next.set(b);
        const guess = (covered && low(m & ~covered[i])) || low(m);
        next[i] = guess;
        m ^= next[i];
        if (this.digits ? this.digits.queue.propagate(next, i, b[i] ^ next[i]) : this.propagate(next, i))
          found += this.walk(next, depth + 1, remaining - found, visit, covered, undefined, patterns);
        else this.digits?.failed(i, !!covered, guess);
      }
    }
    return found;
  }

  // Each recursion depth owns one reusable board, independent of the number of nodes.
  private walkJoint(
    b: Board,
    depth: number,
    remaining: number,
    visit?: (b: Board) => void,
    covered?: Board,
    targets?: CandidateTargets,
  ): number {
    if (++this.visits > this.maxVisits) throw exhausted;
    if (depth && targets && !targets.restrict(b, this.digits!.queue)) return 0;
    const region = this.plan?.choices(b, this.probe);
    if (region) {
      const next = (this.stack[depth] ??= new Uint16Array(b.length));
      let found = 0;
      for (const shape of region.options) {
        next.set(b);
        this.plan!.place(next, region.label, shape);
        if (this.propagate(next))
          found += this.walkJoint(next, depth + 1, remaining - found, visit, covered, targets);
        if (found >= remaining) break;
      }
      return found;
    }
    const pieces = this.pieces?.(b, depth);
    if (pieces) {
      const next = (this.stack[depth] ??= new Uint16Array(b.length));
      let found = 0;
      for (let j = 0; j < pieces.length && found < remaining; j++) {
        next.set(b);
        if (place(next, pieces[j]) && this.propagate(next))
          found += this.walkJoint(next, depth + 1, remaining - found, visit, covered, targets);
      }
      return found;
    }
    const choice = this.prefer?.(b, covered);
    if (!depth) this.prepareDigits(b);
    const digits = this.digits;
    const i = digits
      ? digits.pick(b)
      : choice
        ? choice[0]
        : this.shadingPriority
          ? this.pickShading(b, this.shadingPriority)
          : this.branch(b);
    if (i === -1) {
      visit?.(b);
      return 1;
    }
    const next = (this.stack[depth] ??= new Uint16Array(b.length));
    let found = 0;
    const split = digits?.split ?? 0;
    // A targeted candidate probe can cover other untested digits for free.
    // Preserve explicit branch choices and both sides of a two-home split.
    let first = choice?.[1] ?? (split || (covered ? low(b[i] & ~covered[i]) : 0));
    for (let m = b[i]; m && found < remaining;) {
      next.set(b);
      const guess = first || low(m);
      next[i] = guess;
      m ^= next[i];
      first = split ? m : 0;
      if (digits ? digits.queue.propagate(next, i, b[i] ^ next[i]) : this.propagate(next, i)) {
        found += this.walkJoint(next, depth + 1, remaining - found, visit, covered, targets);
        if (targets?.switchToProbes) break;
      } else digits?.failed(i, !!covered, guess);
    }
    if (!found && this.shadingPriority) this.shadingPriority[i]++;
    return found;
  }

  // Extra clue variables can be much more informative than the selected
  // grid cells. Try a few full witnesses first. Only exhaustion proves a
  // small projected count. Many equivalent witnesses favor direct projection.
  private sparseProjection(b: Board, limit: number, sampleLimit: number): Search | undefined {
    const { slots } = this.projection!;
    const rows = new Uint16Array(slots.length * 5);
    const samples: number[][] = [];
    let count = 0;
    const record = (board: Board) => {
      if (count > limit) return;
      next: for (let k = 0; k < count; k++) {
        const start = k * slots.length;
        for (let i = 0; i < slots.length; i++) if (rows[start + i] !== board[slots[i]]) continue next;
        return;
      }
      const start = count++ * slots.length;
      for (let i = 0; i < slots.length; i++) rows[start + i] = board[slots[i]];
      if (samples.length < sampleLimit) samples.push(this.sample(board));
    };
    const budget = this.maxVisits;
    this.maxVisits = Math.min(2048, Math.floor(budget / 4));
    let seen;
    try {
      seen = this.walkJoint(b, 0, 5, record);
    } catch (error) {
      if (error !== exhausted) throw error;
      return;
    } finally {
      this.maxVisits = budget;
    }
    if (seen === 5 && count <= limit) return;
    return {
      count: Math.min(count, limit),
      capped: count > limit,
      visits: this.visits,
      solution: samples[0] ?? [],
      samples,
    };
  }

  // Many complete layouts can hide a contradiction inside a wide OR.
  // Bound the work per layout and union its possible digits. An inconclusive probe
  // keeps every propagated possibility. Even a complete branch contributes
  // only masks, since the same answer can satisfy multiple alternatives.
  private prepareRoot(b: Board, bounds?: CandidateObservers["bounds"]) {
    if (!this.propagate(b)) return false;
    // Only eliminations are known here. Snapshot the public domains before
    // expensive branch probes or any symmetry-breaking choices.
    if (bounds) bounds(b.length === this.answerLength ? b : b.slice(0, this.answerLength));
    if (!this.choice?.layouts || this.maxVisits !== Infinity) return true;
    const { puzzle, index, branches } = this.choice;
    const union = new Uint16Array(this.root.length);
    const original = b.subarray(0, union.length);
    if (original.every((mask) => size[mask] === 1)) return true;
    let budget = 8192;
    for (const branch of branches) {
      if (budget <= 0) return true;
      const rules = this.rules.slice();
      rules.splice(index, 1, ...branch);
      const probe = new Engine(puzzle, rules);
      probe.root.set(original);
      if (!probe.propagate(probe.root)) continue;
      const result = probe.boundedSearch(2, 2, Math.min(2048, budget));
      budget -= probe.visits;
      this.visits += probe.visits;
      if (!result || result.capped) {
        for (let i = 0; i < union.length; i++) union[i] |= probe.root[i];
      } else {
        for (const answer of result.samples)
          for (let i = 0; i < union.length; i++) union[i] |= bit(answer[i]);
      }
      if (union.every((mask, i) => mask === b[i])) return true;
    }
    for (let i = 0; i < union.length; i++) if (!(b[i] &= union[i])) return false;
    return this.propagate(b);
  }

  search(limit = 2, sampleLimit = 1, start = this.root): Search {
    // A lightly constrained grid often supplies the requested samples
    // before computing room priorities could recover its setup cost.
    if (this.rankShading && this.maxVisits > openingBudget && limit <= 100) {
      const budget = this.maxVisits;
      this.maxVisits = openingBudget;
      try {
        return this.searchCore(limit, sampleLimit, start);
      } catch (error) {
        if (error !== exhausted) throw error;
      } finally {
        this.maxVisits = budget;
      }
      // The first attempt cannot contribute partial counts or samples
      // to a restart. Charge those visits against the original budget.
      const priority = this.shadingPriority!;
      for (let i = 0; i < priority.length; i++) priority[i] = this.watchers[i].length;
      return this.searchCore(limit, sampleLimit, start, openingBudget);
    }
    return this.searchCore(limit, sampleLimit, start);
  }

  private searchCore(limit: number, sampleLimit: number, start: Board, spent = 0, near?: readonly number[]): Search {
    const b = this.expand(start),
      samples: number[][] = [];
    this.visits = spent;
    this.digits?.reset();
    const live = this.prepareRoot(b);
    if (live && this.named && this.projection && limit) {
      const result = this.sparseProjection(b, limit, sampleLimit);
      if (result) return result;
    }
    const count = live
      ? this.walk(
          b,
          0,
          limit + 1,
          sampleLimit
            ? (solution) => {
                if (samples.length < sampleLimit) samples.push(this.sample(solution));
              }
            : undefined,
          near && Uint16Array.from(near, d => ~bit(d)),
        )
      : 0;
    return {
      count: Math.min(count, limit),
      capped: count > limit,
      visits: this.visits,
      solution: samples[0] ?? [],
      samples,
    };
  }

  // Enumerate answers without keeping a copy of every completion. As in
  // search(), extra variables are witnesses when a projection is active.
  // The visitor borrows this one digit buffer until it returns.
  visitAnswers(limit: number, visit: (values: Readonly<Uint8Array>) => void) {
    if (!Number.isSafeInteger(limit) || limit < 0 || limit >= Number.MAX_SAFE_INTEGER)
      throw Error("Use a nonnegative answer limit.");
    const b = this.expand(this.root);
    const values = new Uint8Array(this.root.length);
    this.visits = 0;
    this.digits?.reset();
    let count = 0;
    if (this.prepareRoot(b)) {
      this.walk(b, 0, limit + 1, (solution) => {
        if (++count > limit) return;
        for (let i = 0; i < values.length; i++) values[i] = digit(solution[i]);
        visit(values);
      });
    }
    return { count: Math.min(limit, count), capped: count > limit };
  }

  // Optional budgets for what-if probes and quick recounts. An incomplete proof
  // has no count and must never be read as a contradiction or uniqueness.
  boundedSearch(limit: number, sampleLimit: number, budget: number, start = this.root, near?: readonly number[]): Search | undefined {
    this.maxVisits = budget;
    try {
      if (near) return this.searchCore(limit, sampleLimit, start, 0, near);
      return this.search(limit, sampleLimit, start);
    } catch (error) {
      if (error !== exhausted) throw error;
      return undefined;
    } finally {
      this.maxVisits = Infinity;
    }
  }

  // Whole-grid placement scans can reuse a complete set of answers across
  // thousands of clues. After proving the public count is capped, allow
  // another search of comparable cost to finish a nearly exhausted tree.
  // A survey can budget even the first answers. Keep any witnesses
  // already found if the search runs out of visits.
  sampleSpace(cap: number, limit: number, budget = Infinity, near?: readonly number[]) {
    limit = Math.max(limit, cap);
    const samples: number[][] = [];
    const b = this.expand(this.root);
    this.visits = 0;
    this.digits?.reset();
    if (!this.propagate(b)) return { samples, complete: true };
    try {
      this.maxVisits = budget;
      // A preferred answer changes traversal order only. A nearby solution
      // often retains most numbers a setter could add to that answer.
      const covered = near && Uint16Array.from(near, d => ~bit(d));
      const found = this.walk(b, 0, limit + 1, (solution) => {
        samples.push(this.sample(solution));
        if (samples.length === cap + 1)
          this.maxVisits = Math.min(budget, this.visits + Math.max(8192, this.visits));
      }, covered);
      return { samples, complete: found <= limit };
    } catch (error) {
      if (error !== exhausted) throw error;
      return { samples, complete: false };
    } finally {
      this.maxVisits = Infinity;
    }
  }

  // The first answers in depth-first order often agree on most of the
  // grid. Sample disjoint subtrees with different, deterministic value
  // preferences. Each returned answer is distinct, even on a budget hit.
  variedSamples(cap: number, branches = 96) {
    const samples: number[][] = [];
    const preferences = new Uint16Array(this.root.length);
    const take = this.fullSymmetry ? 4 : Math.min(100, cap);
    let seed = 7505;
    for (const b of this.frontier(branches, true, 192)) {
      for (let j = 0; j < preferences.length; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        preferences[j] = seed >>> 16;
      }
      this.maxVisits = 256;
      this.visits = 0;
      this.digits?.reset();
      try {
        this.walk(b, 0, take, (s) => samples.push(this.sample(s)), preferences);
      } catch (error) {
        if (error !== exhausted) throw error;
      } finally {
        this.maxVisits = Infinity;
      }
    }
    return samples;
  }

  firstAnswer() {
    // The search asks for one more witness than its count limit.
    return this.search(0).solution;
  }

  // Renamings count as separate answers only if every label occurs.
  get permutableDigits() {
    return !this.projection && this.interchangeable && this.rules.some((r) => r.house && r.distinct)
      ? this.interchangeable
      : 0;
  }

  // If every digit can be renamed freely, each cell has the same number
  // of solutions per digit. Fix a house in order to search one of n!
  // equally large classes. Each class contributes (n-1)! copies per digit.
  // Without a complete house we can still fix a single cell.
  private symmetricCount(b: Board, cap: number, checked?: CandidateObservers["checked"]) {
    const n = size[this.interchangeable];
    // Prefer added houses such as diagonals, which also cross the rows and columns.
    const house = this.rules.findLast((r) => r.house && r.distinct && r.cells.length === n);
    let copies = 1;
    if (house) {
      for (let j = 0; j < n; j++) {
        b[house.cells[j]] = 1 << j;
        if (j > 1) copies *= j;
      }
    } else b[0] = 1;
    // On a two-symbol grid a single witness proves two solutions, but
    // a live check must still distinguish exactly two from three or more.
    const needed = checked ? Math.max(cap, Math.ceil(3 / n)) : cap;
    let first: number[] | undefined;
    const save = checked ? (solution: Board) => (first ??= this.sample(solution)) : undefined;
    const found = this.propagate(b) ? this.walk(b, 0, Math.ceil(needed / copies), save) : 0;
    const perDigit = found * copies;
    checked?.({
      count: Math.min(2, n * perDigit),
      capped: n * perDigit > 2,
      visits: this.visits,
      solution: first ?? [],
      samples: first ? [first] : [],
    });
    return Math.min(cap, perDigit);
  }

  // A complete house guarantees that all k unused digits occur. One
  // assignment then proves k! distinct solutions, including at least
  // (k-1)! for each interchangeable digit in any cell holding one.
  private orderFreeDigits(possible: Board, cap: number) {
    const free = this.interchangeable;
    const k = size[free];
    if (k < 3) return;
    let copies = 1;
    for (let j = 2; j < k; j++) copies *= j;
    if (copies < cap) return;

    // Prefer a house where the given labels already occupy the most
    // places. Keep at least one representative of every permutation
    // class by allowing the free digits to appear in increasing order.
    let house: Rule | undefined;
    let best = -1;
    for (const r of this.rules) {
      if (!r.house || !r.distinct || r.cells.length !== this.digitSize) continue;
      let score = 0;
      for (const i of r.cells) if (!(possible[i] & free)) score++;
      if (score >= best) {
        best = score;
        house = r;
      }
    }
    if (!house || possible.some((m) => !!(m & free) && (m & free) !== free)) return;
    const root = possible.slice();
    const places = house.cells.filter((i) => possible[i] & free);
    const bits: number[] = [];
    for (let m = free; m; m &= m - 1) bits.push(low(m));
    for (let pos = 0; pos < places.length; pos++) {
      // Leave room on each side for the smaller and larger free digits.
      let allowed = 0;
      for (let j = Math.max(0, pos + k - places.length); j < k && j <= pos; j++) allowed |= bits[j];
      root[places[pos]] &= allowed | ~free;
    }
    return root;
  }

  private permutedCandidates(
    possible: Board,
    cap: number,
    result: Board,
    frequency: Uint32Array,
    observers?: CandidateObservers,
  ) {
    const root = this.orderFreeDigits(possible, cap);
    if (!root) return false;
    const free = this.interchangeable;
    let first: number[] | undefined;
    const witness = (sol: Board) => {
      if (observers?.checked && !first) first = this.sample(sol);
      for (let j = 0; j < result.length; j++) {
        const add = sol[j] & free ? free : sol[j];
        if (result[j] & add) continue;
        result[j] |= add;
        for (let m = add; m; m &= m - 1) frequency[j * 16 + digit(low(m)) - 1] = cap;
      }
    };
    const found = this.propagate(root) && this.walk(root, 0, 1, witness, result);
    observers?.checked?.({
      count: found ? 2 : 0,
      capped: !!found,
      visits: this.visits,
      solution: first ?? [],
      samples: first ? [first] : [],
    });
    if (!found) return true;
    // Only the private search root has the ordering restriction. Test
    // all free digits as a group and show the original labels in previews.
    const update = () => observers?.preview?.(possible, result, frequency, result);
    update();
    const test = root.slice();
    const requested = observers?.priority ?? 0;
    const focus = Number.isInteger(requested) && requested >= 0 && requested < root.length ? requested : 0;
    for (let order = 0; order < root.length; order++) {
      const i = order === 0 ? focus : order <= focus ? order - 1 : order;
      for (let m = possible[i] & ~result[i]; m; m &= possible[i] & ~result[i]) {
        const d = low(m);
        const group = d & free ? free : d;
        test.set(root);
        test[i] &= group;
        if (!test[i] || !this.propagate(test, i) || !this.walk(test, 0, 1, witness, result)) {
          possible[i] &= ~group;
          root[i] &= ~group;
          if (!this.propagate(root, i)) throw Error("A candidate elimination contradicts a verified solution.");
        }
        update();
      }
    }
    return true;
  }

  // A wide OR can conceal a contradiction in every branch. Try the
  // ordinary search first. Only a proof of zero in every alternative
  // settles the board. Never add branch counts or publish partial answers.
  private rejectAlternatives() {
    const { puzzle, index, branches } = this.choice!;
    const quick = this.boundedSearch(0, 0, 16);
    if (quick) return !quick.capped;
    for (const branch of branches) {
      const rules = this.rules.slice();
      rules.splice(index, 1, ...branch);
      const probe = new Engine(puzzle, rules);
      probe.root.set(this.root);
      const result = probe.boundedSearch(0, 0, 4096);
      this.visits += probe.visits;
      if (!result || result.capped) return false;
    }
    return true;
  }

  // Each witness certifies one candidate in every cell. Only query still-unseen values.
  trueCandidates(cap = 1, firstCell = 0, observers?: CandidateObservers) {
    if (!Number.isInteger(cap) || cap < 1 || cap > 10000)
      throw Error("Choose a per-candidate limit from 1 to 10,000.");
    this.visits = 0;
    this.digits?.reset();
    const b = this.expand(this.root),
      result = new Uint16Array(this.answerLength);
    const frequency = new Uint32Array(this.answerLength * 16);
    if (this.prepareRoot(b, observers?.bounds) && !(this.choice && !this.choice.layouts && this.rejectAlternatives())) {
      if (this.fullSymmetry && !firstCell && this.answerLength) {
        const count = this.symmetricCount(b, cap, observers?.checked);
        if (count) {
          result.fill(this.interchangeable);
          for (let i = 0; i < this.answerLength; i++)
            frequency.fill(count, i * 16, i * 16 + size[this.interchangeable]);
        }
        return { masks: Array.from(result), frequency: Array.from(frequency) };
      }
      if (
        !this.projection &&
        this.interchangeable &&
        this.digitSize &&
        !firstCell &&
        this.permutedCandidates(b, cap, result, frequency, observers)
      )
        return { masks: Array.from(result), frequency: Array.from(frequency) };
      // With small count caps a few hundred distinct witnesses can settle
      // most digits on an open board. Keep the single-probe method for
      // high caps, interchangeable labels, and puzzles with hidden layouts.
      const ordinary =
        !this.projection &&
        (!!this.digitSize || !!this.shareCandidates) &&
        !this.interchangeable &&
        !firstCell &&
        cap <= 128;
      // Dense same-digit requirements can be solved one digit at a time.
      // Build the placement lists once for this request's propagated root.
      const cover =
        ordinary && this.digitSize && !this.sums && !this.explicitBoard
          ? digitCover(this.digitSize, b, this.schedule, this)
          : undefined;
      const preview = observers?.preview;
      const possible = preview
        ? ordinary
          ? b.subarray(0, this.answerLength)
          : b.slice(0, this.answerLength)
        : undefined;
      const settled = preview && cap > 1 ? new Uint16Array(this.answerLength) : undefined;
      const progress = () => {
        if (possible) preview!(possible, result, frequency, settled);
      };
      const seed =
        ordinary &&
        this.digitSize === 9 &&
        !this.sums &&
        cap <= 32 &&
        this.rules.some((r) => r.source?.kind === "nc");
      const share = ordinary && cap > 1;
      const complete =
        !this.projection && this.digitSize && !firstCell && cap <= 128 ? observers?.complete : undefined;
      const patterns =
        this.projection && !this.plan && cap > 1 && cap <= 128 && this.answerLength <= 1024
          ? new PatternPool(this.projection.slots, this.answerLength)
          : undefined;
      const saturated = share || patterns ? new Uint16Array(this.answerLength) : result;
      // When a probe has copied an exact count to every equivalent digit,
      // a later witness for a different representative must not add to it.
      const resolved = patterns && this.interchangeable ? new Uint16Array(this.answerLength) : undefined;
      let first: number[] | undefined;
      let pool: SolutionPool | undefined;
      let targets: CandidateTargets | undefined;
      let samples = 0;
      let checked = observers?.checked;
      const report = (found: number) => {
        checked?.({
          count: Math.min(2, found),
          capped: found > 2,
          visits: this.visits,
          solution: first ?? [],
          samples: first ? [first] : [],
        });
        checked = undefined;
      };
      const record = (sol: Board) => {
        if (share || seed || complete) {
          // High caps can reuse thousands of witnesses across probes.
          // Keep the small pool when only sharing an initial traversal.
          pool ??= new SolutionPool(this.answerLength, !share || cap <= 16 ? 1024 : cap <= 48 ? 4096 : 16384);
          if (!pool.add(sol)) return;
        }
        if (checked && !first) first = this.sample(sol);
        if (++samples === 3) {
          if (ordinary) this.digits?.markMultiple();
          report(samples);
        }
        const row = patterns?.get(sol, true);
        if (patterns && !row) return;
        for (let j = 0; j < this.answerLength; j++) {
          if (row) {
            if (row[j] & sol[j]) continue;
            row[j] |= sol[j];
            if (resolved && resolved[j] & sol[j]) continue;
          }
          result[j] |= sol[j];
          const idx = j * 16 + digit(sol[j]) - 1;
          if (frequency[idx] < cap && ++frequency[idx] === cap) {
            saturated[j] |= sol[j];
            if (settled) settled[j] |= sol[j];
          }
        }
        if (targets && samples >= 3) targets.update(samples, result, seed, observers?.priority);
        progress();
      };
      if (seed) {
        let misses = 0;
        cyclicWitnesses(
          b,
          saturated,
          (sol) => {
            if (!this.propagate(sol)) return ++misses === 64;
            record(sol);
            for (let i = 0; i < b.length; i++) if (b[i] & ~saturated[i]) return false;
            return true;
          },
          cap > 1 ? 65536 : 16384,
        );
      }
      let exhaustive: number | undefined;
      const enumerate =
        cap > 1 || this.plan || this.pickRoute || this.sums || (!firstCell && !this.fullSymmetry);
      if (samples < 3 && enumerate) {
        // Keep the shared search within the distinct solution pool. A
        // seeded nonconsecutive board starts targeting rare values early.
        // The auxiliary totals in b are never candidate targets.
        if (share && this.digitSize) targets = new CandidateTargets(b.subarray(0, this.answerLength), saturated);
        const quota = targets ? 768 : seed ? 256 : ordinary || cap > 1 ? 128 : 16;
        const budget = Math.max(this.plan ? 8 : quota, cap);
        const found = cover
          ? cover.search(b, budget + 1, record, targets)
          : this.walk(b, 0, budget + 1, record, ordinary ? saturated : undefined, targets, patterns);
        report(found);
        if (found <= budget && !targets?.switchToProbes) {
          // Capped frequencies can be complete even when some of the
          // underlying assignments were skipped. Never index those.
          if (pool && samples === found && !targets?.pruned) complete?.(pool);
          if (!this.projection || !found)
            return { masks: Array.from(result), frequency: Array.from(frequency) };
          // A representative of each distinct answer proves all counts on
          // selected groups. Other positions can still vary within an answer.
          exhaustive = found;
        }
        targets = undefined;
      }
      // A layout preview does not need a witness for every digit.
      const test = b.slice();
      const common = new Uint16Array(this.answerLength);
      const intersect = (sol: Board) => {
        if (share || patterns) record(sol);
        for (let j = 0; j < common.length; j++) common[j] &= sol[j];
      };
      const witness = (sol: Board) => {
        for (let j = 0; j < this.answerLength; j++)
          result[j] |= sol[j] & this.interchangeable ? this.interchangeable : sol[j];
      };
      // A long probe can hold up every later cell. Give the other probes
      // a chance to cover it, then revisit only the unfinished digits.
      // The last pass has no cutoff, including for impossible candidates.
      let pass = 0,
        retry = false,
        state = 10567;
      let pending: Board | undefined,
        preferences: Board | undefined;
      const countDigit = (i: number, d: number, collect: (sol: Board) => void) => {
        if (cover) return cover.search(test, cap, collect);
        if (!ordinary) return this.walk(test, 0, cap, collect, saturated, undefined, patterns);
        if (pass) {
          // A different deterministic digit order avoids repeatedly
          // exploring the same unproductive subtree on an open board.
          preferences ??= new Uint16Array(test.length);
          for (let j = 0; j < test.length; j++) {
            state = (state * 16807) % 2147483647;
            preferences[j] = state;
          }
        }
        // A single witness can settle many cap-one probes at once.
        // Double the budget for those, quadruple it for counts, then
        // finish without a limit after the 4,096-visit pass.
        const shift = cap === 1 ? pass : 2 * pass;
        if (shift <= 4) this.maxVisits = this.visits + (256 << shift);
        try {
          return this.walk(test, 0, cap, collect, preferences ?? saturated);
        } catch (error) {
          if (error !== exhausted) throw error;
          pending ??= new Uint16Array(this.answerLength);
          pending[i] |= d;
          retry = true;
          // The shared pool remembers distinct witnesses from this attempt.
          // A partial count cannot settle the digit or rule it out.
          return undefined;
        } finally {
          this.maxVisits = Infinity;
        }
      };
      const probe = (i: number, d: number, collect: (sol: Board) => void) => {
        test.set(b);
        test[i] = d;
        const valid =
          b[i] === d ||
          (this.digits ? this.digits.queue.propagate(test, i, b[i] ^ d) : this.propagate(test, i));
        const count = valid ? countDigit(i, d, collect) : 0;
        // A failed probe has exhausted this digit across the entire puzzle.
        // Propagate that proof once on this request's private root. For
        // ordinary boards we already have witnesses, so it must stay viable.
        if (count === 0 && ordinary) {
          b[i] &= ~d;
          const ok = this.digits ? this.digits.queue.propagate(b, i, d) : this.propagate(b, i);
          if (!ok) throw Error("A candidate elimination contradicts a verified solution.");
        }
        return count;
      };
      const inspect = (i: number, mask: number) => {
        for (let m = mask; m; m &= (m - 1) & b[i]) {
          const d = low(m);
          if (cap === 1 && result[i] & d) {
            frequency[i * 16 + digit(d) - 1] = 1;
            continue;
          }
          if (cap > 1) {
            // A permutation of unused digits is a bijection between their
            // solution sets. Count one representative per cell, without
            // materializing every completed board along the way.
            const equivalent = d & this.interchangeable ? this.interchangeable : d;
            // The loop increment will consume d itself.
            m &= ~equivalent | d;
            let count = frequency[i * 16 + digit(d) - 1];
            if (count < cap && count !== exhaustive) {
              common.fill(65535);
              const found = probe(i, d, intersect);
              if (found === undefined) continue;
              count = found;
              // The witnesses in one probe are distinct. A digit shared
              // by every witness also reaches the cap, even if we stopped
              // storing individual boards or cannot compare hidden layouts.
              if (count === cap)
                for (let j = i + 1; j < common.length; j++) {
                  const value = common[j];
                  if (!value) continue;
                  result[j] |= value;
                  saturated[j] |= value;
                  if (settled) settled[j] |= value;
                  frequency[j * 16 + digit(value) - 1] = cap;
                }
            }
            if (count) {
              if (resolved) resolved[i] |= equivalent;
              result[i] |= equivalent;
              for (let bits = equivalent; bits; bits &= bits - 1)
                frequency[i * 16 + digit(low(bits)) - 1] = count;
            }
            if (possible) {
              if (!count) possible[i] &= ~equivalent;
              if (settled) settled[i] |= equivalent;
              progress();
            }
            continue;
          }
          const count = probe(i, d, witness);
          if (count === undefined) continue;
          frequency[i * 16 + digit(d) - 1] = count;
          if (possible) {
            if (!(result[i] & d)) possible[i] &= ~d;
            progress();
          }
        }
      };
      // Start each pass with the setter's active cell.
      const requested = observers?.priority ?? firstCell;
      const focus =
        Number.isInteger(requested) && requested >= firstCell && requested < this.answerLength
          ? requested
          : firstCell;
      do {
        retry = false;
        for (let order = firstCell; order < this.answerLength; order++) {
          const i = order === firstCell ? focus : order <= focus ? order - 1 : order;
          if (exhaustive !== undefined && this.projection!.included[i]) continue;
          let mask = b[i];
          if (pass) {
            mask &= pending![i];
            pending![i] = 0;
          }
          if (mask) inspect(i, mask);
        }
        pass++;
      } while (retry);
    } else observers?.checked?.({ count: 0, capped: false, visits: this.visits, solution: [], samples: [] });
    return { masks: Array.from(result), frequency: Array.from(frequency) };
  }

  // Uniformly sample a branch at each decision. A completed leaf contributes
  // the reciprocal of its selection probability, a dead end contributes zero.
  estimate(trials = 512, random = Math.random) {
    let total = 0,
      hits = 0;
    const root = this.expand(this.root);
    if (!this.propagate(root)) return { estimate: 0, hits, trials };
    const b = root.slice();
    for (let t = 0; t < trials; t++) {
      b.set(root);
      let weight = 1;
      for (;;) {
        const region = (!this.projection || this.projection.regions) && this.plan?.choices(b, this.probe);
        if (region) {
          const n = region.options.length;
          if (!n) break;
          weight *= n;
          this.plan!.place(b, region.label, region.options[Math.floor(random() * n)]);
          if (!this.propagate(b)) break;
          continue;
        }
        const i = this.projection ? this.publicBranch(b) : this.branch(b);
        if (i < 0) {
          if (this.projection && !this.walkJoint(b, 0, 1)) break;
          total += weight;
          hits++;
          break;
        }
        let m = b[i],
          skip = Math.floor(random() * size[m]);
        weight *= size[m];
        while (skip--) m &= m - 1;
        b[i] = low(m);
        if (!this.propagate(b, i)) break;
      }
    }
    return { estimate: total / trials, hits, trials };
  }
}
