import {
  type Puzzle,
  type ElementSpec,
  type Kind,
  block,
  edges,
  outside,
  coversNegative,
  range,
  ray,
  singles,
  leaves,
  validate,
  onPath,
} from "./model.js";
import { arrowRay, isStamp, outsideRecipe, needsDots, edgeKey, type Edge } from "./recipe.js";
import { intentionRule, intendedAnswer } from "./intentions.js";
import { stampAt } from "./library.js";
import { validateCuts } from "./segments.js";
import { Engine } from "./engine.js";
import { bit, compileElement, digit } from "./rules.js";

export interface ScanOptions {
  rotate?: boolean;
  mirror?: boolean;
  intentions?: boolean;
  trialCap?: number;
}
export interface Location {
  cells: number[];
  turns?: number;
  mirror?: boolean;
}
export interface Placement extends Location {
  compatible?: number;
  count: number;
  capped: boolean;
}
export interface Impact {
  base: number;
  capped: boolean;
  tested: number;
  protected?: boolean;
  incompatible?: number;
  placements: Placement[];
}

export function placements(n: number, k: Kind, length: number, bend: boolean, anchor?: number) {
  const result: number[][] = [];
  const seen = new Set<string>();
  const symmetric = [
    "dot",
    "xv",
    "multi",
    "difference",
    "ratio",
    "clone",
    "sum",
    "killer",
    "whispers",
    "renban",
    "between",
    "double",
    "zipper",
    "palindrome",
    "nabner",
    "modular",
    "entropy",
    "regionSum",
    "unique",
  ].includes(k);
  const len = singles.includes(k) ? 1 : edges.includes(k) ? 2 : length;
  const add = (cells: number[]) => {
    const key = symmetric && cells[0] > cells.at(-1)! ? [...cells].reverse().join() : cells.join();
    if (!seen.has(key)) {
      result.push(cells);
      seen.add(key);
    }
  };
  for (const i of anchor === undefined ? range(n * n) : [anchor]) {
    if (k === "quad") {
      const cells = block(n, i);
      if (cells.length) result.push(cells);
      continue;
    }
    for (const [dy, dx] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
      [1, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
    ]) {
      if (outside.includes(k)) {
        if ((k === "little") !== !!(dx && dy)) continue;
        const cells = ray(n, i, i + dy * n + dx, k === "little");
        if ((i % n) + dx >= 0 && (i % n) + dx < n && cells.length >= 2) result.push(cells);
        continue;
      }
      if (edges.includes(k) && dx && dy) continue;
      // A three-cell arrow can leave the shaft's first cell at any
      // angle, including diagonal bends. Never cross a grid boundary.
      if (bend && len === 3 && k === "arrow") {
        const y = Math.floor(i / n) + dy,
          x = (i % n) + dx;
        if (y < 0 || y >= n || x < 0 || x >= n) continue;
        const middle = y * n + x;
        for (let r = Math.max(y - 1, 0); r <= Math.min(n - 1, y + 1); r++)
          for (let c = Math.max(x - 1, 0); c <= Math.min(n - 1, x + 1); c++) {
            const last = r * n + c;
            if (last !== i && last !== middle) add([i, middle, last]);
          }
        continue;
      }
      for (const turn of bend && len > 2 && (!dy || !dx) ? [0, -1, 1] : [0]) {
        let x = i % n,
          y = Math.floor(i / n);
        const cells = [i];
        for (let j = 1; j < len; j++) {
          x += turn && j > 1 ? dy * turn : dx;
          y += turn && j > 1 ? -dx * turn : dy;
          if (x < 0 || y < 0 || x >= n || y >= n) break;
          cells.push(y * n + x);
        }
        if (cells.length !== len) continue;
        add(cells);
      }
    }
  }
  return result;
}

export function movable(e: ElementSpec) {
  return (
    !!e.linked ||
    !!(
      e.group &&
      e.cells.length &&
      leaves([e]).every((c) => c.cells.length && !c.marks && !c.shading && c.kind !== "clone")
    )
  );
}
export const isRigid = (e: ElementSpec) => !!(e.linked || (e.group && !e.group.shared));
export function movedClue(e: ElementSpec, n: number, trial: Location) {
  if (e.group?.shared) return onPath(e, trial.cells);
  if (e.group) return stampAt(e, n, trial.cells[0], trial.turns, trial.mirror);
  return { ...e, cells: trial.cells };
}

// Keep input order for directional formulas. Reflections of collinear
// inputs often coincide with rotations, so deduplicate by ordered cells.
function* copies(
  n: number,
  e: ElementSpec,
  anchor: number | undefined,
  options: ScanOptions,
): Generator<Location> {
  const seen = new Set([e.cells.join()]);
  for (const i of anchor === undefined ? range(n * n) : [anchor]) {
    for (const mirror of options.mirror ? [false, true] : [false]) {
      for (let turns = 0; turns < (options.rotate ? 4 : 1); turns++) {
        let cells: number[];
        try {
          cells = stampAt(e, n, i, turns, mirror).cells;
        } catch {
          continue;
        }
        const key = cells.join();
        if (!seen.has(key)) {
          seen.add(key);
          yield { cells, turns, mirror };
        }
      }
    }
  }
}

// On a small solution space score every placement against the same complete
// set of witnesses. For large spaces independently solve each proposed puzzle
// so a solution missing from the sample can never be misreported as impossible.
export function impact(
  p: Puzzle,
  template: ElementSpec,
  length: number,
  bend: boolean,
  anchor?: number,
  cap = 1000,
  options: ScanOptions = {},
): Impact {
  const protect = !!(options.intentions && p.intentions?.length);
  if ((template.group || template.linked) && !movable(template))
    throw Error("Choose a clue with a movable footprint.");
  if (anchor !== undefined && (anchor < 0 || anchor >= p.n * p.n))
    throw Error("Choose a starting cell inside the grid.");
  const trialCap = options.trialCap ?? 100;
  if (!Number.isInteger(trialCap) || trialCap < 1 || trialCap > 10000)
    throw Error("Choose a placement cap from 1 to 10,000.");
  if (template.kind === "segmentSum" || template.cuts)
    validateCuts(template.cuts!, length, template.kind === "segmentSum" || needsDots(template.recipe));
  if (
    template.recipe?.type === "groups" &&
    template.recipe.split === "window" &&
    !outsideRecipe(template.recipe) &&
    template.recipe.shape !== "ray" &&
    length < template.recipe.span + (template.recipe.compare === "target" ? 0 : 1)
  )
    throw Error("Choose enough cells for the required windows.");
  const engine = new Engine(p);
  const { count, capped, samples } = engine.search(cap, cap);
  const boards = samples.map((sol) => Uint16Array.from(sol, bit));
  const stamp = isStamp(template.recipe);
  const shape = template.recipe?.type === "groups" ? template.recipe.shape : "";
  const k = stamp
    ? "dot"
    : outsideRecipe(template.recipe)
      ? shape === "little"
        ? "little"
        : "sky"
      : template.kind;
  const rigid = isRigid(template);
  const paths: Iterable<Location> = rigid
    ? copies(p.n, template, anchor, options)
    : (shape === "ray"
        ? placements(p.n, "recipe", 2, false, anchor).map(([a, b]) => arrowRay(p.n, a, b))
        : placements(p.n, k, length, bend, anchor)
      ).map((cells) => ({ cells }));
  const index = stamp ? p.elements.findIndex((e) => isStamp(e.recipe) && e.label === template.label) : -1;
  const placementsFound: Placement[] = [];
  // A newly marked edge or extremum can remove an existing restriction,
  // so filtering only the old solutions would undercount these trials.
  const rebuild =
    !!p.chaos ||
    stamp ||
    template.kind === "min" ||
    template.kind === "max" ||
    p.elements.some((e) => coversNegative(p, e.kind, template));
  // Evaluate private goals once per public witness when enumeration
  // finished. A capped list cannot disprove compatibility.
  const goals = protect && !rebuild && !capped ? p.intentions!.map((t) => intentionRule(p, t)) : [];
  const matches = goals.length
    ? boards.map((b) => {
        const copy = b.slice();
        return goals.every((g) => g.filter(copy));
      })
    : undefined;
  let tested = 0,
    incompatible = 0;
  for (const location of paths) {
    const { cells } = location;
    if (
      template.recipe?.type === "groups" &&
      template.recipe.split === "window" &&
      cells.length < template.recipe.span + (template.recipe.compare === "target" ? 0 : 1)
    )
      continue;
    if (stamp && template.marks?.some(([a, b]) => edgeKey(a, b) === edgeKey(cells[0], cells[1]))) continue;
    if (template.group?.shared && template.cells.join() === cells.join()) continue;
    const e = stamp
      ? {
          ...template,
          cells: [],
          marks: [...(template.marks ?? []), [Math.min(...cells), Math.max(...cells)] as Edge],
        }
      : movedClue(template, p.n, location);
    const trial = {
      ...p,
      elements: index < 0 ? [...p.elements, e] : p.elements.map((el, i) => (i === index ? e : el)),
    };
    if (rigid || template.group?.shared) {
      try {
        validate(trial);
      } catch {
        continue;
      }
    }
    tested++;
    if (capped || rebuild) {
      const rules = rebuild ? undefined : [...engine.rules, ...compileElement(trial, e)];
      const solver = new Engine(trial, rules);
      const check = solver.search(capped ? trialCap : cap, 0);
      if (!check.count) continue;
      if (protect && !intendedAnswer(trial, solver).length) {
        incompatible++;
        continue;
      }
      placementsFound.push({ ...location, count: check.count, capped: check.capped });
    } else {
      const rules = compileElement(trial, e);
      let kept = 0,
        compatible = 0;
      const copy = new Uint16Array(engine.root.length);
      for (let i = 0; i < boards.length; i++) {
        // A failing filter may have modified its board.
        copy.set(boards[i]);
        if (rules.every((r) => r.filter(copy))) {
          kept++;
          if (matches?.[i]) compatible++;
        }
      }
      if (kept && protect && !compatible) {
        incompatible++;
        continue;
      }
      if (kept)
        placementsFound.push({ ...location, count: kept, capped: false, ...(protect ? { compatible } : {}) });
    }
  }
  return {
    base: count,
    capped,
    tested,
    ...(protect ? { protected: true, incompatible } : {}),
    placements: placementsFound.sort((a, b) => a.count - b.count || +a.capped - +b.capped),
  };
}

// A greedy hitting set over counterexamples to the first solution. Recheck
// against the full space on every pass, then prune redundant additions.
export function makeUnique(p: Puzzle) {
  const engine = new Engine(p);
  const board = engine.root.slice();
  const additions: number[] = [];
  for (;;) {
    const result = engine.search(256, 256, board);
    if (!result.count) throw Error("No solution to preserve.");
    if (result.count === 1) break;
    const score = new Uint16Array(p.givens.length);
    for (const s of result.samples) {
      for (let i = 0; i < score.length; i++) if (s[i] !== result.solution[i]) score[i]++;
    }
    const index = score.indexOf(Math.max(...score));
    if (!score[index])
      throw Error(
        p.route
          ? "Several routes share the same digits. Add a path clue first."
          : p.chaos
            ? "Several solutions share the same digits. Add a region or layout clue first."
            : "Several layouts share the same digit grid. Add a layout clue first.",
      );
    board[index] = bit(result.solution[index]);
    additions.push(index);
  }
  for (const i of additions.reverse()) {
    const saved = board[i];
    board[i] = engine.root[i];
    if (engine.search(1, 0, board).capped) board[i] = saved;
  }
  return p.givens.map((value, i) => (board[i] === engine.root[i] ? value : digit(board[i])));
}
