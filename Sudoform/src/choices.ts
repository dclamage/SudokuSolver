import { acceptsCount } from "./blocks.js";
import { type Puzzle, type ElementSpec } from "./model.js";
import { type Rule, type Board, bit, low, size, digit, binary, compileElement } from "./rules.js";

// A branch can expand to several propagators. They must succeed together,
// and no tentative eliminations may escape into another branch.
export function choiceRules(p: Puzzle, group: NonNullable<ElementSpec["group"]>, withHouses = false): Rule[] {
  const branches = group.children.map((child) => {
    const rules = compileElement(p, child, withHouses);
    return { rules, cells: [...new Set(rules.flatMap((r) => r.cells))] };
  });
  if (group.join === "all") return branches.flatMap((b) => b.rules);
  const cells = [...new Set(branches.flatMap((b) => b.cells))];
  const scratch = new Uint16Array(Math.max(p.n * p.n, ...cells.map((i) => i + 1)));
  const allowed = Array.from({ length: branches.length + 1 }, (_, i) =>
    acceptsCount(group, i, branches.length),
  );
  // Compile small relations once. This also provides exact negative support
  // and ordinary weak links for one- and two-cell choices.
  if (cells.length <= 2) {
    const [i, j] = cells;
    const test = (a: number, b: number) => {
      let count = 0;
      for (const branch of branches) {
        if (i !== undefined) scratch[i] = bit(a);
        if (j !== undefined) scratch[j] = bit(b);
        if (branch.rules.every((r) => r.filter(scratch))) count++;
      }
      return allowed[count];
    };
    if (cells.length === 2) return [binary(p.n, test)(i, j)];
    if (!cells.length) return [{ cells, filter: () => test(0, 0) }];
    let mask = 0;
    for (let a = 1; a <= p.n; a++) if (test(a, 0)) mask |= bit(a);
    return [{ cells, filter: (b) => !!(b[i] &= mask) }];
  }
  // An OR of individual candidate tests is a clause. Repeated tests
  // on the same cell share a mask. Only the last live cell can be forced.
  if (group.join === "any" && group.children.every((e) => e.kind === "values" && e.cells.length === 1)) {
    const masks = new Uint16Array(scratch.length);
    for (const e of group.children) for (const d of e.numbers!) masks[e.cells[0]] |= bit(d);
    return [
      {
        cells,
        filter(b) {
          let last = -1;
          for (const i of cells)
            if (b[i] & masks[i]) {
              if (last !== -1) return true;
              last = i;
            }
          if (last < 0) return false;
          b[last] &= masks[last];
          return true;
        },
      },
    ];
  }
  const lost = new Uint16Array(cells.length * 16);
  const base = new Uint16Array(scratch.length);
  cells.forEach((i, j) => (base[i] = j * 16));
  return [
    {
      cells,
      filter(b: Board) {
        lost.fill(0);
        let required = 0,
          possible = 0;
        for (const child of branches) {
          let fixed = true;
          for (const i of child.cells) {
            scratch[i] = b[i];
            if (size[b[i]] > 1) fixed = false;
          }
          let ok = true;
          for (const r of child.rules)
            if (!r.filter(scratch)) {
              ok = false;
              break;
            }
          if (!ok) continue;
          possible++;
          if (fixed && group.join === "any") return true;
          if (fixed) required++;
          else
            for (const i of child.cells)
              for (let m = b[i] & ~scratch[i]; m; m &= m - 1) lost[base[i] + digit(low(m)) - 1]++;
        }
        // The interval can overestimate what overlapping branches can do.
        // It collapses to the exact truth count on every complete assignment.
        let minimum = required;
        while (minimum <= possible && !allowed[minimum]) minimum++;
        if (minimum > possible) return false;
        if (minimum === required) return true;
        for (const i of cells) {
          for (let m = b[i]; m; m &= m - 1)
            if (possible - lost[base[i] + digit(low(m)) - 1] < minimum) b[i] &= ~low(m);
          if (!b[i]) return false;
        }
        return true;
      },
    },
  ];
}
