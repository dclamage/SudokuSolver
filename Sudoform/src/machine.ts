import type { Formula } from "./formula.js";
import type { Rule } from "./rules.js";
import { parseLine, splitAt, validateCuts } from "./segments.js";

// Board candidates use all 16 bits. This extra symbol belongs only to the
// input stream, never to a cell, a wildcard, or a digit class.
export const separator = 1 << 16;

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
}
export interface Machine {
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
  if (typeof raw !== "string" || raw.length > 512) throw Error("Use a shorter sequence.");
  const { text, cells, cuts } = parseLine(raw);
  if (cuts.length && !segmented) throw Error("Enable segment dots to use | between digits.");
  if (!cells.length || cells.length > n * n) throw Error(`Enter 1 to ${n * n} digits. Use ? for a blank.`);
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
  if (!m || !Array.isArray(m.states) || m.states.length < 1 || m.states.length > 128)
    throw Error("Use 1 to 128 states.");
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
  if (!Array.isArray(m.transitions) || !m.transitions.length || m.transitions.length > 2048)
    throw Error("Use 1 to 2,048 transitions.");
  if (!Array.isArray(m.examples) || m.examples.length > 64) throw Error("Save up to 64 test cases.");
  for (const test of m.examples) {
    if (typeof test.accept !== "boolean") throw Error("Choose the expected result for each test.");
    readSequence(test.input, n, true);
  }
  const arcs = m.transitions.length;
  const from = new Uint8Array(arcs),
    to = new Uint8Array(arcs),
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
type Compiled = ReturnType<typeof compileMachine>;

// Preselect transitions that can occur at each position on a stream of
// this length. Separators occupy a real input position but never a cell.
function activeEdges(a: Compiled, stream: number[], distinct = 0, n = 0) {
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

function smallMachine(a: Compiled, cells: number[], stream: number[], edges: number[][]): Rule {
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
        if (stream[j] >= 0) b[stream[j]] &= support;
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
function bind(a: Compiled, cells: number[], stream = cells, distinct = 0, n = 0) {
  const { count, start, accept, from, to, on } = a;
  const sliced = stream.length * on.length <= 100000 ? activeEdges(a, stream, distinct, n) : undefined;
  if (sliced && count <= 32) return smallMachine(a, cells, stream, sliced);
  const prefix = new Uint8Array(count * (stream.length + 1));
  prefix.set(start);
  const suffix = [new Uint8Array(count), new Uint8Array(count)];
  const rule: Rule = {
    cells,
    filter(board) {
      for (let j = 0; j < stream.length; j++) {
        const pos = j * count,
          mask = stream[j] < 0 ? separator : board[stream[j]];
        prefix.fill(0, pos + count, pos + 2 * count);
        let found = false;
        const layer = sliced?.[j];
        for (let h = 0; h < (layer?.length ?? on.length); h++) {
          const k = layer ? layer[h] : h;
          if (on[k] & mask && prefix[pos + from[k]]) {
            prefix[pos + count + to[k]] = 1;
            found = true;
          }
        }
        if (!found) return false;
      }
      let live = accept;
      for (let j = stream.length - 1; j >= 0; j--) {
        const prev = suffix[j & 1],
          pos = j * count,
          mask = stream[j] < 0 ? separator : board[stream[j]];
        prev.fill(0);
        let support = 0;
        const layer = sliced?.[j];
        for (let h = 0; h < (layer?.length ?? on.length); h++) {
          const k = layer ? layer[h] : h;
          if (mask & on[k] && live[to[k]] && prefix[pos + from[k]]) {
            prev[from[k]] = 1;
            support |= on[k];
          }
        }
        if (!support) return false;
        if (stream[j] >= 0) board[stream[j]] &= support;
        live = prev;
      }
      return true;
    },
  };
  return rule;
}

function lineRule(a: Compiled, cells: number[], cuts: number[]): Rule {
  if (!cuts.length) return bind(a, cells);
  validateCuts(cuts, cells.length);
  if (a.boundary === "restart") {
    const runs = splitAt(cells, cuts).map((run) => bind(a, run));
    return {
      cells,
      filter(board) {
        return runs.every((run) => run.filter(board));
      },
    };
  }
  if (a.boundary !== "symbol") throw Error("Choose how this machine handles segment dots.");
  const boundaries = new Set(cuts);
  // Virtual positions participate in propagation without adding solver cells.
  return bind(
    a,
    cells,
    cells.flatMap((cell, i) => (boundaries.has(i) ? [-1, cell] : [cell])),
  );
}

export function machineRule(m: Machine, n: number, cells: number[], cuts: number[] = [], distinct = 0) {
  const a = compileMachine(m, n);
  if (distinct >= 3 && n <= 9 && !cuts.length) return bind(a, cells, cells, distinct, n);
  return lineRule(a, cells, cuts);
}

// The live tester uses the same filter as search. A second, forward-only
// pass explains a rejection, including the first digit with no continuation.
export function testMachine(a: Compiled, masks: number[]) {
  const support = Uint16Array.from(masks);
  const cells: number[] = [],
    cuts: number[] = [];
  masks.forEach((mask, i) => {
    if (mask === separator) cuts.push(cells.length);
    else cells.push(i);
  });
  const accepted = (!cuts.length || !!a.boundary) && lineRule(a, cells, cuts).filter(support);
  const steps: number[][] = [Array.from(a.start.keys()).filter((i) => a.start[i])];
  for (let j = 0; j < masks.length; j++) {
    const next = new Set<number>();
    if (masks[j] === separator && a.boundary === "restart") {
      if (steps[j].some((s) => a.accept[s])) for (const start of steps[0]) next.add(start);
    } else {
      for (let k = 0; k < a.on.length; k++)
        if (a.on[k] & masks[j] && steps[j].includes(a.from[k])) next.add(a.to[k]);
    }
    steps.push([...next]);
    if (!next.size) break;
  }
  return { accepted, steps, support: accepted ? [...support] : [] };
}

export function diagnostics(a: Compiled) {
  function closure(initial: Uint8Array, from: Uint8Array, to: Uint8Array) {
    const seen = initial.slice();
    // In either direction a dot needs a preceding digit. Distinguish paths
    // that arrived by a digit from the start state and paths ending in a dot.
    const viaDigit = new Uint8Array(a.count);
    let changed = true;
    while (changed) {
      changed = false;
      for (let k = 0; k < from.length; k++) {
        const dot = a.on[k] === separator;
        if (!(dot ? viaDigit : seen)[from[k]]) continue;
        const dest = to[k];
        if (!seen[dest] || (!dot && !viaDigit[dest])) {
          seen[dest] = 1;
          if (!dot) viaDigit[dest] = 1;
          changed = true;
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
