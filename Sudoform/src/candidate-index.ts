import type { Engine, Search } from "./engine.js";
import { initialMask, type Puzzle } from "./model.js";
import { compileElement, digit, type Board } from "./rules.js";
import type { SolutionPool } from "./solution-pool.js";

// Adding some marks can relax existing rules. For example, a new dot can
// exempt its edge from a negative constraint. Only combine added clues when
// all the rules are independent of which other marks are present.
const independent = new Set([
  "thermo",
  "arrow",
  "killer",
  "tomtom",
  "rellik",
  "sum",
  "little",
  "renban",
  "unique",
  "whispers",
  "lockout",
  "lunchbox",
  "palindrome",
  "dot",
  "xv",
  "values",
  "clone",
  "ratio",
  "difference",
  "knight",
  "king",
  "nc",
  "diag",
  "antiDiag",
  "disjoint",
]);

function settingsKey(p: Puzzle) {
  return JSON.stringify({ ...p, givens: undefined, givenMarks: undefined, elements: undefined });
}

// Save one fully enumerated solution set or one completed candidate grid.
// With only candidate masks, a tighter edit can keep the eliminations but
// still needs fresh witnesses and counts for every remaining digit.
export class CandidateIndex {
  private readonly settings: string;
  private readonly clues: string[];
  private readonly domains: Board;

  constructor(
    p: Puzzle,
    private readonly answers: SolutionPool | number[],
  ) {
    this.settings = settingsKey(p);
    this.clues = p.elements.map((e) => JSON.stringify(e));
    // Compare edits against the submitted givens, before any eliminations
    // inherited from earlier searches.
    this.domains = Uint16Array.from(p.givens, (_, i) => initialMask(p, i));
  }

  // Use a fresh worker-owned engine. A full match answers immediately.
  // Otherwise search from its (possibly narrowed) starting domains.
  restrict(p: Puzzle, engine: Engine, cap: number) {
    if (!Number.isInteger(cap) || cap < 1 || cap > 10000) return;
    if (this.domains.length !== engine.root.length || this.clues.length > p.elements.length) return;
    for (let i = 0; i < engine.root.length; i++) if (engine.root[i] & ~this.domains[i]) return;
    if (this.settings !== settingsKey(p)) return;
    for (let i = 0; i < this.clues.length; i++) if (this.clues[i] !== JSON.stringify(p.elements[i])) return;
    const added = p.elements.slice(this.clues.length);
    if (added.length && !p.elements.every((e) => independent.has(e.kind))) return;
    if (Array.isArray(this.answers)) {
      for (let i = 0; i < this.answers.length; i++) engine.root[i] &= this.answers[i];
      return;
    }
    const rules = added.flatMap((e) => compileElement(p, e, true));
    const masks = new Array<number>(engine.root.length).fill(0);
    const frequency = new Array<number>(engine.root.length * 16).fill(0);
    let count = 0;
    let first: number[] = [];
    this.answers.forEachMatch(engine.root, (b) => {
      for (let i = 0; i < rules.length; i++) if (!rules[i].filter(b)) return;
      if (!count) first = Array.from(b, digit);
      count++;
      for (let i = 0; i < b.length; i++) {
        masks[i] |= b[i];
        const slot = i * 16 + digit(b[i]) - 1;
        if (frequency[slot] < cap) frequency[slot]++;
      }
    });
    const result: Search = {
      count: Math.min(2, count),
      capped: count > 2,
      solution: first,
      samples: count ? [first] : [],
      visits: 0,
    };
    return { masks, frequency, result };
  }
}
