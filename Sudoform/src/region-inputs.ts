import type { Puzzle } from "./model.js";
import { unplaced } from "./chaos.js";
import { afterExterior } from "./route.js";
import type { Board, Rule } from "./rules.js";

export interface RelationInput {
  first: number;
  other: number;
  border: boolean;
}

// Binary readings use 1 for yes and 2 for no, like visits and shading.
// A placed region is always complete. No unplaced cell can join it.
function relation(p: Puzzle, r: RelationInput, b: ArrayLike<number>, offset: number, answer = false) {
  if (r.first === r.other) return r.border ? 2 : 1;
  const x = p.chaos ? b[offset + r.first] : p.regions[r.first];
  const y = p.chaos ? b[offset + r.other] : p.regions[r.other];
  if (p.chaos && !answer && ((x === unplaced && y === unplaced) || x === undefined || y === undefined))
    return 3;
  return (x === y) !== r.border ? 1 : 2;
}

export function regionInputs(p: Puzzle, source: Rule, refs: RelationInput[], ids: number[]): Rule {
  const offset = afterExterior(p);
  const vars = ids.filter((i) => i < offset);
  const cells = new Set(vars);
  if (p.chaos)
    for (const r of refs) {
      cells.add(offset + r.first);
      cells.add(offset + r.other);
    }
  const scratch = new Uint16Array(offset + refs.length);
  return {
    cells: [...cells],
    filter(b: Board) {
      for (let i = 0; i < vars.length; i++) scratch[vars[i]] = b[vars[i]];
      for (let j = 0; j < refs.length; j++) scratch[offset + j] = relation(p, refs[j], b, offset);
      if (!source.filter(scratch)) return false;
      for (let i = 0; i < vars.length; i++) b[vars[i]] = scratch[vars[i]];
      return true;
    },
  };
}

export function answerReadings(p: Puzzle, vars: number[][], refs: RelationInput[], answer: number[]) {
  const offset = afterExterior(p);
  return vars.map((group) =>
    group.map((i) =>
      i < offset || !refs.length ? answer[i] : relation(p, refs[i - offset], answer, offset, true),
    ),
  );
}

// A scratch test is independent of the puzzle's region layout, but
// equality still has to be transitive across all inputs in the test.
export function checkRelations(p: Puzzle, b: Board, refs: RelationInput[]) {
  if (!refs.length) return;
  const roots = Array.from({ length: p.n * p.n }, (_, i) => i);
  const root = (i: number) => {
    while (i !== roots[i]) i = roots[i];
    return i;
  };
  const base = afterExterior(p);
  const apart = new Set<number>();
  const key = (x: number, y: number) => Math.min(x, y) * roots.length + Math.max(x, y);
  refs.forEach((r, i) => {
    if (b[base + i] === (r.border ? 2 : 1)) roots[root(r.first)] = root(r.other);
  });
  refs.forEach((r, i) => {
    if (b[base + i] === (r.border ? 1 : 2)) apart.add(key(root(r.first), root(r.other)));
  });
  refs.forEach((r, i) => {
    const x = root(r.first),
      y = root(r.other);
    const allowed = x === y ? (r.border ? 2 : 1) : apart.has(key(x, y)) ? (r.border ? 1 : 2) : 3;
    if (!(b[base + i] &= allowed))
      throw Error("Those region readings put the same cells both together and apart.");
  });
}
