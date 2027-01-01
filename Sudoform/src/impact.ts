import { sharesParameters } from "./link-parameters.js";
import { reconcileDrafts } from "./undecided.js";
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
  loopPath,
  validate,
  onPath,
} from "./model.js";
import { arrowRay, isStamp, outsideRecipe, needsDots, edgeKey, type Edge } from "./recipe.js";
import { intentionRule, intendedAnswer } from "./intentions.js";
import { stampAt } from "./library.js";
import { validateCuts } from "./segments.js";
import { Engine } from "./engine.js";
import { placementTable } from "./placement-table.js";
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
  closed?: boolean;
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
    "tomtom",
    "rellik",
    "whispers",
    "renban",
    "between",
    "lockout",
    "lunchbox",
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
export const isRigid = (e: ElementSpec) =>
  !!(e.linked || (e.group && !e.group.shared) || (e.cells.length && loopPath(e)));
export function movedClue(e: ElementSpec, n: number, trial: Location) {
  if (e.group?.shared) return onPath(e, trial.cells);
  if (e.group) return stampAt(e, n, trial.cells[0], trial.turns, trial.mirror);
  return { ...e, cells: trial.cells };
}

// Try simple closed outlines. An odd length cuts one corner with a
// diagonal. An anchor can be anywhere on a cycle, not just at the top.
export function* loopPlacements(n: number, length: number, anchor?: number): Generator<Location> {
  if (!Number.isInteger(length) || length < 3 || length > 4 * (n - 1))
    throw Error(`Choose 3–${4 * (n - 1)} cells for a loop.`);
  function* place(path: number[]): Generator<Location> {
    if (anchor === undefined) yield { cells: path };
    else {
      const start = path.indexOf(anchor);
      if (start >= 0) yield { cells: path.slice(start).concat(path.slice(0, start)) };
    }
  }
  const half = Math.ceil(length / 2);
  for (let h = 1; h < n && h < half; h++) {
    const w = half - h;
    for (let y = 0; y + h < n; y++)
      for (let x = 0; x + w < n; x++) {
        const a = y * n + x;
        const path: number[] = [];
        for (let i = 0; i < w; i++) path.push(a + i);
        for (let i = 0; i < h; i++) path.push(a + w + i * n);
        for (let i = w; i > 0; i--) path.push(a + h * n + i);
        for (let i = h; i > 0; i--) path.push(a + i * n);
        if (length % 2)
          for (const corner of [0, w, half, half + w])
            yield* place(path.filter((_, i) => i !== corner));
        else yield* place(path);
      }
  }
  if (length % 4) return;
  const radius = length / 4;
  for (let y = radius; y < n - radius; y++)
    for (let x = radius; x < n - radius; x++) {
      let i = (y - radius) * n + x;
      const path: number[] = [];
      for (const step of [n + 1, n - 1, -n - 1, 1 - n])
        for (let j = 0; j < radius; j++, i += step) path.push(i);
      yield* place(path);
    }
}

// A loop has neither a preferred starting cell nor a preferred direction.
function cycleKey(path: number[]) {
  const len = path.length;
  const start = path.indexOf(Math.min(...path));
  const step = path[(start + 1) % len] < path[(start + len - 1) % len] ? 1 : len - 1;
  return path.map((_, j) => path[(start + j * step) % len]).join();
}

// Keep input order for directional formulas. Reflections of collinear
// inputs often coincide with rotations, so deduplicate by ordered cells.
function* copies(
  n: number,
  e: ElementSpec,
  anchor: number | undefined,
  options: ScanOptions,
): Generator<Location> {
  const keyFor = loopPath(e) ? cycleKey : (cells: number[]) => cells.join();
  const seen = new Set([keyFor(e.cells)]);
  for (const i of anchor === undefined ? range(n * n) : [anchor]) {
    for (const mirror of options.mirror ? [false, true] : [false]) {
      for (let turns = 0; turns < (options.rotate ? 4 : 1); turns++) {
        let cells: number[];
        try {
          cells = stampAt(e, n, i, turns, mirror).cells;
        } catch {
          continue;
        }
        const key = keyFor(cells);
        if (!seen.has(key)) {
          seen.add(key);
          yield { cells, turns, mirror };
        }
      }
    }
  }
}

// On a small solution space score every placement against the same complete
// set of witnesses. A partial set can prove a lower bound for a placement.
// Independently search any trial whose count is still unsettled.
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
    : shape === "loop"
      ? loopPlacements(p.n, length, anchor)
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
    sharesParameters(template) ||
    stamp ||
    template.kind === "min" ||
    template.kind === "max" ||
    p.elements.some((e) => coversNegative(p, e.kind, template));
  const width = k === "quad" ? 4 : singles.includes(k) ? 1 : edges.includes(k) ? 2 : length;
  const bulk = !rebuild && anchor === undefined && p.n >= 6 && engine.root.length === p.n * p.n;
  const free = engine.permutableDigits;
  const space = engine.sampleSpace(cap, bulk && !free ? 4096 : cap);
  const capped = space.samples.length > cap;
  const count = Math.min(cap, space.samples.length);
  const table =
    !rebuild && !rigid && !template.group && (capped || count >= 8)
      ? placementTable(p, template, width, capped ? free : 0)
      : undefined;
  const probe = bulk && !space.complete && table && trialCap <= 500;
  const varied = probe ? engine.variedSamples(trialCap) : [];
  // The two enumerations can overlap. Never sum their counts.
  const samples = varied.length > trialCap || (varied.length && free) ? varied : space.samples;
  const needBoards = !rebuild && (table ? protect : space.complete);
  const boards = needBoards ? samples.map((sol) => Uint16Array.from(sol, bit)) : [];
  // A shared set of joint witnesses can prove compatibility. Missing
  // every sample calls for an exact check before rejecting a placement.
  const goals = protect && needBoards ? p.intentions!.map((t) => intentionRule(p, t)) : [];
  const joint = probe && goals.length ? new Engine(p, [...goals, ...engine.rules]).variedSamples(4) : [];
  const matches = goals.length
    ? boards.map((b) => {
        const copy = b.slice();
        return goals.every((g) => g.filter(copy));
      })
    : undefined;
  let tested = 0,
    incompatible = 0;
  const copy = new Uint16Array(engine.root.length);
  function record(location: Location, kept: number, compatible: number) {
    if (!kept) return;
    if (protect && !compatible) {
      incompatible++;
      return;
    }
    const over = capped && kept > trialCap;
    placementsFound.push({
      ...location,
      count: over ? trialCap : kept,
      capped: over,
      ...(protect && !capped ? { compatible } : {}),
    });
  }
  trialLoop: for (const location of paths) {
    const { cells } = location;
    if (
      template.recipe?.type === "groups" &&
      template.recipe.split === "window" &&
      cells.length < template.recipe.span + (template.recipe.compare === "target" ? 0 : 1)
    )
      continue;
    if (stamp && template.marks?.some(([a, b]) => edgeKey(a, b) === edgeKey(cells[0], cells[1]))) continue;
    if (template.group?.shared && template.cells.join() === cells.join()) continue;
    // A short local clue needs no trial puzzle until the sample fails
    // to settle its count or compatibility.
    if (table) {
      tested++;
      let kept = 0,
        compatible = 0;
      for (let i = 0; i < joint.length; i++)
        if (table.legal[table.code(joint[i], cells)]) {
          compatible = 1;
          break;
        }
      for (let i = 0; i < samples.length; i++) {
        const code = table.code(samples[i], cells);
        if (table.legal[code]) {
          kept++;
          if (matches?.[i]) compatible++;
        }
        // A renaming may violate an intention. Only a concrete joint
        // witness can prove the trial preserves the setter's goals.
        if (capped && (!protect || compatible) && (kept > trialCap || table.copies[code] > trialCap)) {
          placementsFound.push({ ...location, count: trialCap, capped: true });
          continue trialLoop;
        }
      }
      if (space.complete) {
        record(location, kept, compatible);
        continue;
      }
    }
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
    reconcileDrafts(trial);
    if (rigid || template.group?.shared) {
      try {
        validate(trial);
      } catch {
        continue;
      }
    }
    if (!table) tested++;
    if (!space.complete || rebuild) {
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
      for (let i = 0; i < boards.length; i++) {
        // A failing filter may have modified its board.
        copy.set(boards[i]);
        if (rules.every((r) => r.filter(copy))) {
          kept++;
          if (matches?.[i]) compatible++;
        }
      }
      record(location, kept, compatible);
    }
  }
  return {
    base: count,
    capped,
    tested,
    ...(!rigid && shape === "loop" ? { closed: true } : {}),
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
