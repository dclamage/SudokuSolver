import { prepareClasses, prepareConnectedClasses, preparePairClasses } from "./class-table.js";
import { prepareHouseMachines } from "./house-machines.js";
import { machineSearch } from "./machine-search.js";
import type { ElementSpec } from "./model.js";
import { DigitQueue } from "./digit-queue.js";
import { bit, digit, low, size, type Board, type Rule } from "./rules.js";

// In a clue such as "position A or position B contains a 5", the digit
// is common to both branches even though its position is undecided.
function requiredDigits(e: ElementSpec): number {
  if (e.kind === "values") return e.numbers!.length === 1 ? bit(e.numbers![0]) : 0;
  const group = e.group;
  if (!group || (group.join !== "any" && group.join !== "all")) return 0;
  if (group.join === "all") {
    let any = 0;
    for (const child of group.children) any |= requiredDigits(child);
    return any;
  }
  let common = 65535;
  for (const child of group.children) {
    common &= requiredDigits(child);
    if (!common) break;
  }
  return common;
}

// "If this cell is D, require X" is an OR with a branch allowing
// everything but D. When most choices use the same trigger, placing that
// digit settles many branches without committing to the other values.
function triggerDigit(n: number, rules: Rule[]) {
  let choices = 0;
  let votes: Uint32Array | undefined;
  for (const { source } of rules) {
    if (source?.kind !== "group" || source.group?.join !== "any") continue;
    choices++;
    let triggers = requiredDigits(source);
    for (const e of source.group.children) {
      if (e.kind !== "values" || e.cells.length !== 1 || e.numbers!.length !== n - 1) continue;
      let omitted = (1 << n) - 1;
      for (const d of e.numbers!) omitted &= ~bit(d);
      if (size[omitted] === 1) triggers |= omitted;
    }
    if (!triggers) continue;
    votes ??= new Uint32Array(n + 1);
    for (; triggers; triggers &= triggers - 1) votes[digit(low(triggers))]++;
  }
  if (!votes) return 0;
  let best = 0;
  for (let d = 1; d <= n; d++) if (votes[d] > votes[best]) best = d;
  return votes[best] >= n && 2 * votes[best] > choices ? bit(best) : 0;
}

// Count each face a shading decision touches, including the perimeter.
// Charging every cell for the full connected area would bury digit clues.
// Count an OR by its authored inputs, since rewriting a sum in terms of
// the other cells of its house can give unrelated cells high priority.
function rankShadedChoices(weights: Uint32Array, rules: Rule[]) {
  weights.fill(0);
  for (const rule of rules) {
    const width = rule.shadeWidth;
    const cells = rule.source?.group?.join === "any" ? rule.source.cells : rule.cells;
    if (width) {
      const height = cells.length / width;
      const perimeter = 2 * (width + height - 2);
      for (let j = 0; j < cells.length; j++) {
        const x = j % width;
        const columns = x === 0 || x === width - 1 ? 1 : 2;
        const rows = j < width || j >= cells.length - width ? 1 : 2;
        const faces = columns * rows;
        weights[cells[j]] += 4 * faces + (faces < 4 ? perimeter : 0);
      }
    } else if (cells.length > 1) {
      for (const i of cells) weights[i] += cells.length;
    }
  }
}

// Search-only choices for a digit board. Scores affect traversal order,
// never the set of allowed assignments or a worker's public partition.
export class DigitSearch {
  private readonly weights: Uint32Array;
  private readonly initial: Uint32Array;
  private readonly equalStart: boolean;
  private readonly houses: number[][] = [];
  private readonly trigger: number;
  private readonly pivots: Rule["pivots"];
  private readonly classes?: ReturnType<typeof prepareClasses>;
  private readonly pairClasses?: { active: boolean };
  readonly extraDepth: number;
  private readonly connection?: { active: boolean };
  private readonly denseNegatives: boolean;
  private readonly shadedChoices: boolean;
  private conflicts?: Uint32Array;
  private readonly delayedConflicts?: Uint32Array;
  private multiple = false;
  private frequent = 0;
  private bonus = 0;
  private failures = 0;
  split = 0;

  readonly queue: DigitQueue;
  constructor(n: number, length: number, rules: Rule[], root?: Board) {
    // Preserve specialized house and counter rules. Only replace the
    // transition filter on deterministic paths left after those rewrites.
    let search = machineSearch(n, rules);
    if (n <= 9 && search !== rules) {
      this.classes = prepareClasses(n, search);
      prepareHouseMachines(n, search);
    }
    const connection = !this.classes && prepareConnectedClasses(n, rules);
    if (connection) {
      this.classes = this.connection = connection.plan;
      search = search.concat(connection.quotas);
    }
    if (!this.classes) {
      const pairs = preparePairClasses(n, search);
      if (pairs) {
        this.classes = this.pairClasses = pairs.plan;
        search = search.concat(pairs.quotas);
      }
    }
    this.extraDepth = this.classes ? this.classes.cells.length * (this.classes.k - 1) : 0;
    this.queue = new DigitQueue(n, length, search);
    this.trigger = triggerDigit(n, rules);
    this.pivots = rules.find((r) => r.pivots?.length)?.pivots;
    this.weights = new Uint32Array(length).fill(1);
    let triples = 0,
      layouts = 0,
      variableSums = 0,
      shadingCells = 0;
    let selectors: Set<number> | undefined;
    for (const rule of rules) {
      if (rule.equalitySelector !== undefined) (selectors ??= new Set()).add(rule.equalitySelector);
      if (rule.cells.length === 3 && rule.source?.kind === "machine" && !rule.segment) triples++;
      if (rule.variableSum) variableSums++;
      if (rule.alternatives?.layouts) layouts++;
      if (rule.shadeWidth) shadingCells += rule.cells.length;
      if (rule.house) this.houses.push(rule.cells);
      else for (const i of rule.decisionCells ?? rule.cells) this.weights[i]++;
    }
    // Local switches can have hundreds of short overlapping rules. Keep
    // their ordinary degree ordering. For sparse choices spanning a whole
    // line on both layers, the footprint of each choice matters more.
    const linkedShading = shadingCells > 0 && layouts >= n;
    this.shadedChoices = linkedShading;
    if (shadingCells && !linkedShading) {
      let choices = 0, widest = 0;
      for (const { source } of rules) {
        if (source?.group?.join !== "any") continue;
        choices++;
        widest = Math.max(widest, source.cells.length);
      }
      this.shadedChoices = choices <= shadingCells && widest >= 2 * n;
    }
    // Hundreds of linked triples often share the same few control
    // symbols. Learn which symbol causes failures across different cells.
    // Keep the ordinary degree ordering if a hub already participates
    // in more constraints than there are symbols.
    if (linkedShading || variableSums >= 4 || (n > 9 && triples >= length && this.weights.every((w) => w <= n))) {
      this.conflicts = new Uint32Array(n);
      // Once a house has an anchor, prefer cells shared by longer rules
      // (including the houses) over equally frequent control symbols.
      if (
        !this.shadedChoices &&
        !variableSums &&
        root &&
        this.houses.some((cells) => cells.some((i) => size[root[i]] === 1))
      ) {
        this.weights.fill(0);
        for (const { cells } of rules) for (const i of cells) this.weights[i] += cells.length;
      }
    }
    if (this.shadedChoices) rankShadedChoices(this.weights, rules);
    if (rules.some((r) => r.colorLayer)) {
      const degree = new Uint16Array(length);
      for (const cells of this.houses) for (const i of cells) degree[i]++;
      const separate = rules.some(
        (r) => r.connection || (r.source?.kind === "sum" && r.cells.every((i) => !degree[i])),
      );
      if (!this.houses.length || separate) {
        // When another graph or a sum constrains a separate layer,
        // estimate a color decision by its four incident faces
        // of four cells each, rather than charging for the entire graph.
        this.conflicts = new Uint32Array(n);
        this.weights.fill(0);
        for (const r of rules) {
          if (r.connection || r.cells.length < 2) continue;
          const weight = r.colorLayer ? 4 * 4 : r.cells.length;
          for (const i of r.cells) this.weights[i] += weight;
        }
      } else {
        // Avoid enumerating the binary layer before using any clues
        // from digits shared by several complete houses.
        for (let i = 0; i < length; i++) this.weights[i] *= 1 + degree[i];
      }
    }
    this.denseNegatives = this.queue.initialPriorities(this.weights, this.houses);
    this.initial = this.weights.slice();
    // A mark and its digit share one decision. Start with domain sizes
    // so the short counters do not dominate. Blend rule degrees back
    // in as failure scores decay, just as for a regular grid.
    this.equalStart = rules.some(
      (r) => r.markedDigits && size[r.markedDigits] >= 4 && r.cells.length >= 2 * n,
    );
    if (this.equalStart) this.weights.fill(1);
    // Many independent equality switches can hide a hard search behind
    // a few shared labels. Keep ordinary ordering for easy placements.
    if (
      selectors && selectors.size >= n && !this.conflicts &&
      !this.shadedChoices && !this.equalStart && !this.trigger
    )
      this.delayedConflicts = new Uint32Array(n);
  }

  reset() {
    if (this.equalStart) this.weights.fill(1);
    else this.weights.set(this.initial);
    this.failures = 0;
    this.multiple = false;
    this.conflicts?.fill(0);
    if (this.delayedConflicts) this.conflicts = undefined;
    this.frequent = this.bonus = 0;
    if (this.connection) this.connection.active = false;
    if (this.pairClasses) this.pairClasses.active = false;
  }

  // After the first few answers, favor covering unseen candidates.
  markMultiple() {
    if (this.delayedConflicts && this.conflicts) {
      this.conflicts.fill(0);
      this.conflicts = undefined;
      this.weights.set(this.initial);
      this.failures = this.frequent = this.bonus = 0;
    }
    this.multiple = true;
    if (this.pairClasses) this.pairClasses.active = true;
  }

  failed(i: number, seekingCandidates = false, guess = 0) {
    if (this.failures === 1024 && this.delayedConflicts && !this.multiple) {
      this.conflicts = this.delayedConflicts;
      this.weights.set(this.initial);
    }
    // Credit only an actual placement, never the whole complement of a
    // binary choice. Propagation may already have emptied the trial cell.
    const conflicts = !this.multiple && this.conflicts;
    if (conflicts && size[guess] === 1) {
      conflicts[digit(guess) - 1]++;
      let max = 0,
        min = Infinity,
        best = 0;
      for (let d = 0; d < conflicts.length; d++) {
        const count = conflicts[d];
        if (count > max) {
          max = count;
          best = d;
        }
        if (count && count < min) min = count;
      }
      this.frequent = max >= conflicts.length && max > min * 1.5 ? 1 << best : 0;
      this.bonus = max / 5;
    }
    // Keep the conflict history long enough to outgrow the scope of
    // large layout rules. Candidate probes still adapt to each target.
    if (conflicts || (this.denseNegatives && !seekingCandidates)) {
      this.weights[i]++;
      if (++this.failures % 16384 === 0) {
        for (let j = 0; j < this.weights.length; j++) this.weights[j] >>>= 1;
        if (conflicts) for (let d = 0; d < conflicts.length; d++) conflicts[d] >>>= 2;
      }
      return;
    }
    this.weights[i] += 2;
    // Candidate probes change the fixed digit frequently. A hot spot in
    // one subtree is less predictive by the time the next probe starts.
    // A shading decision selects rules for many digits. Keep its history
    // across probes even when the targeted digit changes.
    if (++this.failures % (seekingCandidates && !this.shadedChoices ? 16 : 256) === 0) {
      // On open drafts, branch on membership before trying permutations
      // of digits. Switching earlier slows down nearly finished puzzles.
      if (this.connection && this.failures === 1024) this.connection.active = true;
      for (let j = 0; j < this.weights.length; j++)
        this.weights[j] = (this.weights[j] + this.initial[j]) >>> 1;
    }
  }

  // Try the highest-weight cell in the house with the fewest remaining
  // locations. A binary split explores the trigger and its complement.
  private pickTrigger(b: Board) {
    let best = -1,
      score = 0,
      homes = 17;
    for (let h = 0; h < this.houses.length; h++) {
      const cells = this.houses[h];
      let count = 0,
        weight = 0,
        pick = -1;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j];
        if (!(b[i] & this.trigger) || b[i] === this.trigger) continue;
        count++;
        if (this.weights[i] > weight) {
          pick = i;
          weight = this.weights[i];
        }
      }
      if (pick >= 0 && (count < homes || (count === homes && weight > score))) {
        best = pick;
        score = weight;
        homes = count;
      }
    }
    return best;
  }

  private pickConflict(b: Board) {
    let best = -1,
      score = -1;
    for (let i = 0; i < b.length; i++) {
      const count = size[b[i]];
      if (count < 2) continue;
      const s = (this.weights[i] + (b[i] & this.frequent ? this.bonus : 0)) / count;
      if (s > score) {
        score = s;
        best = i;
      }
    }
    this.split = best < 0 ? 0 : low(b[best]);
    return best;
  }

  pick(b: Board) {
    if (this.conflicts && !this.multiple) return this.pickConflict(b);
    // Decide whether a conditional pattern can still use its forced
    // digit. The other branch explores every remaining digit together.
    if (this.pivots) {
      for (let j = 0; j < this.pivots.length; j++) {
        const { cell, mask } = this.pivots[j];
        const part = b[cell] & mask;
        if (part && b[cell] !== part) {
          this.split = part;
          return cell;
        }
      }
    }
    // A measured delay keeps the ordinary ordering on easy edits.
    if (this.trigger && this.failures >= 1024) {
      const i = this.pickTrigger(b);
      if (i >= 0) {
        this.split = this.trigger;
        return i;
      }
    }
    let best = -1,
      score = 0,
      count = 17;
    if (
      this.classes &&
      this.failures >= 64 &&
      this.connection?.active !== false &&
      this.pairClasses?.active !== false
    ) {
      const { cells, compact, expand } = this.classes;
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          n = size[compact[b[i]]];
        if (n <= 1) continue;
        const s = this.weights[i];
        if (s * count > score * n || (s * count === score * n && n < count)) {
          best = i;
          score = s;
          count = n;
        }
      }
      if (best >= 0) {
        this.split = b[best] & expand[low(compact[b[best]])];
        return best;
      }
    }
    for (let i = 0; i < b.length; i++) {
      const n = size[b[i]];
      if (n <= 1) continue;
      const s = this.weights[i];
      if (s * count > score * n || (s * count === score * n && n < count)) {
        best = i;
        score = s;
        count = n;
      }
    }
    this.split = 0;
    if (best < 0 || count <= 2) return best;
    // A digit with two homes gives a binary choice. Rank pairs by
    // their combined weight and stay with a single cell if its score
    // per option is much higher.
    let quality = 0;
    for (let h = 0; h < this.houses.length; h++) {
      const cells = this.houses[h];
      let once = 0,
        twice = 0,
        thrice = 0;
      for (let j = 0; j < cells.length; j++) {
        const m = b[cells[j]];
        thrice |= twice & m;
        twice |= once & m;
        once |= m;
      }
      for (let mask = twice & ~thrice; mask; mask &= mask - 1) {
        const d = low(mask);
        let first = -1;
        for (let j = 0; j < cells.length; j++) {
          const i = cells[j];
          if (!(b[i] & d)) continue;
          if (first < 0) {
            first = i;
            continue;
          }
          const weight = this.weights[first] + this.weights[i];
          if (weight > quality && weight * count >= 3 * score) {
            quality = weight;
            best = this.weights[first] >= this.weights[i] ? first : i;
            this.split = d;
          }
          break;
        }
      }
    }
    return best;
  }
}
