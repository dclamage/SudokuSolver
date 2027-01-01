// Reproduce the original 17 slow uniqueness checks independently of the
// current timeout list. Run in a child process to isolate V8's GC trace.
import { execFileSync } from "node:child_process";
import { readFileSync, writeSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setFlagsFromString } from "node:v8";
import { Engine } from "../../dist/engine.js";
import { translateForSearch as translate } from "./translate.mjs";

const ids = [
  "vm-_mZ-66CI",
  "E1e7AWorBKE",
  "8ag9zLUIiJo",
  "E8V9Vui3Wfw",
  "-L9qq8cyQ5M",
  "3ive_crmxOQ",
  "WsRkjYQdhyc",
  "_BaioSscgww",
  "W4eQK6Qwbn8",
  "8keMe9GYAIU",
  "oVWlOoPyGVI",
  "hBK87qfUEEM",
  "ygCqTawsmsM.1",
  "8zMOLRb5aYg",
  "dTIpvZDb0R8",
  "xGu2VYK-AMg",
  "DBOFq2sWdPI",
];
const [data, upstream, limit = "1500", mode] = process.argv.slice(2);
if (!upstream || !Number.isSafeInteger(+limit) || +limit < 1)
  throw Error("Supply the index, trusted ISS checkout and optional visit budget.");

if (mode === "--probe") {
  globalThis.self = globalThis;
  self.VERSION_PARAM = "";
  const load = (name) => import(pathToFileURL(resolve(upstream, "js", name)));
  const { SudokuParser } = await load("sudoku_parser.js");
  const { SudokuBuilder } = await load("solver/sudoku_builder.js");
  const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
  const { Base64Codec } = await load("util.js");
  for (const id of ids) {
    const input = readFileSync(join(data, "data", "puzzles", id, "puzzle.iss"), "utf8");
    const parsed = SudokuParser.parseText(input);
    const e = new Engine(translate(parsed, { NFASerializer, regexToNFA, Base64Codec }));
    const iss = SudokuBuilder.build(parsed),
      solution = iss.nthSolution(0);
    if (!solution || iss.nthSolution(1)) throw Error("Reference drift for " + id);
    const { guesses } = iss.state().counters;
    // Warm the same compiled engine. Include allocations on failed
    // branches and at the API boundary, even if collected before return.
    e.boundedSearch(1, 1, +limit);
    setFlagsFromString("--trace-gc-nvp");
    global.gc();
    writeSync(1, "BEGIN\n");
    const result = e.boundedSearch(1, 1, +limit);
    global.gc();
    setFlagsFromString("--notrace-gc-nvp");
    if (result && (result.capped || result.count !== 1 || result.solution.join() !== solution.join()))
      throw Error("Solution mismatch for " + id);
    console.log(
      JSON.stringify({ id, guesses, visits: e.visits, status: result ? "matched" : "visit limit" }),
    );
  }
} else {
  const stdout = execFileSync(
    process.execPath,
    ["--expose-gc", fileURLToPath(import.meta.url), data, upstream, limit, "--probe"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const rows = [];
  let bytes = 0,
    events = 0;
  for (const line of stdout.split("\n")) {
    if (line === "BEGIN") bytes = events = 0;
    const match = /\ballocated=(\d+)/.exec(line);
    if (match) {
      bytes += Number(match[1]);
      events++;
    }
    if (line.startsWith("{")) {
      if (!events) throw Error("V8 did not report allocation counters.");
      // Concurrent sweeping can yield an unsigned underflow in the
      // allocation delta. Never publish that as a byte count.
      rows.push({
        ...JSON.parse(line),
        bytes: Number.isSafeInteger(bytes) ? bytes : null,
        collections: events - 1,
      });
    }
  }
  if (rows.length !== ids.length) throw Error("Incomplete V8 trace.");
  console.log(JSON.stringify({ node: process.version, budget: +limit, rows }, null, 2));
}
