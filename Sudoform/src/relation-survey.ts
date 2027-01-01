import { cloneIndex, digitList } from "./color-facts.js";
import { Engine } from "./engine.js";
import { clueGoal } from "./intention-model.js";
import { groups as houses, range, rc, type Puzzle } from "./model.js";
import { hasDigits } from "./route.js";
import { bit } from "./rules.js";

export interface RelationRequest {
  reference: number;
  groups?: number[];
  budget?: number;
  priority?: number;
}

export interface RelationReport {
  // A nonnegative index is a full witness in examples. A negative one
  // means either disproved or still pending, distinguished by pending.
  same: number[];
  different: number[];
  pending: number[];
  examples: number[][];
  visits: number;
  probes: number;
  impossible: boolean;
  counts?: { total: number; same: number[] };
}

function partition(n: number, masks?: number[]) {
  const full = (1 << n) - 1;
  const groups = masks ?? range(n).map((i) => 1 << i);
  const lookup = new Uint16Array(n + 1);
  let seen = 0;
  for (const group of groups) {
    if (!Number.isInteger(group) || group <= 0 || group > full || seen & group)
      throw Error("Use disjoint digit groups.");
    seen |= group;
    for (let d = 1; d <= n; d++) if (bit(d) & group) lookup[d] = group;
  }
  if (groups.length < 2 || seen !== full) throw Error("Group each digit once.");
  return { full, groups, lookup };
}

export function relationGoal(n: number, request: RelationRequest, cell: number, same: boolean) {
  const { reference } = request;
  if (![reference, cell].every((i) => Number.isInteger(i) && i >= 0 && i < n * n) || reference === cell)
    throw Error("Choose two different cells.");
  const { groups, full, lookup } = partition(n, request.groups);
  const what =
    groups.length === n
      ? "digit"
      : groups.length === 2 && groups.includes(0x5555 & full)
        ? "parity"
        : "group";
  const cells = [reference, cell].sort((a, b) => a - b);
  const label = `${same ? "Same" : "Different"} ${what} · ${rc(cells[0], n)} and ${rc(cells[1], n)}`;
  return clueGoal({
    kind: "custom",
    cells,
    label,
    description: label + (what === "group" ? " · " + groups.map(digitList).join(" / ") : ""),
    table: range(n).map((i) => (same ? lookup[i + 1] : full ^ lookup[i + 1])),
  });
}

// A known digit domain alone cannot distinguish "always equal" from
// "always different". Probe the two events separately, updating every
// other cell at the same time whenever a completion is found.
export function surveyRelations(p: Puzzle, request: RelationRequest, progress?: (r: RelationReport) => void) {
  const n = p.n,
    length = n * n,
    { reference, priority } = request;
  if (!hasDigits(p) || p.fill || p.oneUp || p.elements.some((e) => e.kind === "light" || e.kind === "reveal"))
    throw Error("Compare cells on a digit grid without fog.");
  if (!Number.isInteger(reference) || reference < 0 || reference >= length)
    throw Error("Choose a reference cell.");
  const { groups, full, lookup } = partition(n, request.groups);
  const budget = request.budget ?? 40000;
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 500000)
    throw Error("Use a budget from 0 to 500,000.");
  const same = Array<number>(length).fill(-1),
    different = same.slice(),
    pending = Array<number>(length).fill(3);
  const examples: number[][] = [];
  const report: RelationReport = {
    same,
    different,
    pending,
    examples,
    visits: 0,
    probes: 0,
    impossible: false,
  };
  const engine = new Engine(p);
  const base = engine.root.slice();
  const impossible = () => {
    report.impossible = true;
    pending.fill(0);
    return report;
  };
  function probe(domains: Uint16Array, cap: number, cost: number) {
    const allowance = Math.min(cost, budget - report.visits);
    if (allowance < 1) return;
    report.probes++;
    const result = engine.boundedSearch(cap, Math.max(cap, 1), allowance, domains);
    report.visits += Math.max(1, engine.visits);
    return result;
  }
  function record(row: number[]) {
    const id = examples.length,
      group = lookup[row[reference]];
    let keep = false;
    for (let i = 0; i < length; i++) {
      const match = lookup[row[i]] === group;
      const slots = match ? same : different;
      if (slots[i] !== -1) continue;
      slots[i] = id;
      pending[i] &= match ? 2 : 1;
      keep = true;
    }
    if (keep) examples.push(row.slice(0, length));
  }

  if (!budget) return report;
  if (!engine.propagate(base)) return impossible();
  const seed = probe(base, 32, Math.min(2048, Math.floor(budget / 3)));
  if (seed) {
    if (!seed.capped && !seed.count) return impossible();
    for (const row of seed.samples) record(row);
    if (!seed.capped) {
      const hits = Array<number>(length).fill(0);
      for (const row of seed.samples)
        for (let i = 0; i < length; i++) if (lookup[row[i]] === lookup[row[reference]]) hits[i]++;
      report.counts = { total: seed.count, same: hits };
      pending.fill(0);
      return report;
    }
  } else {
    // An unfinished batch carries no evidence, even if it found samples.
    const first = probe(base, 0, budget);
    if (!first) return report;
    if (!first.capped) return impossible();
    record(first.solution);
  }
  const identity = groups.length === n;
  const copies = cloneIndex(p);
  const ref = copies[reference];
  for (const i of ref.cells) pending[i] = 0;
  const units = houses(p);
  if (identity) {
    for (const house of units)
      if (house.some((i) => copies[i] === ref))
        for (const cell of house)
          if (copies[cell] !== ref) for (const i of copies[cell].cells) pending[i] &= ~1;
  }
  // Renaming all symbols preserves equality. Canonicalize just the
  // existence probes, never the counts or a nontrivial partition.
  if (identity && engine.permutableDigits === full && units.length) {
    const house = units.find((cells) => cells.includes(reference)) ?? units[0];
    for (let j = 0; j < n; j++) base[house[j]] = bit(j + 1);
    if (!engine.propagate(base)) throw Error("Could not normalize the reference house.");
  }
  const trial = base.slice();
  function test(cell: number, match: boolean) {
    const wanted = match ? 1 : 2;
    if (!(pending[cell] & wanted)) return;
    let unfinished = false;
    for (const group of groups) {
      const other = match ? group : full ^ group;
      if (!(base[reference] & group) || !(base[cell] & other)) continue;
      trial.set(base);
      trial[reference] &= group;
      trial[cell] &= other;
      const witness = probe(trial, 0, 4096);
      if (!witness) {
        unfinished = true;
        if (report.visits >= budget) break;
      } else if (witness.capped) {
        record(witness.solution);
        return;
      }
    }
    if (!unfinished) for (const i of copies[cell].cells) pending[i] &= ~wanted;
  }
  const order = range(length).filter((i) => copies[i].cells[0] === i);
  if (priority !== undefined && copies[priority]) {
    const first = copies[priority].cells[0];
    order.splice(order.indexOf(first), 1);
    order.unshift(first);
  }
  progress?.(report);
  let last = performance.now();
  for (const cell of order) {
    if (!pending[cell]) continue;
    test(cell, true);
    test(cell, false);
    if (performance.now() - last > 60) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
