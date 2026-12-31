import { anyBranch } from "./choices.js";
import { deterministic } from "./deterministic.js";
import type { ElementSpec } from "./model.js";
import { digit, low, type Rule } from "./rules.js";

type DFA = NonNullable<ReturnType<typeof deterministic>>;

// For each first digit X, look up all possible Z given a mask of Y,
// and conversely all Y given a mask of Z. Both tables use the same
// accepted triples, including any pair exclusions from shared houses.
function build(n: number, machine: DFA, xy: boolean, xz: boolean, yz: boolean) {
  const { start, next, accept } = machine;
  const width = 1 << n;
  const forward = new Uint16Array(n * width);
  const reverse = new Uint16Array(n * width);
  for (let x = 0; x < n; x++) {
    const offset = x * width;
    for (let y = 0; y < n; y++) {
      if (xy && x === y) continue;
      const state = next[next[start * n + x] * n + y];
      for (let z = 0; z < n; z++) {
        if ((xz && x === z) || (yz && y === z) || !accept[next[state * n + z]]) continue;
        forward[offset + (1 << y)] |= 1 << z;
        reverse[offset + (1 << z)] |= 1 << y;
      }
    }
    for (let m = 3; m < width; m++) {
      const one = offset + low(m);
      const rest = offset + (m & (m - 1));
      forward[offset + m] = forward[one] | forward[rest];
      reverse[offset + m] = reverse[one] | reverse[rest];
    }
  }
  return { forward, reverse };
}

export function threeCellMachines(n: number, units: Rule[]) {
  const tables = new Map<string, ReturnType<typeof build>>();
  const different = (i: number, j: number) => units.some((u) => u.cells.includes(i) && u.cells.includes(j));
  function compile(e: ElementSpec): Rule | undefined {
    const { cells } = e;
    if (cells.length !== 3 || new Set(cells).size !== 3) return;
    const a = deterministic(e, n);
    if (!a) return;
    const [i, j, k] = cells;
    const xy = different(i, j),
      xz = different(i, k),
      yz = different(j, k);
    const key = [xy, xz, yz, a.start, a.accept.join(""), a.next.join()].join("/");
    let tablesForRule = tables.get(key);
    if (!tablesForRule) {
      // Keep the lookup arrays below 1 MiB per solver even with nine digits.
      if (tables.size >= 48) return;
      tablesForRule = build(n, a, xy, xz, yz);
      tables.set(key, tablesForRule);
    }
    const { forward, reverse } = tablesForRule;
    return {
      cells,
      filter(b) {
        const y = b[j],
          z = b[k];
        let xs = 0,
          ys = 0,
          zs = 0;
        for (let m = b[i]; m; m &= m - 1) {
          const x = low(m);
          const offset = (digit(x) - 1) << n;
          const support = forward[offset + y] & z;
          if (!support) continue;
          xs |= x;
          ys |= reverse[offset + z];
          zs |= support;
        }
        if (!xs) return false;
        b[i] = xs;
        b[j] &= ys;
        b[k] = zs;
        return true;
      },
    };
  }

  return (e: ElementSpec): Rule | undefined => {
    if (e.kind === "machine") return compile(e);
    const g = e.group;
    if (g?.join !== "any" || !g.children.every((c) => c.kind === "machine" && c.cells.length === 3)) return;
    const branches: Rule[][] = [];
    for (const child of g.children) {
      const rule = compile(child);
      if (!rule) return;
      branches.push([rule]);
    }
    const cells = [...new Set(branches.flatMap(([r]) => r.cells))];
    return anyBranch(cells, branches, new Uint16Array(Math.max(n * n, ...cells.map((i) => i + 1))));
  };
}
