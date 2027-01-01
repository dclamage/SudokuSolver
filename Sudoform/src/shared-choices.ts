import { acceptsCount } from "./blocks.js";
import { followsRegions, unplaced } from "./chaos.js";
import { declarations, sharesParameters, parameterGroups } from "./link-parameters.js";
import { linkProgram } from "./linked.js";
import { type ElementSpec, type Puzzle, range, ruleGroup } from "./model.js";
import { regionOffset, normalizeRegions } from "./region-plan.js";
import { bit, compileElement, type Rule, type Board } from "./rules.js";

type Component = ReturnType<typeof parameterGroups>[number];

// Slots are dense over just the shared names read by this leaf. Multiple
// local assignments can support a slot. Slot zero is outside the join.
export function keySlots(e: ElementSpec, { domains, size }: Component, names: string[], keys: number[][]) {
  const shared = new Set(
    declarations(e.linked!.unknowns)
      .filter((d) => d.shared)
      .map((d) => d.name),
  );
  let width = 1,
    stride = 1;
  const local = new Uint16Array(keys.length).fill(1);
  const global = new Uint16Array(size).fill(1);
  for (const d of domains) {
    const span = d.hi - d.lo + 1;
    if (shared.has(d.name)) {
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
  return { local, global, supported: new Uint8Array(width + 1) };
}

// A tuple must survive the entire forest. Projecting the keys before a
// vote would let two children interpret the same name differently.
// Bit 1 means the branch can pass, bit 2 means it can fail. Uncertain
// leaves may overestimate both possibilities until their cells settle.
export function sharedChoice(
  p: Puzzle,
  component: Component,
  negative = new Set<ElementSpec>(),
  readings?: string[],
): Rule {
  const { members, domains, size } = component;
  const source = ruleGroup("all", members);
  source.label = "Shared " + domains.map((d) => d.name).join(", ");
  if (!size) return { source, cells: [], filter: () => false };
  if (p.chaos && members.some(followsRegions)) {
    const at = regionOffset(p),
      length = p.n * p.n;
    const last = new Uint16Array(length);
    let current: Rule | undefined;
    return {
      source,
      cells: range(at + length),
      filter(b) {
        let changed = !current;
        for (let i = 0; i < length; i++) {
          const label = b[at + i];
          if (label === unplaced) return true;
          if (last[i] !== label) changed = true;
        }
        if (changed) {
          last.set(b.subarray(at, at + length));
          current = sharedChoice(
            { ...p, chaos: undefined, regions: normalizeRegions(last) },
            component,
            negative,
            readings,
          );
        }
        return current!.filter(b);
      },
    };
  }
  const variables = new Set<number>();
  const prepare: ((b: Board) => boolean)[] = [];
  const narrow: ((b: Board) => boolean)[] = [];
  const viable = new Uint8Array(size);
  let scratch: Board;
  function node(e: ElementSpec, required: boolean): (key: number) => number {
    if (e.group) {
      const group = e.group;
      const children = group.children.map((child) => node(child, required && group.join === "all"));
      // Prefix counts make each interval test constant time for all
      // comparisons, including "not equal" and exact cardinalities.
      const prefix = new Uint16Array(children.length + 2);
      for (let i = 0; i <= children.length; i++)
        prefix[i + 1] = prefix[i] + Number(acceptsCount(group, i, children.length));
      return (key) => {
        let low = 0,
          high = 0;
        for (let i = 0; i < children.length; i++) {
          const truth = children[i](key);
          if (truth === 1) low++;
          high += truth & 1;
        }
        const yes = prefix[high + 1] - prefix[low];
        return (yes ? 1 : 0) | (yes <= high - low ? 2 : 0);
      };
    }
    const program = sharesParameters(e) ? linkProgram(p, e) : undefined;
    const rules = program ? [program.rule] : compileElement(p, e);
    const cells = [...new Set(rules.flatMap((r) => r.cells))];
    for (const i of cells) variables.add(i);
    let unknown = 0;
    function read(b: Board) {
      unknown = 0;
      for (let i = 0; i < cells.length; i++) {
        const j = cells[i],
          m = b[j];
        if (m & (m - 1)) unknown = 2;
        scratch[j] = m;
      }
    }
    if (!program) {
      let truth = 0;
      prepare.push((b) => {
        read(b);
        truth = 1 | unknown;
        for (let i = 0; i < rules.length; i++)
          if (!rules[i].filter(required ? b : scratch)) {
            truth = 2;
            return !required;
          }
        return true;
      });
      return () => truth;
    }
    const { names, keys, alive, collect, prune } = program.phases();
    const { local, global, supported } = keySlots(e, component, names, keys);
    prepare.push((b) => {
      read(b);
      supported.fill(0);
      if (!collect(required ? b : scratch)) return !required;
      for (let i = 0; i < alive.length; i++) if (alive[i]) supported[local[i]] = 1;
      return true;
    });
    if (required)
      narrow.push((b) => {
        supported.fill(0);
        for (let i = 0; i < size; i++) if (viable[i]) supported[global[i]] = 1;
        for (let i = 0; i < alive.length; i++) alive[i] &= supported[local[i]];
        return prune(b);
      });
    return (key) => (supported[global[key]] ? 1 | unknown : 2);
  }
  const roots = members.map((e) => node(e, !negative.has(e)));
  const expected = members.map((e) => (negative.has(e) ? 2 : 1));
  const cells = [...variables];
  scratch = new Uint16Array(Math.max(p.n * p.n, ...cells.map((i) => i + 1)));
  return {
    source,
    cells,
    filter(b) {
      for (let i = 0; i < prepare.length; i++) if (!prepare[i](b)) return false;
      let found = false;
      keys: for (let k = 0; k < size; k++) {
        viable[k] = 0;
        for (let j = 0; j < roots.length; j++) if (!(roots[j](k) & expected[j])) continue keys;
        viable[k] = 1;
        found = true;
      }
      if (!found) return false;
      if (readings) {
        let tuple = viable.indexOf(1);
        for (const d of domains) {
          const span = d.hi - d.lo + 1;
          readings.push(d.name + " = " + (d.lo + (tuple % span)));
          tuple = Math.floor(tuple / span);
        }
      }
      for (let i = 0; i < narrow.length; i++) if (!narrow[i](b)) return false;
      return true;
    },
  };
}

// Replay only a requested complete example. A reported tuple is one
// explanation for this grid, never a claim of a unique hidden key.
export function sharedReadings(
  p: Puzzle,
  answer: number[],
  tests: { element: ElementSpec; positive: boolean }[],
  focus?: ElementSpec,
) {
  if (!answer.length || (!tests.length && !focus)) return;
  const roots = tests.map((t) => ({ ...t.element }));
  const negative = new Set(roots.filter((_, i) => !tests[i].positive));
  const b = Uint16Array.from(answer, bit);
  const parts: string[] = [];
  for (const group of parameterGroups(p.elements, roots)) {
    if (!group.members.some((e) => e === focus || roots.includes(e))) continue;
    if (!sharedChoice(p, group, negative, parts).filter(b)) return;
  }
  if (parts.length) return parts.join(", ");
}
