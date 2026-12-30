import type { Formula } from "./formula.js";
import type { Rule } from "./rules.js";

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

export function readSequence(raw: string, n: number): number[] {
  if (typeof raw !== "string" || raw.length > 512) throw Error("Use a shorter sequence.");
  const text = raw.toUpperCase().replace(/[\s,]/g, "");
  if (!text.length || text.length > n * n) throw Error(`Enter 1 to ${n * n} digits. Use ? for a blank.`);
  return Array.from(text, (c, i) => {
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
    readSequence(test.input, n);
  }
  const arcs = m.transitions.length;
  const from = new Uint8Array(arcs),
    to = new Uint8Array(arcs),
    on = new Uint16Array(arcs);
  const valid = (id: number) => Number.isInteger(id) && id >= 0 && id < count;
  m.transitions.forEach((t, i) => {
    if (!t || !valid(t.from) || !valid(t.to)) throw Error(`Select both states for transition ${i + 1}.`);
    from[i] = t.from;
    to[i] = t.to;
    try {
      on[i] = digitSet(t.on, n);
    } catch (err) {
      throw Error(`Transition ${i + 1} · ${(err as Error).message}`);
    }
  });
  return { count, start, accept, from, to, on };
}
type Compiled = ReturnType<typeof compileMachine>;

// A digit is supported exactly when a prefix can reach its transition and
// its destination can still reach an accepting state in the remaining cells.
// Shared scratch space belongs to this rule, never to the puzzle document.
function bind(a: Compiled, cells: number[]) {
  const { count, start, accept, from, to, on } = a;
  const prefix = new Uint8Array(count * (cells.length + 1));
  prefix.set(start);
  const suffix = [new Uint8Array(count), new Uint8Array(count)];
  const rule: Rule = {
    cells,
    filter(board) {
      for (let j = 0; j < cells.length; j++) {
        const pos = j * count,
          mask = board[cells[j]];
        prefix.fill(0, pos + count, pos + 2 * count);
        let found = false;
        for (let k = 0; k < on.length; k++) {
          if (on[k] & mask && prefix[pos + from[k]]) {
            prefix[pos + count + to[k]] = 1;
            found = true;
          }
        }
        if (!found) return false;
      }
      let live = accept;
      for (let j = cells.length - 1; j >= 0; j--) {
        const prev = suffix[j & 1],
          pos = j * count,
          mask = board[cells[j]];
        prev.fill(0);
        let support = 0;
        for (let k = 0; k < on.length; k++) {
          if (mask & on[k] && live[to[k]] && prefix[pos + from[k]]) {
            prev[from[k]] = 1;
            support |= on[k];
          }
        }
        if (!support) return false;
        board[cells[j]] &= support;
        live = prev;
      }
      return true;
    },
  };
  return rule;
}

export function machineRule(m: Machine, n: number, cells: number[]) {
  return bind(compileMachine(m, n), cells);
}

// The live tester uses the same filter as search. A second, forward-only
// pass explains a rejection, including the first digit with no continuation.
export function testMachine(a: Compiled, masks: number[]) {
  const support = Uint16Array.from(masks);
  const accepted = bind(
    a,
    masks.map((_, i) => i),
  ).filter(support);
  const steps: number[][] = [Array.from(a.start.keys()).filter((i) => a.start[i])];
  for (let j = 0; j < masks.length; j++) {
    const next = new Set<number>();
    for (let k = 0; k < a.on.length; k++)
      if (a.on[k] & masks[j] && steps[j].includes(a.from[k])) next.add(a.to[k]);
    steps.push([...next]);
    if (!next.size) break;
  }
  return { accepted, steps, support: accepted ? [...support] : [] };
}

export function diagnostics(a: Compiled) {
  function closure(initial: Uint8Array, from: Uint8Array, to: Uint8Array) {
    const seen = initial.slice();
    let changed = true;
    while (changed) {
      changed = false;
      for (let k = 0; k < from.length; k++)
        if (seen[from[k]] && !seen[to[k]]) {
          seen[to[k]] = 1;
          changed = true;
        }
    }
    return seen;
  }
  const reach = closure(a.start, a.from, a.to),
    finish = closure(a.accept, a.to, a.from);
  return {
    possible: a.from.some((s, k) => reach[s] && finish[a.to[k]]),
    unreachable: [...reach.keys()].filter((i) => !reach[i]),
    dead: [...finish.keys()].filter((i) => !finish[i]),
  };
}
