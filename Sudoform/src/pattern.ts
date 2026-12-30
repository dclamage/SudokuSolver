import type { Rule } from "./rules.js";

// Build a position automaton. Each digit test gets a state. The low bit
// represents the start, leaving 31 states for consuming symbols. Reading
// a digit moves to any matching test reachable from the current states.
interface Fragment {
  first: number;
  last: number;
  nullable: boolean;
}

export function patternRule(pattern: string, n: number, cells: number[]): Rule {
  if (typeof pattern !== "string" || !pattern.length || pattern.length > 256)
    throw Error("Use a digit pattern of 1 to 256 characters.");
  const source = pattern.toUpperCase().replace(/\s/g, "");
  const follow = new Uint32Array(32),
    tests = new Uint16Array(32);
  let pos = 0,
    count = 0;
  const peek = (): string => source[pos] ?? "";
  function connect(from: number, to: number) {
    for (let m = from; m; m &= m - 1) follow[31 - Math.clz32(m & -m)] |= to;
  }
  function readDigit() {
    const d = parseInt(source[pos++], 17);
    if (!d || d > n) throw Error(`Expected a grid digit at position ${pos}.`);
    return 1 << (d - 1);
  }
  function atom(): Fragment {
    if (peek() === "(") {
      pos++;
      const f = expression();
      if (peek() !== ")") throw Error("Close the group with a parenthesis.");
      pos++;
      return f;
    }
    let test = 0;
    if (peek() === "[") {
      pos++;
      while (peek() && peek() !== "]") test |= readDigit();
      if (!test || peek() !== "]") throw Error("Enclose a list of digits in brackets.");
      pos++;
    } else if (peek() === ".") {
      pos++;
      test = (1 << n) - 1;
    } else test = readDigit();
    if (++count > 31) throw Error("Use at most 31 digit tests. A bracketed group counts as one.");
    tests[count] = test;
    return { first: 1 << count, last: 1 << count, nullable: false };
  }
  function sequence(): Fragment {
    let part: Fragment | undefined;
    while (peek() && peek() !== "|" && peek() !== ")") {
      const term = atom();
      const op = peek();
      if (op === "*" || op === "+" || op === "?") {
        pos++;
        if (op !== "?") connect(term.last, term.first);
        if (op !== "+") term.nullable = true;
      }
      if (part) {
        connect(part.last, term.first);
        part = {
          first: part.first | (part.nullable ? term.first : 0),
          last: term.last | (term.nullable ? part.last : 0),
          nullable: part.nullable && term.nullable,
        };
      } else part = term;
    }
    if (!part) throw Error("Each alternative needs at least one digit test.");
    return part;
  }
  function expression(): Fragment {
    const f = sequence();
    while (peek() === "|") {
      pos++;
      const next = sequence();
      f.first |= next.first;
      f.last |= next.last;
      f.nullable ||= next.nullable;
    }
    return f;
  }
  const { first, last } = expression();
  if (pos !== source.length) throw Error("Unexpected closing parenthesis.");
  follow[0] = first;
  const prefix = new Uint32Array(cells.length + 1);
  prefix[0] = 1;
  return {
    cells,
    filter(b) {
      for (let j = 0; j < cells.length; j++) {
        let next = 0,
          matched = 0;
        for (let m = prefix[j]; m; m &= m - 1) next |= follow[31 - Math.clz32(m & -m)];
        for (let m = next; m; m &= m - 1) {
          const state = m & -m;
          if (tests[31 - Math.clz32(state)] & b[cells[j]]) matched |= state;
        }
        if (!matched) return false;
        prefix[j + 1] = matched;
      }
      // Intersect reachable prefixes with accepting suffixes. Every surviving
      // digit is on a complete matching path through the current line.
      let live = prefix[cells.length] & last;
      if (!live) return false;
      for (let j = cells.length - 1; j >= 0; j--) {
        let mask = 0,
          previous = 0;
        for (let m = live; m; m &= m - 1) mask |= tests[31 - Math.clz32(m & -m)];
        b[cells[j]] &= mask;
        for (let m = prefix[j]; m; m &= m - 1) {
          const state = m & -m;
          if (follow[31 - Math.clz32(state)] & live) previous |= state;
        }
        live = previous;
      }
      return true;
    },
  };
}
