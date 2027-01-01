import { type Puzzle, type ElementSpec, range } from "./model.js";
import { sumLine } from "./sum-line.js";
import { type GroupRecipe, isSumLine } from "./recipe.js";
import { type Rule, type Board, bit, low, digit, size, distinct, binary, equation, compileElement } from "./rules.js";
import { compareTotals } from "./sum-support.js";
import { splitAt, regionCuts } from "./segments.js";

function advance(r: GroupRecipe, total: number, d: number) {
  switch (r.calc) {
    case "sum":
      return total + d;
    case "length":
      return total + 1;
    case "odd":
      return total + (d % 2);
    case "even":
      return total + 1 - (d % 2);
    case "min":
      return total ? Math.min(total, d) : d;
    case "max":
      return Math.max(total, d);
    case "product":
      return (total || 1) * d;
    default:
      throw Error("Choose a numeric aggregate.");
  }
}
function matches(r: GroupRecipe, value: number, a: number, b: number) {
  switch (r.compare) {
    case "target":
      return b === value;
    case "same":
      return a === b;
    case "rise":
      return b - a === value;
    case "gap":
      return Math.abs(b - a) === value;
  }
}
function possible(r: GroupRecipe, value: number, x: number) {
  return (
    r.compare !== "target" || r.calc === "min" || (x <= value && (r.calc !== "product" || value % x === 0))
  );
}

// On a complete sequence keep one witness per (end, last aggregate). Earlier
// groups cannot influence future comparisons. Empty groups are never added.
export function partition(ds: number[], r: GroupRecipe, value: number) {
  const at = range(ds.length + 1).map(() => new Map<number, number[]>());
  at[0].set(-1, []);
  for (let start = 0; start < ds.length; start++) {
    if (!at[start].size) continue;
    let total = 0;
    for (let end = start + 1; end <= ds.length; end++) {
      total = advance(r, total, ds[end - 1]);
      if (!possible(r, value, total)) break;
      if (start === 0 && end === ds.length && r.compare !== "target") continue;
      for (const [last, cuts] of at[start]) {
        if (r.compare === "target" ? total !== value : last >= 0 && !matches(r, value, last, total)) continue;
        if (!at[end].has(total)) at[end].set(total, start ? [...cuts, start] : cuts);
        break;
      }
    }
  }
  return at[ds.length].values().next().value;
}

// Traverse partial sums forward, then keep digits on paths to accepting states.
// In inferred mode a state carries the previous completed total as well. The
// first segment has no predecessor, represented by the high part being zero.
function accumulated(cells: number[], r: GroupRecipe, value: number): Rule {
  const infer = r.split === "infer",
    base = 8192;
  const states = range(cells.length + 1).map(() => new Set<number>());
  const support = new Uint16Array(cells.length);
  function step(state: number, d: number, cut: boolean) {
    let last = Math.floor(state / base) - 1,
      total = state % base;
    if (cut) {
      if (
        !infer ||
        (r.compare === "target" && total !== value) ||
        (r.compare !== "target" && last >= 0 && !matches(r, value, last, total))
      )
        return -1;
      last = r.compare === "target" ? -1 : total;
      total = 0;
    }
    const x = advance(r, total, d);
    if (!possible(r, value, x)) return -1;
    if (last >= 0 && r.calc !== "min" && x > last + (r.compare === "same" ? 0 : value)) return -1;
    return (last + 1) * base + x;
  }
  return {
    cells,
    filter(b) {
      if (infer && cells.every((i) => size[b[i]] === 1))
        return !!partition(
          cells.map((i) => digit(b[i])),
          r,
          value,
        );
      states[0].clear();
      states[0].add(0);
      let visits = 0;
      for (let i = 0; i < cells.length; i++) {
        const next = states[i + 1];
        next.clear();
        for (const state of states[i])
          for (let m = b[cells[i]]; m; m &= m - 1) {
            // Limit speculative work on long open lines. Complete lines are always checked.
            if (++visits > 60000) return true;
            const d = digit(low(m)),
              same = step(state, d, false);
            if (same >= 0) next.add(same);
            if (infer && i) {
              const cut = step(state, d, true);
              if (cut >= 0) next.add(cut);
            }
          }
        if (!next.size) return false;
      }
      const final = states[cells.length];
      for (const s of final) {
        const last = Math.floor(s / base) - 1;
        if ((r.compare !== "target" && last < 0) || !matches(r, value, last, s % base)) final.delete(s);
      }
      if (!final.size) return false;
      for (let i = cells.length - 1; i >= 0; i--) {
        let mask = 0;
        for (const state of states[i]) {
          let accepted = false;
          for (let m = b[cells[i]]; m; m &= m - 1) {
            const d = digit(low(m));
            if (
              states[i + 1].has(step(state, d, false)) ||
              (infer && i && states[i + 1].has(step(state, d, true)))
            ) {
              mask |= low(m);
              accepted = true;
            }
          }
          if (!accepted) states[i].delete(state);
        }
        if (!(support[i] = mask)) return false;
      }
      for (let i = 0; i < cells.length; i++) b[cells[i]] &= support[i];
      return true;
    },
  };
}

function compareRuns(left: number[], right: number[], r: GroupRecipe, v: number): Rule {
  const cells = [...new Set([...left, ...right])];
  const runs = [left, right];
  const layers = runs.map((run) => range(run.length + 1).map(() => new Set<number>()));
  return {
    cells,
    filter(b: Board) {
      for (let k = 0; k < 2; k++) {
        const run = runs[k],
          states = layers[k];
        states[0].clear();
        states[0].add(0);
        for (let j = 0; j < run.length; j++) {
          const next = states[j + 1];
          next.clear();
          for (const s of states[j])
            for (let m = b[run[j]]; m; m &= m - 1) next.add(advance(r, s, digit(low(m))));
        }
      }
      const a = layers[0].at(-1)!,
        z = layers[1].at(-1)!;
      const diff = r.compare === "same" ? 0 : v;
      for (const t of a) if (!z.has(t + diff) && !(r.compare === "gap" && z.has(t - diff))) a.delete(t);
      for (const t of z) if (!a.has(t - diff) && !(r.compare === "gap" && a.has(t + diff))) z.delete(t);
      if (!a.size || !z.size) return false;
      // Overlapping windows share board cells. Project each side independently,
      // then let the scheduler revisit both after a shared cell changes.
      for (let k = 0; k < 2; k++) {
        const run = runs[k],
          states = layers[k];
        for (let j = run.length - 1; j >= 0; j--) {
          let mask = 0;
          for (const s of states[j]) {
            let ok = false;
            for (let m = b[run[j]]; m; m &= m - 1)
              if (states[j + 1].has(advance(r, s, digit(low(m))))) {
                mask |= low(m);
                ok = true;
              }
            if (!ok) states[j].delete(s);
          }
          if (!(b[run[j]] &= mask)) return false;
        }
      }
      return true;
    },
  };
}
export function groupRules(
  p: Puzzle,
  e: ElementSpec,
  r: GroupRecipe,
  compile: typeof compileElement,
): Rule[] {
  const c = e.cells,
    v = e.value ?? 0;
  const rules: Rule[] = r.distinct ? [distinct(c, p.n)] : [];
  if (isSumLine(r)) {
    if (c.length === 2 && v > p.n) return [...rules, binary(p.n, (a, b) => a + b === v)(c[0], c[1])];
    return [...rules, sumLine(c, v, r.shape === "loop")];
  }
  if (r.split === "infer") return [...rules, accumulated(c, r, v)];
  const runs =
    r.split === "window"
      ? range(c.length - r.span + 1).map((i) => c.slice(i, i + r.span))
      : splitAt(c, r.split === "regions" ? regionCuts(c, p.regions) : (e.cuts ?? []));
  for (let j = 0; j < runs.length; j++) {
    const run = runs[j];
    if (r.calc === "renban" || r.calc === "nabner") rules.push(...compile(p, { kind: r.calc, cells: run }));
    else if (r.compare === "target")
      rules.push(r.calc === "sum" ? equation(run, [], v, r.distinct) : accumulated(run, r, v));
    else if (j) {
      const prev = runs[j - 1];
      if (r.calc === "sum") {
        const left = prev.filter((i) => !run.includes(i));
        const right = run.filter((i) => !prev.includes(i));
        const delta = r.compare === "same" ? 0 : v;
        const absolute = r.compare === "gap";
        if (left.length === 1 && right.length === 1)
          rules.push(binary(p.n, (a, b) => (absolute ? Math.abs(b - a) : b - a) === delta)(left[0], right[0]));
        else rules.push(compareTotals(p.n, left, right, delta, absolute, r.distinct));
      } else rules.push(compareRuns(prev, run, r, v));
    }
  }
  if (r.compare !== "target" && runs.length < 2) rules.push({ cells: c, filter: () => false });
  return rules;
}
export function testGroups(p: Puzzle, e: ElementSpec, ds: number[]) {
  const r = e.recipe as GroupRecipe;
  const cells = range(ds.length);
  const regions = e.cells.length === ds.length ? e.cells.map((i) => p.regions[i]) : p.regions;
  const test = { ...e, cells };
  if (r.split === "window" && (!Number.isInteger(r.span) || r.span < 1 || r.span > ds.length))
    throw Error("Choose a valid window size.");
  // A loop may start in the middle of a segment. Show a real boundary
  // first and identify where the rotated example starts in the input.
  let start = 0;
  if (r.shape === "loop") {
    if (ds.length < 3) throw Error("Test at least three digits on a loop.");
    for (let i = 0; i < ds.length; i++) {
      const order = ds.slice(i).concat(ds.slice(0, i));
      if (partition(order, r, e.value!)) {
        start = i;
        ds = order;
        break;
      }
    }
  }
  const cuts =
    r.split === "infer"
      ? partition(ds, r, e.value ?? 0)
      : r.split === "regions"
        ? regionCuts(cells, regions)
        : (e.cuts ?? []);
  const ok = groupRules({ ...p, regions }, test, r, compileElement).every((rule) =>
    rule.filter(Uint16Array.from(ds, bit)),
  );
  const runs =
    r.split === "window"
      ? range(ds.length - r.span + 1).map((i) => ds.slice(i, i + r.span))
      : splitAt(ds, cuts ?? []);
  const totals =
    cuts && r.calc !== "nabner" && r.calc !== "renban"
      ? runs.map((run) => run.reduce((a, b) => advance(r, a, b), 0))
      : [];
  return { ok, cuts, totals, start };
}
