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
  "tomtom",
  "rellik",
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
  "lockout",
  "lunchbox",
  "even",
  "odd",
]);

// A layer used only as local digit/label pairs should not give every
// two-state label more weight than its corresponding digit. A separate
// connectivity rule, count, or whole line can make the labels useful
// decisions in their own right. Keep the normal priorities in that case.
function pairedLabels(n: number, groups: readonly VariableGroup[], rules: Rule[], total: number) {
  const grid = n * n;
  if (n > 9 || !groups.some((g) => g.length === grid)) return rules;
  const start = new Uint32Array(total);
  let next = grid;
  for (const group of groups) {
    if (group.length === grid) start.fill(next, next, next + grid);
    next += group.length;
  }
  const used = new Set<number>(),
    independent = new Set<number>();
  for (const r of rules) {
    const c = r.cells;
    if (c.length < 2) continue;
    const offset = start[c[1]];
    if (
      offset &&
      r.source?.kind === "machine" &&
      c.length >= 4 &&
      c.length < 2 * n &&
      c.length % 2 === 0 &&
      c.every((i, j) => (j % 2 ? i === c[j - 1] + offset : i < grid))
    ) {
      used.add(offset);
    } else {
      for (const i of c) if (start[i]) independent.add(start[i]);
    }
  }
  for (const offset of independent) used.delete(offset);
  if (!used.size) return rules;
  return rules.map((r) =>
    r.cells.some((i) => used.has(start[i]))
      ? { ...r, decisionCells: (r.decisionCells ?? r.cells).filter((i) => !used.has(start[i])) }
      : r,
  );
}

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
    () => {
      const rules = cageSchedule(p, compile(p).concat(additional), cells + extra);
      return pairedLabels(n, groups, rules, cells + extra);
    },
  );
  return { ...problem, digitGrid: n, symbols: n };
}
