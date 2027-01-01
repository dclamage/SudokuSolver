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
  // Split a wide candidate mask into bytes. The two lookups OR
  // together exactly, and even 16 symbols need only 32 KiB per table pair.
  const wide = n > 9;
  const width = wide ? 512 : 1 << n;
  const slot = (d: number) => (wide && d >= 8 ? 256 + (1 << (d - 8)) : 1 << d);
  const forward = new Uint16Array(n * width);
  const reverse = new Uint16Array(n * width);
  for (let x = 0; x < n; x++) {
    const offset = x * width;
    for (let y = 0; y < n; y++) {
      if (xy && x === y) continue;
      const state = next[next[start * n + x] * n + y];
      for (let z = 0; z < n; z++) {
        if ((xz && x === z) || (yz && y === z) || !accept[next[state * n + z]]) continue;
        forward[offset + slot(y)] |= 1 << z;
        reverse[offset + slot(z)] |= 1 << y;
      }
    }
    const span = wide ? 256 : width;
    for (let start = offset; start < offset + width; start += span)
      for (let m = 3; m < span; m++) {
        const one = start + low(m);
        const rest = start + (m & (m - 1));
        forward[start + m] = forward[one] | forward[rest];
        reverse[start + m] = reverse[one] | reverse[rest];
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
      // At most 864 KiB for nine digits, or 1.5 MiB for 16.
      if (tables.size >= 48) return;
      tablesForRule = build(n, a, xy, xz, yz);
      tables.set(key, tablesForRule);
    }
    const { forward, reverse } = tablesForRule;
    const wide = n > 9;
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
          const offset = (digit(x) - 1) << (wide ? 9 : n);
          const support =
            (wide ? forward[offset + (y & 255)] | forward[offset + 256 + (y >>> 8)] : forward[offset + y]) &
            z;
          if (!support) continue;
          xs |= x;
          ys |= wide ? reverse[offset + (z & 255)] | reverse[offset + 256 + (z >>> 8)] : reverse[offset + z];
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
