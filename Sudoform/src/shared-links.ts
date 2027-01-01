import { parameterGroups } from "./link-parameters.js";
import { linkProgram } from "./linked.js";
import { followsRegions } from "./chaos.js";
import { matching } from "./matching.js";
import { enabled, range, type Puzzle, type ElementSpec } from "./model.js";
import type { Rule } from "./rules.js";

type Group = ReturnType<typeof parameterGroups>[number];

// Join by a tuple of all shared values. Intersecting one value at a time
// could accept an inconsistent cycle such as x=y, y=z and z!=x.
function jointRule(p: Puzzle, { members, domains, size }: Group): Rule {
  const cells = new Set<number>();
  const names = domains.map((d) => d.name).join(", ");
  const source: ElementSpec = {
    ...members[0],
    cells: [...new Set(members.flatMap((e) => e.cells))],
    label: "Shared " + names,
    description: `All ${members.length} clues must agree on the shared values (${names}).`,
  };
  if (!size) return { cells: [], source, filter: () => false };
  const possible = new Uint8Array(size);
  const parts = members.map((e) => {
    const program = linkProgram(p, e, true);
    for (const i of program.rule.cells) cells.add(i);
    const { keys, names, alive, collect, prune } = program.phases();
    // Map local keys and joint assignments into the same dense slots.
    // Slot zero marks local keys outside another clue's range. Local
    // parameters can map many keys to a single slot.
    let width = 1,
      stride = 1;
    const local = new Uint16Array(keys.length).fill(1);
    const global = new Uint16Array(size).fill(1);
    for (const d of domains) {
      const span = d.hi - d.lo + 1;
      if (d.members.includes(e)) {
        const col = names.indexOf(d.name);
        for (let i = 0; i < keys.length; i++) {
          const value = keys[i][col] - d.lo;
          if (value < 0 || value >= span) local[i] = 0;
          else if (local[i]) local[i] += value * width;
        }
        for (let i = 0; i < size; i++) global[i] += (Math.floor(i / stride) % span) * width;
        width *= span;
      }
      stride *= span;
    }
    const supported = new Uint8Array(width + 1);
    return { alive, collect, prune, local, global, supported };
  });
  const allowed = new Uint8Array(size).fill(1);
  const { n } = p;
  const h = enabled(p);
  // A shared value can keep a digit out of too many cells for a row-column
  // matching. Check this once, using only unconditional structural facts.
  // Projecting every value is useful for repeated dots and two-cell cages.
  if (
    cells.size >= n &&
    h.rows &&
    h.columns &&
    size * parts.reduce((a, e) => a + e.local.length, 0) <= 65536 &&
    members.every((e) => e.cells.length <= 2 && e.linked!.inputs.every((input) => input.read === "digit"))
  ) {
    const blank = new Uint16Array(n * n).fill((1 << n) - 1);
    const valid = parts.map(({ collect, alive }) => (collect(blank) ? alive.slice() : undefined));
    const probe = new Uint16Array(n * n);
    const positions = new Uint16Array(n);
    const house = matching(range(n));
    function fits(key: number) {
      probe.set(blank);
      for (let j = 0; j < parts.length; j++) {
        const { alive, global, local, prune } = parts[j];
        const domain = valid[j];
        if (!domain) return false;
        let found = 0;
        for (let i = 0; i < alive.length; i++) found |= alive[i] = local[i] === global[key] ? domain[i] : 0;
        if (!found || !prune(probe)) return false;
      }
      for (let bit = 1; bit < 1 << n; bit <<= 1) {
        positions.fill(0);
        for (let i = 0; i < probe.length; i++) if (probe[i] & bit) positions[(i / n) | 0] |= 1 << (i % n);
        if (!house.filter(positions)) return false;
      }
      return true;
    }
    for (let i = 0; i < size; i++) allowed[i] = +fits(i);
    if (!allowed.includes(1)) return { cells: [...cells], source, filter: () => false };
  }
  return {
    cells: [...cells],
    source,
    filter(b) {
      possible.set(allowed);
      for (let k = 0; k < parts.length; k++) {
        const { alive, collect, local, global, supported } = parts[k];
        if (!collect(b)) return false;
        supported.fill(0);
        for (let i = 0; i < alive.length; i++) if (alive[i]) supported[local[i]] = 1;
        let any = 0;
        for (let j = 0; j < size; j++) any |= possible[j] &= supported[global[j]];
        if (!any) return false;
      }
      // Existential projection keeps every compatible local explanation.
      // No parameter is added to the search board or counted as an answer.
      for (let k = 0; k < parts.length; k++) {
        const { alive, prune, local, global, supported } = parts[k];
        supported.fill(0);
        for (let j = 0; j < size; j++) if (possible[j]) supported[global[j]] = 1;
        for (let i = 0; i < alive.length; i++) alive[i] &= supported[local[i]];
        if (!prune(b)) return false;
      }
      return true;
    },
  };
}

export function sharedLinks(p: Puzzle, regions = false) {
  const joined = new Set<ElementSpec>();
  const rules: Rule[] = [];
  for (const group of parameterGroups(p.elements)) {
    for (const member of group.members) joined.add(member);
    if ((!!p.chaos && group.members.some(followsRegions)) === regions) rules.push(jointRule(p, group));
  }
  return { joined, rules };
}
