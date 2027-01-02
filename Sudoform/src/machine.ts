import { optionalHouse } from "./optional-house.js";
import { sparseLine } from "./sparse-line.js";
import { selectedMachine } from "./selected-house.js";
import { machineLayers } from "./machine-layers.js";
import type { Formula } from "./formula.js";
import type { Rule } from "./rules.js";
import { parseLine, splitAt, validateCuts } from "./segments.js";

// Board candidates use all 16 bits. This extra symbol belongs only to the
// input stream, never to a cell, a wildcard, or a digit class.
export const separator = 1 << 16;
export const maxVisits = 1024;

export interface MachineState {
  name: string;
  start: boolean;
  accept: boolean;
}
export interface Transition {
  from: number;
  on: string;
  to: number;
}
export interface Example {
  input: string;
  accept: boolean;
  // First visit index for each position, independent of placement coordinates.
  visits?: number[];
}
export const maxMachineStates = 4096;
export const maxMachineArcs = 65536;

export interface Machine {
  // Generated definitions can exceed the manual editor's table limits.
  wide?: boolean;
  boundary?: "restart" | "symbol";
  formula?: Formula;
  states: MachineState[];
  transitions: Transition[];
  examples: Example[];
}

export function digitSet(source: string, n: number) {
  if (typeof source !== "string" || source.length > 80) throw Error("Use a short digit set.");
  const s = source.toUpperCase().replace(/[\s,]/g, "");
  const full = (1 << n) - 1;
  const invert = s.startsWith("!");
  const group = s.slice(+invert);
  let mask = 0;
  if (group === "*" || group === "ANY" || group === "ALL") mask = full;
  else if (group === "ODD" || group === "EVEN") mask = full & (group === "ODD" ? 0x5555 : 0xaaaa);
  else {
    const digit = (c: string) => {
      const d = parseInt(c, 17);
      if (!d || d > n)
        throw Error(`Use grid digits 1–${n.toString(17).toUpperCase()}, a range, odd, even or *.`);
      return d;
    };
    for (let i = 0; i < group.length; i++) {
      const a = digit(group[i]);
      let b = a;
      if (group[i + 1] === "-") {
        i += 2;
        b = digit(group[i]);
        if (a > b) throw Error("Put the smaller digit first in a range.");
      }
      for (let d = a; d <= b; d++) mask |= 1 << (d - 1);
    }
  }
  if (!mask || (invert && mask === full)) throw Error("Choose at least one digit.");
  return invert ? full ^ mask : mask;
}

export function readSequence(raw: string, n: number, segmented = false): number[] {
  if (typeof raw !== "string" || raw.length > 2 * maxVisits) throw Error("Use a shorter sequence.");
  const { text, cells, cuts } = parseLine(raw);
  if (cuts.length && !segmented) throw Error("Enable segment dots to use | between digits.");
  if (!cells.length || cells.length > maxVisits)
    throw Error(`Enter 1 to ${maxVisits} digits. Use ? for a blank.`);
  return Array.from(text, (c, i) => {
    if (c === "|") return separator;
    if (c === "?") return (1 << n) - 1;
    const d = parseInt(c, 17);
    if (!d || d > n) throw Error(`Position ${i + 1} needs a grid digit or ?.`);
    return 1 << (d - 1);
  });
}

// Named states and digit classes are an authoring format. Compile once into
// parallel arrays of arc endpoints and masks, independent of line geometry.
export function compileMachine(m: Machine, n: number) {
  const limit = m?.wide === true ? maxMachineStates : 128;
  const maxArcs = m?.wide === true ? maxMachineArcs : 2048;
  if (!m || !Array.isArray(m.states) || m.states.length < 1 || m.states.length > limit)
    throw Error(`Use 1 to ${limit} states.`);
  if (m.wide !== undefined && typeof m.wide !== "boolean") throw Error("Invalid machine size option.");
  if (
    m.formula !== undefined &&
    (!m.formula ||
      ![m.formula.start, m.formula.next, m.formula.accept].every(
        (x) => typeof x === "string" && x.length <= 160,
      ))
  )
    throw Error("Invalid generator settings.");
  if (m.boundary !== undefined && m.boundary !== "symbol" && m.boundary !== "restart")
    throw Error("Unknown segment behavior.");
  const count = m.states.length;
  const names = new Set<string>();
  const start = new Uint8Array(count),
    accept = new Uint8Array(count);
  m.states.forEach((s, i) => {
    if (
      !s ||
      typeof s.name !== "string" ||
      !s.name.trim() ||
      s.name.length > 32 ||
      typeof s.start !== "boolean" ||
      typeof s.accept !== "boolean"
    )
      throw Error(`Give state ${i + 1} a name of up to 32 characters.`);
    const key = s.name.trim().toLowerCase();
    if (names.has(key)) throw Error(`Two states are named “${s.name}”. Give each a distinct name.`);
    names.add(key);
    start[i] = +s.start;
    accept[i] = +s.accept;
  });
  if (!start.includes(1)) throw Error("Check Start for at least one state.");
  if (!accept.includes(1)) throw Error("Check Accept for at least one state.");
  if (!Array.isArray(m.transitions) || !m.transitions.length || m.transitions.length > maxArcs)
    throw Error(`Use 1 to ${maxArcs.toLocaleString("en-US")} transitions.`);
  if (!Array.isArray(m.examples) || m.examples.length > 64) throw Error("Save up to 64 test cases.");
  for (const test of m.examples) {
    if (typeof test.accept !== "boolean") throw Error("Choose the expected result for each test.");
    const stream = readSequence(test.input, n, true);
    const visits = test.visits;
    if (
      visits !== undefined &&
      (!Array.isArray(visits) ||
        visits.length !== stream.filter((m) => m !== separator).length ||
        visits.some((j, i) => !Number.isInteger(j) || j < 0 || j > i || visits[j] !== j))
    )
      throw Error("Check the repeated visits in this example.");
  }
  const arcs = m.transitions.length;
  const Endpoint = count > 128 ? Uint16Array : Uint8Array;
  const from = new Endpoint(arcs),
    to = new Endpoint(arcs),
    on = new Uint32Array(arcs);
  const valid = (id: number) => Number.isInteger(id) && id >= 0 && id < count;
  m.transitions.forEach((t, i) => {
    if (!t || !valid(t.from) || !valid(t.to)) throw Error(`Select both states for transition ${i + 1}.`);
    from[i] = t.from;
    to[i] = t.to;
    try {
      if (typeof t.on === "string" && t.on.length <= 80 && t.on.trim() === "|") {
        if (m.boundary !== "symbol") throw Error("Choose Read dots as | to use this transition.");
        on[i] = separator;
      } else on[i] = digitSet(t.on, n);
    } catch (err) {
      throw Error(`Transition ${i + 1} · ${(err as Error).message}`);
    }
  });
  return { count, start, accept, from, to, on, boundary: m.boundary };
}
export type CompiledMachine = ReturnType<typeof compileMachine>;

// Preselect transitions that can occur at each position on a stream of
// this length. Separators occupy a real input position but never a cell.
function activeEdges(a: CompiledMachine, stream: number[], distinct = 0, n = 0) {
  const { on, from, to, count } = a;
  const reach = new Uint8Array(count * (stream.length + 1));
  reach.set(a.start);
  const edges: number[][] = [];
  // While the line stays in a single house, track which sets of digits
  // can reach each state. Drop arcs requiring repeated digits at compile
  // time. The search loop still uses ordinary state reachability.
  const used = distinct ? new Uint8Array(count << n) : undefined;
  if (used) used.set(a.start);
  let sets = used ? [0] : undefined;
  for (let j = 0; j < stream.length; j++) {
    const pos = j * count;
    const layer: number[] = [];
    const dot = stream[j] < 0;
    const next = used && j < distinct ? new Set<number>() : undefined;
    for (let k = 0; k < on.length; k++)
      if (dot === (on[k] === separator) && reach[pos + from[k]]) {
        if (used && next && sets) {
          let possible = false;
          for (const set of sets) {
            if (!used[set * count + from[k]]) continue;
            for (let m = on[k] & ~set; m; m &= m - 1) {
              const mask = set | (m & -m);
              used[mask * count + to[k]] = 1;
              next.add(mask);
              possible = true;
            }
          }
          if (!possible) continue;
        }
        reach[pos + count + to[k]] = 1;
        layer.push(k);
      }
    if (next) sets = [...next];
    edges.push(layer);
  }
  reach.fill(0);
  reach.set(a.accept, stream.length * count);
  for (let j = stream.length - 1; j >= 0; j--) {
    const pos = j * count;
    edges[j] = edges[j].filter((k) => {
      if (!reach[pos + count + to[k]]) return false;
      reach[pos + from[k]] = 1;
      return true;
    });
  }
  return edges;
}

function smallMachine(a: CompiledMachine, cells: number[], stream: number[], edges: number[][]): Rule {
  const packed = (flags: Uint8Array) => flags.reduce((bits, v, i) => bits | (v << i), 0);
  const start = packed(a.start),
    accept = packed(a.accept);
  const from = Int32Array.from(a.from, (x) => 1 << x),
    to = Int32Array.from(a.to, (x) => 1 << x);
  const prefix = new Int32Array(stream.length + 1);
  const previous = new Uint32Array(stream.length);
  const on = a.on;
  prefix[0] = start;
  let saved = false;
  return {
    cells,
    filter(b) {
      let begin = 0;
      if (saved) {
        while (begin < stream.length && (stream[begin] < 0 || b[stream[begin]] === previous[begin])) begin++;
        if (begin === stream.length) return true;
      }
      saved = false;
      for (let j = begin; j < stream.length; j++) {
        const mask = stream[j] < 0 ? separator : b[stream[j]],
          live = prefix[j],
          layer = edges[j];
        let next = 0;
        for (let i = 0; i < layer.length; i++) {
          const k = layer[i];
          if (from[k] & live && on[k] & mask) next |= to[k];
        }
        if (!next) return false;
        prefix[j + 1] = next;
        previous[j] = mask;
      }
      let live = accept;
      for (let j = stream.length - 1; j >= 0; j--) {
        const head = prefix[j],
          mask = previous[j],
          layer = edges[j];
        let prev = 0,
          support = 0;
        for (let i = 0; i < layer.length; i++) {
          const k = layer[i];
          if (to[k] & live && from[k] & head && on[k] & mask) {
            prev |= from[k];
            support |= on[k];
          }
        }
        if (!support) return false;
        if (stream[j] >= 0 && !(b[stream[j]] &= support)) return false;
        live = prev;
      }
      // Prefixes are valid for the original input masks. Save them only
      // after success and reapply support when revisiting those inputs.
      for (let j = 0; j < stream.length; j++) if (stream[j] >= 0 && b[stream[j]] !== previous[j]) return true;
      saved = true;
      return true;
    },
  };
}

// A digit is supported exactly when a prefix can reach its transition and
// its destination can still reach an accepting state in the remaining cells.
// Shared scratch space belongs to this rule, never to the puzzle document.
function bind(a: CompiledMachine, cells: number[], stream = cells, distinct = 0, n = 0, shared?: number) {
  if (!stream.length) {
    const accepted = a.start.some((v, i) => !!v && !!a.accept[i]);
    return { cells, filter: () => accepted };
  }
  const wide = a.count > 128 || a.on.length > 2048;
  if (wide && stream.length === cells.length && !distinct) {
    const selected = optionalHouse(a, n, stream) ?? selectedMachine(a, n, stream);
    if (selected) return selected;
  }
  // Beyond one packed word, scanning all transitions on every change
  // quickly dominates search. Layer ordinary paths too, but retain the
  // distinct-prefix pruning and shared-cell tracking on short machines.
  const layerPath = wide || (a.count > 32 && !distinct && shared === undefined);
  const layers = layerPath ? machineLayers(a, stream) : undefined;
  if (layers === null) return { cells, filter: () => false };
  if (layers && shared === undefined && stream.filter((i) => i >= 0).length === cells.length)
    return sparseLine(layers, cells, stream);
  if (layers) a = layers.machine;
  const { count, start, accept, from, to, on } = a;
  const sliced = wide
    ? layers?.edges
    : stream.length * on.length <= 100000
      ? activeEdges(a, stream, distinct, n)
      : undefined;
  if (sliced && count <= 32 && shared === undefined) return smallMachine(a, cells, stream, sliced);
  // For a loop, carry one bit per possible digit of the returning cell
  // through the machine. A prefix and suffix must agree on that digit.
  // Other returns still intersect their supports in the same board slot.
  const prefix = new Uint16Array(count * (stream.length + 1));
  for (let s = 0; s < count; s++) if (start[s]) prefix[s] = 65535;
  const final = Uint16Array.from(accept, (v) => v && 65535);
  const suffix = [new Uint16Array(count), new Uint16Array(count)];
  const rule: Rule = {
    cells,
    filter(board) {
      for (let j = 0; j < stream.length; j++) {
        const pos = j * count,
          mask = stream[j] < 0 ? separator : board[stream[j]];
        prefix.fill(0, pos + count, pos + 2 * count);
        let found = 0;
        const layer = sliced?.[j];
        const key = stream[j] === shared;
        for (let h = 0; h < (layer?.length ?? on.length); h++) {
          const k = layer ? layer[h] : h;
          if (on[k] & mask && prefix[pos + from[k]]) {
            const via = prefix[pos + from[k]] & (key ? on[k] & mask : 65535);
            prefix[pos + count + to[k]] |= via;
            found |= via;
          }
        }
        if (!found) return false;
      }
      let live = final;
      for (let j = stream.length - 1; j >= 0; j--) {
        const prev = suffix[j & 1],
          pos = j * count,
          mask = stream[j] < 0 ? separator : board[stream[j]];
        prev.fill(0);
        let support = 0;
        const layer = sliced?.[j];
        const key = stream[j] === shared;
        for (let h = 0; h < (layer?.length ?? on.length); h++) {
          const k = layer ? layer[h] : h;
          const via = live[to[k]] & prefix[pos + from[k]];
          if (via && mask & on[k]) {
            const bits = key ? via & mask & on[k] : via;
            prev[from[k]] |= bits;
            if (bits) support |= key ? bits : on[k];
          }
        }
        if (!support) return false;
        if (stream[j] >= 0 && !(board[stream[j]] &= support)) return false;
        live = prev;
      }
      return true;
    },
  };
  return rule;
}

function lineRule(a: CompiledMachine, cells: number[], cuts: number[], distinct = 0, n = 0): Rule {
  const seen = new Set<number>();
  let shared: number | undefined;
  let multiple = false;
  for (const i of cells) {
    if (seen.has(i)) {
      if (shared !== undefined && shared !== i) multiple = true;
      shared = i;
    }
    seen.add(i);
  }
  const scope = shared === undefined ? cells : [...seen];
  // Keep the packed-state path for long walks over many overlapping windows.
  if (multiple && a.count <= 32) shared = undefined;
  if (!cuts.length) return bind(a, scope, cells, distinct, n, shared);
  validateCuts(cuts, cells.length);
  if (a.boundary === "restart") {
    const runs = splitAt(cells, cuts).map((run) => lineRule(a, run, []));
    return {
      cells: scope,
      filter(board) {
        for (let j = 0; j < runs.length; j++) if (!runs[j].filter(board)) return false;
        return true;
      },
    };
  }
  if (a.boundary !== "symbol") throw Error("Choose how this machine handles segment dots.");
  const boundaries = new Set(cuts);
  // Virtual positions participate in propagation without adding solver cells.
  return bind(
    a,
    scope,
    cells.flatMap((cell, i) => (boundaries.has(i) ? [-1, cell] : [cell])),
    0,
    0,
    shared,
  );
}

export function machineRule(m: Machine, n: number, cells: number[], cuts: number[] = [], distinct = 0) {
  const a = compileMachine(m, n);
  return lineRule(a, cells, cuts, distinct >= 3 && n <= 9 ? distinct : 0, n);
}

// A separator with a single destination forgets the incoming state. The
// states allowed just before the separator need not be accepting states.
// Schedule each such segment independently, especially on overlapping runs.
export function machineRules(m: Machine, n: number, cells: number[], cuts: number[] = [], distinct = 0) {
  if (!cuts.length) return [machineRule(m, n, cells, cuts, distinct)];
  validateCuts(cuts, cells.length);
  const a = compileMachine(m, n);
  function segment(machine: CompiledMachine, run: number[]) {
    const rule = lineRule(machine, run, []);
    if (run.length === rule.cells.length && run.length >= 3 && run.length <= 5) rule.segment = machine;
    return rule;
  }
  if (m.boundary === "restart") return splitAt(cells, cuts).map((run) => segment(a, run));
  const accept = new Uint8Array(a.count);
  let dest = -1;
  for (let k = 0; k < a.on.length; k++) {
    if (a.on[k] !== separator) continue;
    if (dest >= 0 && dest !== a.to[k]) return [lineRule(a, cells, cuts)];
    dest = a.to[k];
    accept[a.from[k]] = 1;
  }
  if (dest < 0) return [lineRule(a, cells, cuts)];
  const start = new Uint8Array(a.count);
  start[dest] = 1;
  const first = { ...a, accept },
    middle = { ...a, start, accept },
    last = { ...a, start };
  return splitAt(cells, cuts).map((run, j) => segment(!j ? first : j === cuts.length ? last : middle, run));
}

export function visitOrder(cells: number[]) {
  const first = new Map<number, number>();
  return cells.map((cell, i) => {
    if (!first.has(cell)) first.set(cell, i);
    return first.get(cell)!;
  });
}

// Search can leave an overestimate until branching. The live tester must
// prove each displayed digit. Resolve extra returns here only, with a work
// limit so a large pasted example cannot lock up the editor.
function testVisits(
  a: CompiledMachine,
  positions: number[],
  cuts: number[],
  visits: number[],
  support: Uint16Array,
) {
  if (visits.length !== positions.length) throw Error(`Use ${visits.length} digits to test this path.`);
  const repeated = new Set<number>();
  const path = visits.map((j, i) => {
    if (i !== j) {
      repeated.add(positions[j]);
      support[positions[j]] &= support[positions[i]];
    }
    return positions[j];
  });
  const rule = lineRule(a, path, cuts);
  if (!rule.filter(support)) return false;
  const unresolved = [...repeated].filter((i) => support[i] & (support[i] - 1));
  if (repeated.size === 1 && a.boundary !== "restart") unresolved.length = 0;
  if (unresolved.length) {
    let work = Math.max(1, a.on.length * support.length);
    for (const i of unresolved) {
      let choices = 0;
      for (let m = support[i]; m; m &= m - 1) choices++;
      work *= choices;
      if (work > 1500000) return undefined;
    }
    const trial = support.slice(),
      result = new Uint16Array(support.length);
    function visit(depth: number) {
      if (depth === unresolved.length) {
        trial.set(support);
        if (rule.filter(trial)) for (const i of rule.cells) result[i] |= trial[i];
        return;
      }
      const i = unresolved[depth],
        original = support[i];
      for (let m = original; m; m &= m - 1) {
        support[i] = m & -m;
        visit(depth + 1);
      }
      support[i] = original;
    }
    visit(0);
    if (!result[path[0]]) return false;
    support.set(result);
  } else if ((a.boundary === "restart" || repeated.size > 1) && !rule.filter(support)) return false;
  positions.forEach((pos, j) => (support[pos] = support[path[j]]));
  return true;
}

// The live tester uses the same filter as search. A second, forward-only
// pass explains a rejection, including the first digit with no continuation.
export function testMachine(a: CompiledMachine, masks: number[], visits?: number[]) {
  const support = Uint16Array.from(masks);
  const cells: number[] = [],
    cuts: number[] = [];
  masks.forEach((mask, i) => {
    if (mask === separator) cuts.push(cells.length);
    else cells.push(i);
  });
  const accepted =
    (!cuts.length || !!a.boundary) &&
    (visits ? testVisits(a, cells, cuts, visits, support) : lineRule(a, cells, cuts).filter(support));
  const steps: number[][] = [Array.from(a.start.keys()).filter((i) => a.start[i])];
  const live = new Uint8Array(a.count);
  for (let j = 0; j < masks.length; j++) {
    const next = new Set<number>();
    if (masks[j] === separator && a.boundary === "restart") {
      if (steps[j].some((s) => a.accept[s])) for (const start of steps[0]) next.add(start);
    } else {
      live.fill(0);
      for (const state of steps[j]) live[state] = 1;
      for (let k = 0; k < a.on.length; k++) if (a.on[k] & masks[j] && live[a.from[k]]) next.add(a.to[k]);
    }
    steps.push([...next]);
    if (!next.size) break;
  }
  return { accepted, steps, support: accepted ? [...support] : [] };
}

export function diagnostics(a: CompiledMachine) {
  function closure(initial: Uint8Array, from: CompiledMachine["from"], to: CompiledMachine["to"]) {
    const seen = initial.slice();
    // In either direction a dot needs a preceding digit. Distinguish paths
    // that arrived by a digit from the start state and paths ending in a dot.
    const viaDigit = new Uint8Array(a.count);
    const first = new Int32Array(a.count).fill(-1);
    const next = new Int32Array(from.length);
    for (let k = 0; k < from.length; k++) {
      next[k] = first[from[k]];
      first[from[k]] = k;
    }
    const queue = [...initial.keys()].filter((i) => initial[i]);
    for (let j = 0; j < queue.length; j++) {
      for (let k = first[queue[j]]; k >= 0; k = next[k]) {
        const dot = a.on[k] === separator;
        if (dot && !viaDigit[from[k]]) continue;
        const dest = to[k];
        if (!seen[dest] || (!dot && !viaDigit[dest])) {
          seen[dest] = 1;
          if (!dot) viaDigit[dest] = 1;
          queue.push(dest);
        }
      }
    }
    return seen;
  }
  const reach = closure(a.start, a.from, a.to),
    finish = closure(a.accept, a.to, a.from);
  return {
    possible: a.from.some((s, k) => a.on[k] !== separator && reach[s] && finish[a.to[k]]),
    unreachable: [...reach.keys()].filter((i) => !reach[i]),
    dead: [...finish.keys()].filter((i) => !finish[i]),
  };
}
