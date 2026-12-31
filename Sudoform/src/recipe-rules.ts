import { type ElementSpec, type Puzzle, geometry, range } from "./model.js";
import { markerFamily, undecidedEdges } from "./undecided.js";
import {
  type Rule,
  type Board,
  bit,
  low,
  digit,
  binary,
  distinct,
  equation,
  compileElement,
} from "./rules.js";
import {
  type Amount,
  type PairRecipe,
  type NeighborRecipe,
  type IndexRecipe,
  offset,
  neighbors,
  edgeKey,
  eligible,
  pairTable,
  isStamp,
} from "./recipe.js";
import { groupRules } from "./group-rules.js";

function accepts(amount: Amount, count: number, min: number, max: number, total: number) {
  switch (amount) {
    case "any":
      return max > 0;
    case "none":
      return min === 0;
    case "every":
      return max === total;
    case "exact":
      return min <= count && max >= count;
    case "min":
      return max >= count;
    case "max":
      return min <= count;
  }
}

// Each neighbor occurs at most once. For a fixed anchor digit, the achievable
// number of matches is the entire interval from forced to possible matches.
function around(n: number, anchor: number, r: PairRecipe | NeighborRecipe, table?: number[]): Rule {
  const targets =
    r.type === "neighbors" ? r.tests.map((t) => offset(n, anchor, t.x, t.y)) : neighbors(n, anchor, r);
  const cells = [anchor, ...targets.filter((i) => i >= 0)];
  const masks = r.type === "neighbors" ? r.tests.map((t) => bit(t.digit)) : undefined;
  const support = new Uint16Array(targets.length);
  const distances =
    r.type === "pair" && r.move === "taxi"
      ? targets.map(
          (i) => Math.abs((i % n) - (anchor % n)) + Math.abs(Math.floor(i / n) - Math.floor(anchor / n)),
        )
      : undefined;
  return {
    cells,
    filter(b) {
      const trigger = r.trigger ? bit(r.trigger) : 65535;
      let valid = b[anchor] & ~trigger;
      if (!(b[anchor] & trigger)) return true;
      support.fill(valid ? 65535 : 0);
      for (let m = b[anchor] & trigger; m; m &= m - 1) {
        const d = digit(low(m)),
          mask = table?.[d - 1] ?? 0;
        let min = 0,
          max = 0,
          total = 0;
        for (let j = 0; j < targets.length; j++) {
          if (distances && distances[j] !== d) continue;
          total++;
          const i = targets[j];
          if (i < 0) continue;
          const allowed = masks?.[j] ?? mask;
          if (b[i] & allowed) max++;
          if (!(b[i] & ~allowed)) min++;
        }
        if (!accepts(r.amount, r.count, min, max, total)) continue;
        valid |= bit(d);
        for (let j = 0; j < targets.length; j++) {
          const i = targets[j];
          if (i < 0) continue;
          if (distances && distances[j] !== d) {
            support[j] |= b[i];
            continue;
          }
          const allowed = masks?.[j] ?? mask;
          const yes = b[i] & allowed,
            no = b[i] & ~allowed;
          if (!yes || !no) {
            support[j] |= b[i];
            continue;
          }
          if (accepts(r.amount, r.count, min + 1, max, total)) support[j] |= yes;
          if (accepts(r.amount, r.count, min, max - 1, total)) support[j] |= no;
        }
      }
      if (!(b[anchor] = valid)) return false;
      for (let j = 0; j < targets.length; j++)
        if (targets[j] >= 0 && !(b[targets[j]] &= support[j])) return false;
      return true;
    },
  };
}

function pairs(p: Puzzle, e: ElementSpec, r: PairRecipe) {
  const { n } = p,
    table = pairTable(r, n),
    rules: Rule[] = [];
  const test = (a: number, b: number) => !!(table[a - 1] & bit(b));
  const yes = binary(n, test),
    no = binary(n, (a, b) => !test(a, b));
  const c = e.cells;
  if (r.scope === "edge") {
    const covered = new Set<number>();
    for (const [i, j] of e.marks!) {
      rules.push(yes(i, j));
      covered.add(edgeKey(i, j));
    }
    if (r.negative) {
      for (const edge of undecidedEdges(p, markerFamily(e)!)) covered.add(edgeKey(...edge));
      if (r.family)
        for (const other of p.elements)
          if (isStamp(other.recipe) && other.recipe.family === r.family)
            for (const [a, b] of other.marks!) covered.add(edgeKey(a, b));
      for (let i = 0; i < n * n; i++)
        for (const j of neighbors(n, i, { ...r, move: "orthogonal" }))
          if (j > i && eligible(r.area, p.regions, n, i, j) && !covered.has(edgeKey(i, j)))
            rules.push(no(i, j));
    }
  } else if (r.scope === "global") {
    if (r.move === "taxi" && r.amount === "every" && !r.trigger) {
      // A pair at distance k is restricted only when at least one endpoint is k.
      const at = range(n + 1).map((k) => binary(n, (a, b) => (a !== k && b !== k) || test(a, b)));
      for (let i = 0; i < n * n; i++)
        for (const j of neighbors(n, i, r))
          if (i < j)
            rules.push(
              at[Math.abs((i % n) - (j % n)) + Math.abs(Math.floor(i / n) - Math.floor(j / n))](i, j),
            );
    } else if (r.amount === "every" && !r.trigger) {
      for (let i = 0; i < n * n; i++)
        for (const j of neighbors(n, i, r)) if (i < j || r.move === "offset") rules.push(yes(i, j));
    } else for (let i = 0; i < n * n; i++) rules.push(around(n, i, r, table));
  } else
    for (let i = 1; i < c.length; i++)
      for (let j = r.scope === "line" ? i - 1 : 0; j < i; j++) rules.push(yes(c[j], c[i]));
  return rules;
}

export function lookupCells(p: Puzzle, cells: number[], r: IndexRecipe) {
  const n = p.n,
    boxes = geometry(p, r.lookup === "box" || r.lookup === "psycho").slice(2 * n);
  return cells.map((i) => {
    const pos = boxes[p.regions[i]].indexOf(i);
    return range(n).map((t) => {
      switch (r.lookup) {
        case "psycho":
          return boxes[t][pos];
        case "box":
          return boxes[p.regions[i]][t];
        case "row":
          return i - (i % n) + t;
        case "column":
          return (i % n) + n * t;
        case "path":
          return cells[t] ?? -1;
      }
    });
  });
}

// The element constraint has variable destinations. Watch all potential
// targets. When the index is unknown, project onto the union of their domains
// and only narrow the chosen target once the index becomes fixed.
function indexed(p: Puzzle, e: ElementSpec, r: IndexRecipe): Rule[] {
  const c = e.cells,
    n = p.n,
    targets = lookupCells(p, c, r);
  const cells = [...new Set([...c, ...targets.flat().filter((j) => j >= 0)])];
  const rules: Rule[] = [];
  if (r.distinct) rules.push(distinct(c, n));
  if (r.sourceSum) rules.push(equation(c, [], e.value!, r.distinct));
  const sum = r.test === "sum" ? equation(range(c.length), [], e.value!) : undefined;
  const projected = new Uint16Array(c.length);
  const allowed = c.map((_, j) =>
    range(n).map((t) => {
      const d = t + 1;
      switch (r.test) {
        case "self":
          return j < n ? bit(j + 1) : 0;
        case "higher":
          return 65535 & ~(bit(d) * 2 - 1);
        case "lower":
          return bit(d) - 1;
        case "equal":
          return bit(d);
        default:
          return 65535;
      }
    }),
  );
  function targetMask(b: Board, j: number, t: number) {
    const i = targets[j][t];
    return i < 0 ? 0 : allowed[j][t] & (i === c[j] ? bit(t + 1) : b[i]);
  }
  rules.push({
    cells,
    filter(b) {
      for (let j = 0; j < c.length; j++) {
        let domain = 0;
        for (let m = b[c[j]]; m; m &= m - 1) domain |= targetMask(b, j, digit(low(m)) - 1);
        if (!(projected[j] = domain)) return false;
      }
      if (sum && !sum.filter(projected)) return false;
      for (let j = 0; j < c.length; j++) {
        let kept = 0;
        for (let m = b[c[j]]; m; m &= m - 1)
          if (targetMask(b, j, digit(low(m)) - 1) & projected[j]) kept |= low(m);
        if (!(b[c[j]] = kept)) return false;
        if (kept === low(kept) && !(b[targets[j][digit(kept) - 1]] &= projected[j])) return false;
      }
      return true;
    },
  });
  return rules;
}

export function compileRecipe(p: Puzzle, e: ElementSpec): Rule[] {
  const r = e.recipe!;
  switch (r.type) {
    case "pair":
      return pairs(p, e, r);
    case "neighbors":
      return range(p.n * p.n).map((i) => around(p.n, i, r));
    case "index":
      return indexed(p, e, r);
    case "groups":
      return groupRules(p, e, r, compileElement);
  }
}
