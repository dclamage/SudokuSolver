import { countMarks } from "./puzzle-types.js";
import { tipFor, type CountMove } from "./count-logic.js";
import { countSteps } from "./hybrid-logic.js";
import { runSteps, type RunMove } from "./run-logic.js";
import { shadeSteps } from "./shade-logic.js";
import type { Field } from "./fields.js";
import type { Puzzle } from "./model.js";

export function hasLayoutHints(f?: Field): f is Extract<Field, { kind: "template" | "streams" | "yin" }> {
  return f?.kind === "template" || f?.kind === "streams" || f?.kind === "yin";
}

// Derive every displayed option afresh, including after a branch change.
// Playtest and rehearsal deliberately use the same ordering and support.
export function layoutMoves(q: Puzzle): RunMove[] {
  const { n, field: f } = q;
  if (!hasLayoutHints(f)) return [];
  if (f.kind === "streams") return runSteps(n, f);
  if (f.kind === "yin") return shadeSteps(n, f.clues, f.connected, f.noSquare);
  const moves = countSteps(q);
  return moves.concat(shadeSteps(n, countMarks(n, f), f.definition.connected, f.definition.noSquare));
}

export class LayoutRehearsal {
  readonly draft: Puzzle;
  private readonly history: { marks: number[]; digits: number[] }[] = [];
  constructor(q: Puzzle) {
    if (!hasLayoutHints(q.field)) throw Error("Choose a layout with hints.");
    // Preserve the puzzle and playtest. Only explicit Save nudge actions
    // write to the original. Rewinding must retain any newly saved nudges.
    this.draft = structuredClone(q);
  }
  get depth() {
    return this.history.length;
  }
  back(start = false) {
    if (!this.depth) return;
    const prev = this.history[start ? 0 : this.depth - 1];
    this.history.length = start ? 0 : this.depth - 1;
    this.draft.field!.clues = prev.marks;
    this.draft.givens = prev.digits;
  }
  advance(move: CountMove) {
    const q = this.draft;
    const f = q.field!;
    const { dark, light, place } = move;
    if (
      place
        ? q.givens[place.cell] !== 0
        : (!dark.length && !light.length) || [...dark, ...light].some((i) => f.clues[i] !== 0)
    )
      throw Error("This step no longer applies.");
    this.history.push({ marks: f.clues.slice(), digits: q.givens.slice() });
    if (place) q.givens[place.cell] = place.digit;
    else {
      for (const i of dark) f.clues[i] = 1;
      for (const i of light) f.clues[i] = 2;
    }
  }
  // Skip only matching nudges attached to currently proven steps.
  // Each application fills at least one cell. Long paths yield to the UI.
  follow(limit = 16) {
    const f = this.draft.field;
    if (!hasLayoutHints(f)) return false;
    for (let i = 0; i < limit; i++) {
      const next = layoutMoves(this.draft).find((m) => tipFor(f, m));
      if (!next) return false;
      this.advance(next);
    }
    return true;
  }
}
