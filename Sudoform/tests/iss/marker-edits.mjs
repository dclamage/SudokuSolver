// Optional integration check. Only the trusted solver checkout is executable.
// Read the index as data. Never execute an index puzzle's generated scripts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Engine } from "../../dist/engine.js";
import { compareEdge, edgeValue } from "../../dist/edge-analysis.js";
import { completeMarkers, withMarkers } from "../../dist/marker-completion.js";
import { validate } from "../../dist/model.js";
import { removeAlternating } from "./removal.mjs";
import { translate, Unsupported } from "./translate.mjs";

const [index, upstream] = process.argv.slice(2);
if (!upstream) throw Error("Supply an ISS index and trusted ISS solver checkout.");
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(resolve(upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuConstraint } = await load("sudoku_constraint.js");
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
const { Base64Codec } = await load("util.js");
const api = { NFASerializer, regexToNFA, Base64Codec };
const cap = 8;
const summary = {
  unsupported: 0,
  checked: 0,
  broken: 0,
  tested: 0,
  singleFromBroken: 0,
  repairedByOne: 0,
  sameCountDisjoint: 0,
  sets: 0,
  unique: 0,
  capped: 0,
  repairedBySet: 0,
  uniqueRepair: 0,
};

function answers(clues) {
  const solver = SudokuBuilder.build(new SudokuConstraint.Container(clues));
  const keys = new Set();
  for (let i = 0; i <= cap; i++) {
    const board = solver.nthSolution(i);
    if (!board) break;
    assert(!keys.has(String(board)));
    keys.add(String(board));
  }
  return { keys, tally: { count: Math.min(cap, keys.size), capped: keys.size > cap } };
}

function check(parsed) {
  // Translation of both documents is required by the removal benchmark.
  translate(parsed, api);
  const { retained, removed } = removeAlternating(parsed.constraints);
  const draft = new SudokuConstraint.Container(retained);
  const p = translate(draft, api);
  const geo = parsed.getGeometry();
  const types = { 1: "WhiteDot", 2: "BlackDot", 5: "V", 10: "X" };
  const marker = (cells, value) =>
    new SudokuConstraint[types[value]](...cells.map((i) => geo.makeCellIdFromIndex(i)));
  const before = answers(retained);
  const broken = !before.keys.size;
  summary.checked++;
  if (broken) summary.broken++;
  let one = false,
    set = false,
    unique = false;
  for (const kind of ["dot", "xv"]) {
    const dots = kind === "dot";
    if (!retained.some((c) => c.type === (dots ? "StrictKropki" : "StrictXV"))) continue;
    const seen = new Set();
    for (const c of removed) {
      if (!(dots ? ["BlackDot", "WhiteDot"] : ["X", "V"]).includes(c.type)) continue;
      for (const cells of c.adjacentPairs(geo)) {
        const key = cells.toSorted().join();
        if (seen.has(key) || edgeValue(p, kind, cells)) continue;
        seen.add(key);
        const report = compareEdge(p, { kind, cells, cap, prove: true });
        assert.equal(report.current, 0);
        assert.deepEqual(report.options[0].public, before.tally);
        for (const option of report.options.slice(1)) {
          const next = answers([...retained, marker(cells, option.value)]);
          assert.deepEqual(option.public, next.tally);
          // A formerly blank strict edge cannot keep any old answer.
          for (const k of next.keys) assert(!before.keys.has(k));
          assert.deepEqual(option.change, {
            kept: { count: 0, capped: false },
            lost: before.tally,
            gained: next.tally,
          });
          if (!before.tally.capped && next.keys.size === before.keys.size && !broken)
            summary.sameCountDisjoint++;
          summary.tested++;
          if (broken) summary.singleFromBroken++;
          if (next.keys.size) one = true;
        }
      }
    }
    const { plans } = completeMarkers(p, { kind, black: false, protect: false });
    for (const plan of plans) {
      const q = withMarkers(p, plan);
      validate(q);
      const actual = new Engine(q).search(cap, cap);
      const clues = retained.concat(plan.additions.map((e) => marker(e.cells, e.value)));
      const expected = answers(clues);
      assert(actual.count);
      assert.deepEqual({ count: actual.count, capped: actual.capped }, expected.tally);
      if (!actual.capped) {
        assert.deepEqual(new Set(actual.samples.map(String)), expected.keys);
        assert(expected.keys.has(String(plan.example)));
      } else {
        const given = plan.example.map((d, i) => new SudokuConstraint.Given(geo.makeCellIdFromIndex(i), d));
        assert.deepEqual(answers(clues.concat(given)).keys, new Set([String(plan.example)]));
        summary.capped++;
      }
      set = true;
      summary.sets++;
      if (actual.count === 1) {
        unique = true;
        summary.unique++;
      }
    }
  }
  if (broken && one) summary.repairedByOne++;
  if (broken && set) summary.repairedBySet++;
  if (broken && unique) summary.uniqueRepair++;
}

const { rows } = JSON.parse(readFileSync(join(index, "data/mappings.json"), "utf8"));
for (const r of rows) {
  if (
    r.status !== "validated" ||
    !r.search_completed ||
    r.hit_cap ||
    r.solutions_found !== 1 ||
    !r.constraint_types.some((t) => ["StrictKropki", "StrictXV"].includes(t.split(":")[0]))
  )
    continue;
  const id = r.puzzle_id;
  assert(/^[\w-]+(\.\d+)?$/.test(id));
  const text = readFileSync(join(index, "data/puzzles", id, "puzzle.iss"), "utf8");
  try {
    check(SudokuParser.parseText(text));
  } catch (e) {
    if (e instanceof Unsupported) summary.unsupported++;
    else throw Error("Marker comparison failed for " + id, { cause: e });
  }
}
assert(summary.checked && summary.tested && summary.sets);
console.log(summary);
