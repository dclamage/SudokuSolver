import { maxMachineStates, maxMachineArcs, type Machine } from "./machine.js";

export interface Formula {
  start: string;
  next: string;
  accept: string;
}
type Expr = (state: number, digit: number) => number;
export const binary: Record<string, [number, (x: number, y: number) => number]> = {
  "||": [1, (x, y) => +(!!x || !!y)],
  "&&": [2, (x, y) => +(!!x && !!y)],
  "==": [3, (x, y) => +(x === y)],
  "!=": [3, (x, y) => +(x !== y)],
  ">": [4, (x, y) => +(x > y)],
  "<": [4, (x, y) => +(x < y)],
  ">=": [4, (x, y) => +(x >= y)],
  "<=": [4, (x, y) => +(x <= y)],
  "+": [5, (x, y) => x + y],
  "-": [5, (x, y) => x - y],
  "*": [6, (x, y) => x * y],
  "%": [6, (x, y) => x % y],
  "/": [6, (x, y) => Math.trunc(x / y)],
};
function checked(x: number) {
  if (!Number.isSafeInteger(x)) throw Error("Use safe integers and avoid division by zero.");
  return x;
}

// A small integer expression language keeps imported puzzles data-only.
// Formulas generate ordinary named states, never executable JavaScript.
export function expression(raw: string, allowDigit: boolean, n: number): Expr {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 160)
    throw Error("Use an expression of 1 to 160 characters.");
  const words = raw.match(/\d+|==|!=|>=|<=|&&|\|\||\S/g)!;
  let pos = 0;
  function expect(symbol: string) {
    if (words[pos++] !== symbol) throw Error(`Expected “${symbol}”.`);
  }
  function parse(min = 0): Expr {
    const token = words[pos++];
    let left: Expr;
    if (token === "s") left = (s) => s;
    else if (token === "d" && allowDigit) left = (_, d) => d;
    else if (token === "n") left = () => n;
    else if (token === "(") {
      left = parse();
      expect(")");
    } else if (token === "-" || token === "!") {
      const arg = parse(7);
      left = (s, d) => (token === "-" ? -arg(s, d) : +!arg(s, d));
    } else if (/^\d+$/.test(token)) {
      const num = checked(Number(token));
      left = () => num;
    } else throw Error(`Expected a number, s${allowDigit ? ", d" : ""} or n near “${token ?? "end"}”.`);
    while (Object.hasOwn(binary, words[pos]) && binary[words[pos]][0] >= min) {
      const [priority, fn] = binary[words[pos++]];
      const l = left,
        r = parse(priority + 1);
      left = (s, d) => checked(fn(l(s, d), r(s, d)));
    }
    if (!min && words[pos] === "?") {
      pos++;
      const check = left,
        yes = parse();
      expect(":");
      const no = parse();
      return (s, d) => (check(s, d) ? yes(s, d) : no(s, d));
    }
    return left;
  }
  const result = parse();
  if (pos !== words.length) throw Error(`Unexpected “${words[pos]}”.`);
  return result;
}

export function generateMachine(formula: Formula, n: number, boundary?: Machine["boundary"]): Machine {
  const { start, next, accept } = formula;
  if (!/^\d+$/.test(start) || !Number.isSafeInteger(Number(start)))
    throw Error("Start with a nonnegative integer.");
  const transition = expression(next, true, n),
    final = expression(accept, false, n);
  const m: Machine = { states: [], transitions: [], examples: [], boundary };
  const ids = new Map<number, number>();
  const id = (state: number) => {
    if (!ids.has(state)) {
      if (ids.size >= maxMachineStates)
        throw Error("Over 4,096 states. Bound s with a limit or a remainder.");
      ids.set(state, ids.size);
      m.states.push({ name: String(state), start: state === Number(start), accept: !!final(state, 0) });
    }
    return ids.get(state)!;
  };
  id(Number(start));
  // Iteration includes newly discovered states, stopping at the fixed point.
  for (const [s, from] of ids) {
    const sets = new Map<number, string>();
    for (let d = boundary === "symbol" ? 0 : 1; d <= n; d++) {
      const target = transition(s, d);
      if (target === -1) continue;
      if (target < 0) throw Error(`s = ${s}, d = ${d} returned ${target}. Use -1 to reject.`);
      const to = id(target);
      if (!d) m.transitions.push({ from, to, on: "|" });
      else sets.set(to, (sets.get(to) ?? "") + d.toString(17).toUpperCase());
    }
    for (const [to, on] of sets) m.transitions.push({ from, to, on: on.length === n ? "*" : on });
    if (m.transitions.length > maxMachineArcs)
      throw Error("Over 65,536 transitions. Reduce the number of distinct states.");
  }
  if (m.states.length > 128 || m.transitions.length > 2048) m.wide = true;
  return m;
}
