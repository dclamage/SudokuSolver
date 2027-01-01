import { combine, constant, linearInput, type Comparison, type Linear } from "./signed-sum.js";
import { binary } from "./formula.js";

export interface LinkContext {
  values: Uint8Array;
  key: number[];
  n: number;
  addresses: number[];
  regions: number[];
  i: number;
  d: number;
  cell: number;
}
type Token = ((v: LinkContext) => number) & {
  linear?: Linear;
  comparison?: { form: Linear; op: Comparison };
};
function linear(fn: Token, form: Linear | undefined): Token {
  fn.linear = form;
  return fn;
}
const pure: Record<string, [number, number, (args: number[]) => number]> = {
  abs: [1, 1, (a) => Math.abs(a[0])],
  min: [2, 32, (a) => Math.min(...a)],
  max: [2, 32, (a) => Math.max(...a)],
  different: [2, 32, (a) => +(new Set(a).size === a.length)],
  hits: [1, 32, (a) => a.reduce((k, x) => k + Number(!!x), 0)],
};
const locals: Record<string, Token> = {
  i: (v) => v.i,
  d: (v) => v.d,
  row: (v) => Math.floor(v.addresses[v.cell] / v.n) + 1,
  col: (v) => (v.addresses[v.cell] % v.n) + 1,
  box: (v) => v.regions[v.addresses[v.cell]] + 1,
};
export const reserved = [...Object.keys(locals), "n"];
const invalid = Symbol("outside safe integer range");
function safe(k: number) {
  if (!Number.isSafeInteger(k)) throw invalid;
  return k;
}
// Input letters refer to ordered sets of relative cell indices. This
// parser builds bounded arithmetic and collection operations only.
export function linkExpression(
  src: string,
  inputs: number[][],
  names: string[],
  order?: number,
  flags?: boolean[],
) {
  if (src.length > 480) throw Error("Limit each check to 480 characters.");
  const words = src.match(/[a-zA-Z_]\w*|\d+|==|!=|>=|<=|&&|\|\||\S/g) ?? [];
  let pos = 0,
    local = false;
  const cells = new Set<number>(),
    unknowns = new Set<number>();
  const take = (x: string) => words[pos] === x && !!++pos;
  function expect(x: string) {
    if (!take(x)) throw Error("Expected " + x + " near " + (words[pos] ?? "the end") + ".");
  }
  function input(name: string) {
    if (!/^[A-Z]$/.test(name) || !inputs[name.charCodeAt(0) - 65])
      throw Error("Choose input " + name + " first.");
    return inputs[name.charCodeAt(0) - 65];
  }
  function call(name: string): Token {
    expect("(");
    if (Object.hasOwn(pure, name)) {
      const [lo, hi, fn] = pure[name],
        args: Token[] = [];
      do {
        args.push(parse());
      } while (take(","));
      expect(")");
      if (args.length < lo || args.length > hi) throw Error("Check the number of arguments to " + name + ".");
      const list = Array(args.length).fill(0);
      return (v) => {
        for (let k = 0; k < args.length; k++) list[k] = args[k](v);
        return fn(list);
      };
    }
    const id = words[pos++];
    const group = input(id);
    if (name === "len") {
      expect(")");
      return linear(() => group.length, constant(group.length));
    }
    group.forEach((i) => cells.add(i));
    if (name === "at") {
      expect(",");
      const index = parse();
      expect(")");
      const fixed = index.linear;
      const i = fixed && !fixed.terms.length ? fixed.offset - 1 : undefined;
      return linear(
        (v) => v.values[group[index(v) - 1]] ?? 0,
        i === undefined ? undefined : group[i] === undefined ? constant(0) : linearInput([group[i]]),
      );
    }
    if (name === "pair") {
      if (group.length !== 2) throw Error("pair needs a two-cell input.");
      expect(",");
      const which = parse();
      expect(")");
      return (v) => {
        const x = v.values[group[0]],
          y = v.values[group[1]];
        switch (which(v)) {
          case 1:
            return +(Math.abs(x - y) === 1);
          case 2:
            return +(x === 2 * y || y === 2 * x);
          case 3:
            return +(x + y === 5);
          case 4:
            return +(x + y === 10);
          default:
            return 0;
        }
      };
    }
    if (name === "inversions") {
      const skip: Token = take(",") ? parse() : () => 0;
      expect(")");
      return (v) => {
        let total = 0;
        const blank = skip(v);
        for (let j = 0; j < group.length; j++) {
          const a = v.values[group[j]];
          if (a !== blank)
            for (let k = j + 1; k < group.length; k++) {
              const b = v.values[group[k]];
              if (b !== blank && a > b) total++;
            }
        }
        return total;
      };
    }
    if (name === "number" || name === "unique" || name === "countDistinct") {
      expect(")");
      return linear(
        (v) => {
          let out = 0, different = 0;
          for (const i of group) {
            const d = v.values[i];
            if (name === "number") out = safe(10 * out + d);
            else {
              const m = 1 << (d - 1);
              if (m & out) {
                if (name === "unique") return 0;
                continue;
              }
              different++;
              out |= m;
            }
          }
          return name === "number" ? out : name === "countDistinct" ? different : 1;
        },
        name === "number" ? linearInput(group, true) : undefined,
      );
    }
    if (name === "sum" && take(")"))
      return linear((v) => {
        let s = 0;
        for (const i of group) s += v.values[i];
        return s;
      }, linearInput(group));
    if (!["all", "any", "count", "sum"].includes(name)) throw Error("Unknown function " + name + ".");
    if (local) throw Error("Use one collection loop at a time.");
    expect(",");
    const start = pos;
    local = true;
    const test = parse();
    local = false;
    expect(")");
    // Binary inputs read 1 for present and 2 for absent. Preserve the
    // user-facing count syntax while folding it into the same equation.
    let form: Linear | undefined;
    if (name === "count" && flags?.[id.charCodeAt(0) - 65]) {
      const predicate = words.slice(start, pos - 1).join("");
      if (predicate === "d==1") form = combine(constant(2 * group.length), linearInput(group)!, "-");
      if (predicate === "d==2") form = combine(linearInput(group)!, constant(group.length), "-");
    }
    return linear((v) => {
      let out = 0;
      for (let k = 0; k < group.length; k++) {
        v.i = k + 1;
        v.cell = group[k];
        v.d = v.values[v.cell];
        const x = test(v);
        if (name === "all" && !x) return 0;
        if (name === "any" && x) return 1;
        if (name === "sum") out = safe(out + x);
        if (name === "count" && x) out++;
      }
      return name === "all" ? 1 : out;
    }, form);
  }
  function parse(min = 0): Token {
    const token = words[pos++];
    let left: Token;
    if (token === "(") {
      left = parse();
      expect(")");
    } else if (token === "-" || token === "!") {
      const node = parse(7);
      left = linear(
        (v) => (token === "-" ? -node(v) : +!node(v)),
        token === "-" && node.linear ? combine(constant(0), node.linear, "-") : undefined,
      );
    } else if (/^\d+$/.test(token)) {
      const k = Number(token);
      if (!Number.isSafeInteger(k)) throw Error("Use smaller numbers.");
      left = linear(() => k, constant(k));
    } else if (token === "n") left = linear((v) => v.n, order ? constant(order) : undefined);
    else if (local && Object.hasOwn(locals, token)) left = locals[token];
    else if (/^[A-Z]\d*$/.test(token)) {
      const group = input(token[0]);
      const j = token.length > 1 ? Number(token.slice(1)) - 1 : 0;
      if (group[j] === undefined) throw Error("Choose more cells for " + token[0] + ".");
      cells.add(group[j]);
      left = linear((v) => v.values[group[j]], linearInput([group[j]]));
    } else if (names.includes(token)) {
      const j = names.indexOf(token);
      unknowns.add(j);
      left = (v) => v.key[j];
    } else if (token && words[pos] === "(") left = call(token);
    else throw Error("Unrecognized value " + (token ?? "at end") + ".");
    while (Object.hasOwn(binary, words[pos]) && binary[words[pos]][0] >= min) {
      const op = words[pos++],
        [priority, fn] = binary[op],
        a = left,
        b = parse(priority + 1);
      left =
        op === "&&"
          ? (v) => +(!!a(v) && !!b(v))
          : op === "||"
            ? (v) => +(!!a(v) || !!b(v))
            : (v) => safe(fn(a(v), b(v)));
      if (a.linear && b.linear) {
        if (op === "+" || op === "-" || op === "*") left.linear = combine(a.linear, b.linear, op);
        else if (["==", "!=", "<", ">", "<=", ">="].includes(op)) {
          const form = combine(a.linear, b.linear, "-");
          if (form) left.comparison = { form, op: op as Comparison };
        }
      }
    }
    if (!min && take("?")) {
      const test = left,
        yes = parse();
      expect(":");
      const no = parse();
      left = (v) => (test(v) ? yes(v) : no(v));
    }
    return left;
  }
  const expression = parse();
  if (pos !== words.length) throw Error("Unexpected " + words[pos] + ".");
  return {
    comparison: expression.comparison,
    cells: [...cells],
    unknowns: [...unknowns],
    test(v: LinkContext) {
      try {
        return !!expression(v);
      } catch (error) {
        if (error === invalid) return false;
        throw error;
      }
    },
  };
}
