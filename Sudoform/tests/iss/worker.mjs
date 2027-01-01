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
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
const { Base64Codec } = await load("util.js");
const key = (values) => Array.from(values).join(",");
const api = { NFASerializer, regexToNFA, Base64Codec };
// A contradiction trial needs the original solution only to choose an
// incorrect given. Reuse that answer across untimed setup for this ID.
let original;
function prepare(id, edit) {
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
    // Use a known wrong placement which survives initial propagation.
    // Both solvers must still independently prove the contradiction.
    if (original?.id !== id) original = { id, solution: SudokuBuilder.build(parsed).nthSolution(0) };
    const { solution } = original;
    if (!solution) throw Error("Missing original solution");
    const engine = new Engine(p);
    const root = engine.root.slice();
    const n = p.digitGrid ?? p.n;
    if (!engine.propagate(root)) throw Error("Rejected original puzzle");
    for (let i = 0; i < n * n; i++) {
      if (p.givenMarks?.center[i]) continue;
      for (let d = 1; d <= n; d++) {
        const bit = 1 << (d - 1);
        if (solution[i] === d || !(root[i] & bit)) continue;
        const probe = root.slice();
        probe[i] = bit;
        if (!engine.propagate(probe)) continue;
        const cell = parsed.getGeometry().makeCellIdFromIndex(i);
        const q = new SudokuConstraint.Container([
          ...parsed.constraints,
          new SudokuConstraint.Given(cell, d),
        ]);
        return { parsed: q, p: translate(q, api), given: cell + "_" + d };
      }
    }
    return;
  }
  return { parsed, p };
}
function compare(id, expected) {
  const { parsed, p } = prepare(id);
  const iss = SudokuBuilder.build(parsed);
  const solutions = [];
  const slots = p.digitGrid ? p.digitGrid ** 2 : 0;
  const limit = slots ? Math.max(expected, 256) : expected;
  const grids = new Set();
  for (let i = 0; i <= limit; i++) {
    const next = iss.nthSolution(i);
    if (!next) break;
    solutions.push(key(next));
    if (slots) grids.add(key(next.slice(0, slots)));
  }
  // Some index rows count only distinct digit grids. Require independent
  // exhaustion on both sides and compare every full assignment as well.
  const joint = solutions.length;
  if (joint > limit || (joint !== expected && (!slots || grids.size !== expected)))
    return { status: "reference drift" };
  const engine = new Engine(p);
  for (const solution of solutions) {
    const values = solution.split(",").map(Number);
    const grid = engine.root.map((mask, i) => mask & (1 << (values[i] - 1)));
    if (!engine.propagate(grid)) return { status: "mismatch", reason: "ISS solution rejected" };
  }
  parentPort.postMessage({ stage: "Sudoform search" });
  const r = engine.search(joint, joint);
  const actual = r.samples.map(key).sort();
  if (r.capped || r.count !== joint || solutions.sort().some((s, i) => s !== actual[i]))
    return { status: "mismatch", found: r.count, capped: r.capped };
  return slots
    ? { status: "matched", joint, grids: grids.size, variables: p.domains.length - slots }
    : { status: "matched" };
}
// Each trial builds a fresh engine on an already parsed native document.
let trial;
function candidates(engine, cap) {
  const { p, parsed, given } = trial;
  const n = p.digitGrid ?? p.n;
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
  const gridMarks = counts.slice(0, n ** 3).filter(Boolean).length;
  const gridGroup = !gridMarks ? "none" : gridMarks > n * n ? "multiple" : "unique";
  return { ms, solution: key(counts), group, marks, given, gridGroup, gridMarks, slots };
}
function measure(engine) {
  const start = performance.now();
  if (engine === "ISS") {
    const iss = SudokuBuilder.build(trial.parsed);
    const first = iss.nthSolution(0),
      second = iss.nthSolution(1);
    return { ms: performance.now() - start, solution: first && !second ? key(first) : null };
  }
  const r = new Engine(trial.p).search(1, 1);
  return { ms: performance.now() - start, solution: r.count === 1 && !r.capped ? key(r.solution) : null };
}
parentPort.on("message", ({ id, expected, engine, edit, cap }) => {
  try {
    if (engine) {
      if (id) {
        trial = prepare(id, edit);
        if (trial) trial.edit = edit;
        parentPort.postMessage(trial ? { ready: true } : { status: "no edit" });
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
