import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Engine } from "../../dist/engine.js";
import { translate, Unsupported } from "./translate.mjs";

// Only the explicitly supplied, trusted solver checkout is executable.
// The index directory is data. Do not load generated puzzle.js scripts.
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(join(workerData.upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
const { Base64Codec } = await load("util.js");
const key = (values) => Array.from(values).join(",");
function prepare(id) {
  const src = readFileSync(join(workerData.index, "data", "puzzles", id, "puzzle.iss"), "utf8");
  const parsed = SudokuParser.parseText(src);
  const p = translate(parsed, { NFASerializer, regexToNFA, Base64Codec });
  return { parsed, p };
}
function compare(id, expected) {
  const { parsed, p } = prepare(id);
  const iss = SudokuBuilder.build(parsed);
  const solutions = [];
  for (let i = 0; i <= expected; i++) {
    const next = iss.nthSolution(i);
    if (!next) break;
    solutions.push(key(next));
  }
  if (solutions.length !== expected) return { status: "reference drift" };
  const engine = new Engine(p);
  for (const solution of solutions) {
    const values = solution.split(",").map(Number);
    const grid = engine.root.map((mask, i) => mask & (1 << (values[i] - 1)));
    if (!engine.propagate(grid)) return { status: "mismatch", reason: "ISS solution rejected" };
  }
  parentPort.postMessage({ stage: "Sudoform search" });
  const r = engine.search(expected, expected);
  const actual = r.samples.map(key).sort();
  if (r.capped || r.count !== expected || solutions.sort().some((s, i) => s !== actual[i]))
    return { status: "mismatch", found: r.count, capped: r.capped };
  return { status: "matched" };
}
// Each trial builds a fresh engine on an already parsed native document.
let trial;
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
parentPort.on("message", ({ id, expected, engine }) => {
  try {
    if (engine) {
      if (id) {
        trial = prepare(id);
        parentPort.postMessage({ ready: true });
      } else parentPort.postMessage(measure(engine));
      return;
    }
    parentPort.postMessage(compare(id, expected));
  } catch (e) {
    parentPort.postMessage({ status: e instanceof Unsupported ? "unsupported" : "error", reason: e.message });
  }
});
parentPort.postMessage({ ready: true });
