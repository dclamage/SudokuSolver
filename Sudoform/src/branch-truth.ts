import { acceptsCount, branchLabel, type Join } from "./blocks.js";
import { enabled, groupCells, nameOf, type ElementSpec, type Puzzle } from "./model.js";

type Group = NonNullable<ElementSpec["group"]>;

// Every child casts one vote, including a complete nested group. A fixed
// vote changes the interval of reachable counts, even under negation.
export function reduceVotes<T>(join: Join, votes: (T | boolean)[]) {
  let fixed = 0;
  const children: T[] = [];
  for (const vote of votes) {
    if (typeof vote === "boolean") fixed += +vote;
    else children.push(vote);
  }
  const first = acceptsCount(join, fixed, votes.length);
  let constant = true;
  for (let k = 1; k <= children.length; k++) {
    if (acceptsCount(join, fixed + k, votes.length) !== first) {
      constant = false;
      break;
    }
  }
  if (constant) return first;
  if (fixed && join.join === "one") return { join: "none" as const, children };
  if (fixed && join.join === "count") return { ...join, threshold: (join.threshold ?? 1) - fixed, children };
  return { ...join, children };
}

// Only use facts intrinsic to the rule and the fixed board geometry.
// Givens, private intentions and the other branches can change independently.
function fixedLeaf(p: Puzzle, e: ElementSpec, houses: boolean) {
  const { cells, kind } = e;
  if (kind === "regionSum" && !p.chaos) {
    const same = cells.every((i) => p.regions[i] === p.regions[cells[0]]);
    if (same) return { passes: !e.crossRegions, reason: "the line stays in one region" };
    if (houses && cells.length === 2) {
      const [i, j] = cells;
      const units = enabled(p);
      if (units.rows && Math.floor(i / p.n) === Math.floor(j / p.n))
        return { passes: false, reason: "the two visits would need equal digits in one row" };
      if (units.columns && i % p.n === j % p.n)
        return { passes: false, reason: "the two visits would need equal digits in one column" };
    }
  }
  if (kind === "values" && e.numbers?.length === p.n)
    return { passes: true, reason: "every digit is allowed" };
  if (kind === "unique" && cells.length === 1)
    return { passes: true, reason: "one cell cannot contain a repeat" };
  if (["unique", "renban", "thermo", "killer"].includes(kind) && cells.length > p.n)
    return { passes: false, reason: "there are too few distinct digits" };
  if (kind === "sum" || kind === "killer") {
    const length = cells.length;
    const adjustment = kind === "killer" ? (length * (length - 1)) / 2 : 0;
    const min = length + adjustment,
      max = length * p.n - adjustment;
    if (e.value! < min || e.value! > max)
      return { passes: false, reason: `the total must be between ${min} and ${max}` };
  }
}

// Return a separate compilation view. The editor retains every authored
// branch, its art, and its place in the combination report.
export function reduceGroup(p: Puzzle, group: Group, houses: boolean, notes?: string[]): Group | boolean {
  let changed = false;
  const votes = group.children.map((child): ElementSpec | boolean => {
    if (child.group) {
      const result = reduceGroup(p, child.group, houses, notes);
      if (result === child.group) return child;
      changed = true;
      if (typeof result === "boolean") return result;
      return { ...child, cells: groupCells(result.children), group: result };
    }
    const fixed = fixedLeaf(p, child, houses);
    if (!fixed) return child;
    changed = true;
    if (notes)
      notes.push(
        `${nameOf(child)} ${fixed.passes ? "always passes" : "can’t pass"} because ${fixed.reason}.`,
      );
    return fixed.passes;
  });
  if (!changed && group.join !== "count") return group;
  return reduceVotes<ElementSpec>(group, votes);
}

export function groupNotice(p: Puzzle, group: Group) {
  const notes: string[] = [];
  const result = reduceGroup(p, group, true, notes);
  if (typeof result === "boolean")
    notes.unshift(result ? "This group allows every answer." : "No answer can satisfy this group.");
  else if (result.children.length < group.children.length) {
    const remaining = result.children.length;
    const subject = remaining === 1 ? nameOf(result.children[0]) : "Each remaining branch";
    if (result.join === "none") notes.push(`${subject} must fail.`);
    else if (result.join === "all" || (result.join !== "count" && remaining === 1))
      notes.push(`${subject} must pass.`);
    else if (result.join === "count")
      notes.push(`${branchLabel(result)} across the remaining ${remaining === 1 ? "branch" : "branches"}.`);
  }
  return [...new Set(notes)].slice(0, 3).join(" ");
}
