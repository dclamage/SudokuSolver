import { groupedProblem, type VariableGroup } from "./answer-groups.js";
import { checkDigitBindings, initialMask, leaves, type Puzzle } from "./model.js";
import { cageSchedule } from "./cage-support.js";
import { compile, type Rule } from "./rules.js";

// These rules consume an ordered sequence of values. Positions beyond the
// grid have no implicit neighbors, columns, box membership or artwork.
const sequences = new Set([
  "unique",
  "values",
  "machine",
  "custom",
  "linked",
  "sum",
  "killer",
  "arrow",
  "double",
  "segmentSum",
  "palindrome",
  "zipper",
  "thermo",
  "slow",
  "whispers",
  "entropy",
  "modular",
  "renban",
  "between",
  "even",
  "odd",
]);

export function namedDigits(p: Puzzle, groups: readonly VariableGroup[], additional: Rule[] = []) {
  const n = p.n,
    cells = n * n;
  const extra = groups.reduce((k, g) => k + g.length, 0);
  checkDigitBindings(p, extra);
  for (const e of leaves(p.elements)) {
    if (!e.cells.some((i) => i >= cells)) continue;
    if (e.recipe?.type === "groups" && e.recipe.calc === "sum" && ["infer", "dots"].includes(e.recipe.split))
      continue;
    if (
      !sequences.has(e.kind) ||
      (e.linked &&
        (/\b(box|connected)\b/.test(e.linked.checks) || e.linked.inputs.some((a) => a.read !== "digit")))
    )
      throw Error("This rule needs physical cells · " + e.kind);
  }
  if (groups.some((g) => !Number.isSafeInteger(g.length) || g.length < 1))
    throw Error("Choose at least one position in each digit group.");
  const full = (1 << n) - 1;
  const main = {
    id: "grid",
    role: "answer" as const,
    domains: Uint16Array.from({ length: cells }, (_, i) => initialMask(p, i)),
  };
  const problem = groupedProblem(
    [
      main,
      ...groups.map((g) => ({
        id: g.id,
        role: g.role,
        domains: new Uint16Array(g.length).fill(full),
      })),
    ],
    () => cageSchedule(p, compile(p).concat(additional), cells + extra),
  );
  return { ...problem, digitGrid: n, symbols: n };
}
