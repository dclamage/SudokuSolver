import { searchApi } from "./search-api.mjs";
import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Engine } from "../../dist/engine.js";
import { removeAlternating } from "./removal.mjs";
import { translateForSearch as translate, Unsupported } from "./translate.mjs";

// Only the explicitly supplied, trusted solver checkout is executable.
// The index directory is data. Do not load generated puzzle.js scripts.
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(join(workerData.upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuConstraint } = await load("sudoku_constraint.js");
const api = await searchApi(load);
const { SudokuBuilder } = api;
const key = (values) => Array.from(values).join(",");
// ISS returns displayed values, but its candidate table (like our
// masks) is indexed from the first symbol, even when that symbol is 0.
function slotsFor(parsed, solution) {
  const offset = parsed.getGeometry().valueOffset;
  return offset ? Array.from(solution, (d) => d - offset) : solution;
}
const alphabet = (p) => p.symbols ?? p.n;
const gridLength = (p) => p.gridLength ?? alphabet(p) ** 2;
// A contradiction trial needs the original solution only to choose an
// incorrect given. Reuse that answer across untimed setup for this ID.
let original;
function prepare(id, edit, fixed) {
  const src = readFileSync(join(workerData.index, "data", "puzzles", id, "puzzle.iss"), "utf8");
  const parsed = SudokuParser.parseText(src);
  const p = translate(parsed, api);
  if (edit === "remove") {
    const { retained, removed } = removeAlternating(parsed.constraints);
    if (!removed.length) return;
    const q = new SudokuConstraint.Container(retained);
    return { parsed: q, p: translate(q, api) };
  }
  if (edit === "contradict") {
    // A stronger propagator may reject the previous edit immediately
    // and pick a different wrong digit. Replay the recorded placement
    // without using either solver to select it again.
    if (fixed !== undefined) {
      const geometry = parsed.getGeometry();
      const split = fixed.lastIndexOf("_");
      const cell = fixed.slice(0, split), value = Number(fixed.slice(split + 1));
      const slot = value - geometry.valueOffset;
      const validCell = Array.from({ length: gridLength(p) }, (_, i) => geometry.makeCellIdFromIndex(i)).includes(cell);
      if (!validCell || !Number.isInteger(slot) || slot < 1 || slot > alphabet(p) || fixed !== cell + "_" + value)
        throw Error("Use a grid cell and displayed value such as R1C1_1.");
      const q = new SudokuConstraint.Container([...parsed.constraints, new SudokuConstraint.Given(cell, value)]);
      return { parsed: q, p: translate(q, api), given: fixed };
    }
    // Use a known wrong placement which survives initial propagation.
    // Both solvers must still independently prove the contradiction.
    if (original?.id !== id) original = { id, solution: SudokuBuilder.build(parsed).nthSolution(0) };
    const { solution } = original;
    if (!solution) throw Error("Missing original solution");
    const engine = new Engine(p);
    const root = engine.root.slice();
    const n = alphabet(p);
    if (!engine.propagate(root)) throw Error("Rejected original puzzle");
    const solved = slotsFor(parsed, solution);
    for (let i = 0; i < gridLength(p); i++) {
      if (p.givenMarks?.center[i]) continue;
      for (let d = 1; d <= n; d++) {
        const bit = 1 << (d - 1);
        if (solved[i] === d || !(root[i] & bit)) continue;
        const probe = root.slice();
        probe[i] = bit;
        if (!engine.propagate(probe)) continue;
        const cell = parsed.getGeometry().makeCellIdFromIndex(i);
        const displayed = d + parsed.getGeometry().valueOffset;
        const q = new SudokuConstraint.Container([
          ...parsed.constraints,
          new SudokuConstraint.Given(cell, displayed),
        ]);
        return { parsed: q, p: translate(q, api), given: cell + "_" + displayed };
      }
    }
    return;
  }
  return { parsed, p };
}
function compare(id, expected) {
  const { parsed, p } = prepare(id);
  const iss = SudokuBuilder.build(parsed);
  const slots = p.domains?.length > gridLength(p) ? gridLength(p) : 0;
  const length = p.domains?.length ?? gridLength(p);
  // Store one byte per symbol, with space for set overhead. A unique
  // visible grid can have hundreds of thousands of joint assignments.
  const limit = slots ? Math.max(256, Math.floor((96 * 1024 * 1024) / (length + 64))) : expected;
  const grids = new Set(),
    solutions = new Set();
  const packed = (values) => String.fromCharCode(...values);
  const engine = new Engine(p);
  for (let i = 0; i <= limit; i++) {
    const next = iss.nthSolution(i);
    if (!next) break;
    if (i === limit)
      return slots
        ? { status: "unsupported", reason: "Joint reference limit" }
        : { status: "reference drift" };
    const values = slotsFor(parsed, next);
    if (values.length !== length || values.some((d) => !Number.isInteger(d) || d < 1 || d > alphabet(p)))
      throw Error("Unexpected ISS solution shape or digit");
    const answer = packed(values);
    if (solutions.has(answer)) return { status: "reference drift", reason: "Repeated ISS answer" };
    solutions.add(answer);
    if (slots) grids.add(answer.slice(0, slots));
    // Quickly diagnose rejected reference solutions. Exhaustive equality
    // below also checks every remaining answer without re-propagating it.
    if (i < 256) {
      const grid = engine.root.map((mask, j) => mask & (1 << (values[j] - 1)));
      if (!engine.propagate(grid)) return { status: "mismatch", reason: "ISS solution rejected" };
    }
  }
  const joint = solutions.size;
  if (joint !== expected && (!slots || grids.size !== expected)) return { status: "reference drift" };
  parentPort.postMessage({ stage: "Sudoform search" });
  const r = engine.visitAnswers(joint, (values) => solutions.delete(packed(values)));
  if (r.capped || r.count !== joint || solutions.size)
    return { status: "mismatch", found: r.count, capped: r.capped };
  return slots
    ? { status: "matched", joint, grids: grids.size, variables: p.domains.length - slots }
    : { status: "matched" };
}
// Each trial builds a fresh engine on an already parsed native document.
let trial;
function candidates(engine, cap) {
  const { p, parsed, given } = trial;
  const n = alphabet(p);
  const slots = p.domains?.length ?? n * n;
  const start = performance.now();
  let counts, ms;
  if (engine === "ISS") {
    const solver = SudokuBuilder.build(parsed);
    const result = solver.solveAllPossibilities(cap);
    ms = performance.now() - start;
    if (result.length !== slots * n) throw Error("Missing ISS candidate counts");
    counts = Array.from(result);
  } else {
    const result = new Engine(p).trueCandidates(cap);
    ms = performance.now() - start;
    counts = [];
    if (result.masks.length !== slots) throw Error("Missing candidate masks");
    for (let i = 0; i < slots; i++)
      for (let d = 0; d < n; d++) {
        const count = result.frequency[i * 16 + d];
        if (!!count !== !!(result.masks[i] & (1 << d))) throw Error("Mask and count differ");
        counts.push(count);
      }
  }
  const marks = counts.filter(Boolean).length;
  const group = !marks ? "none" : marks > slots ? "multiple" : "unique";
  const gridMarks = counts.slice(0, gridLength(p) * n).filter(Boolean).length;
  const gridGroup = !gridMarks ? "none" : gridMarks > gridLength(p) ? "multiple" : "unique";
  return { ms, solution: key(counts), group, marks, given, gridGroup, gridMarks, slots };
}
function measure(engine) {
  const start = performance.now();
  if (engine === "ISS") {
    const iss = SudokuBuilder.build(trial.parsed);
    const first = iss.nthSolution(0),
      second = iss.nthSolution(1);
    return {
      ms: performance.now() - start,
      solution: first && !second ? key(slotsFor(trial.parsed, first)) : null,
    };
  }
  const r = new Engine(trial.p).search(1, 1);
  return { ms: performance.now() - start, solution: r.count === 1 && !r.capped ? key(r.solution) : null };
}
parentPort.on("message", ({ id, expected, engine, edit, cap, given }) => {
  try {
    if (engine) {
      if (id) {
        trial = prepare(id, edit, given);
        if (trial) trial.edit = edit;
        parentPort.postMessage(trial ? { ready: true, given: trial.given } : { status: "no edit" });
      } else {
        // A missing edit on the timed message would silently switch a
        // candidate benchmark to an ordinary uniqueness check.
        if (!trial || edit !== trial.edit) throw Error("Measurement must match the prepared edit.");
        parentPort.postMessage(edit ? candidates(engine, cap) : measure(engine));
      }
      return;
    }
    parentPort.postMessage(compare(id, expected));
  } catch (e) {
    parentPort.postMessage({ status: e instanceof Unsupported ? "unsupported" : "error", reason: e.message });
  }
});
parentPort.postMessage({ ready: true });
