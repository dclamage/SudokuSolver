// Diagnostic round trip for three pinned Raw encodings, not a general importer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { edgesOf } from "../../dist/chaos.js";
import { Engine } from "../../dist/engine.js";
import { validate } from "../../dist/model.js";
import { newOneUp, wallRuns } from "../../dist/one-up.js";

const [index, upstream] = process.argv.slice(2);
if (!upstream) throw Error("Supply the ISS index and trusted solver checkout.");
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(resolve(upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const digits = (n) => Array.from({ length: n }, (_, i) => i + 1);

function reconstruct(parsed) {
  const geo = parsed.getGeometry();
  const n = geo.numRows;
  assert.equal(geo.gridType, "Raw");
  assert.equal(geo.numCols, n);
  assert.equal(geo.numValues, n);
  assert([0, -1].includes(geo.valueOffset));
  // In the ten-cell runs, zero represents ten. In unused positions
  // the source can pin a zero OR a one. Determine roles before decoding.
  const encode = (d) => (d === 0 ? n : d);
  const cell = (id) => geo.parseCellId(id).cellIndex;
  const p = newOneUp(n);
  const domains = p.givens.map(() => digits(n));
  const lengths = p.givens.map(() => []);
  const joined = new Set();
  const runs = [];
  let cages = false;
  for (const c of parsed.constraints) {
    if (c.type === "Shape") continue;
    if (c.type === "Given") {
      const i = cell(c.cell);
      const allowed = c.values.map(encode);
      domains[i] = domains[i].filter((d) => allowed.includes(d));
      continue;
    }
    const run = c.cells.map(cell);
    if (c.type === "Cage") {
      assert.equal(c.sum, 0);
      cages = true;
    } else {
      assert.equal(c.type, "ContainExact");
      assert.deepEqual(c.values.split("_").map(Number).map(encode), digits(run.length));
    }
    runs.push(run.join());
    for (const [j, i] of run.entries()) {
      lengths[i].push(run.length);
      if (j) joined.add([run[j - 1], i].join());
    }
  }
  p.oneUp.walls = edgesOf(n).filter((e) => !joined.has(e.join()));
  const filler = new Map();
  for (const [i, sizes] of lengths.entries()) {
    const domain = domains[i];
    if (!sizes.length) {
      assert.equal(domain.length, 1);
      filler.set(i, domain[0]);
      continue;
    }
    assert.equal(sizes.length, 2);
    const allowed = digits(Math.min(...sizes));
    if (domain.length === 1) {
      assert(allowed.includes(domain[0]));
      p.givens[i] = domain[0];
    } else if (cages) {
      // Distinctness alone would not guarantee a permutation of 1..length.
      assert.deepEqual(domain, allowed);
    } else {
      assert.deepEqual(domain, digits(n));
    }
  }
  const actual = wallRuns(p)
    .filter((r) => !filler.has(r[0]))
    .map((r) => r.join());
  assert.deepEqual(actual.sort(), runs.sort());
  const decode = (d, i) => {
    const value = filler.get(i) ?? d;
    return geo.valueOffset === -1 && value === n ? 0 : value;
  };
  return { p: validate(p), decode, inactive: filler.size, runs: runs.length };
}

for (const id of ["vQhPDC_iAKk", "nzzEsd-Be1E", "JXSumTVF-tY"]) {
  const text = readFileSync(join(index, "data/puzzles", id, "puzzle.iss"), "utf8");
  const parsed = SudokuParser.parseText(text);
  const { p, decode, inactive, runs } = reconstruct(parsed);
  const reference = SudokuBuilder.build(parsed);
  const expected = Array.from(reference.nthSolution(0));
  assert(!reference.nthSolution(1));
  const result = new Engine(p).search(2, 2);
  assert(!result.capped);
  assert.equal(result.count, 1);
  assert.deepEqual(
    result.samples.map((s) => s.map(decode)),
    [expected],
  );
  console.log(id, { size: p.n, runs, inactive, walls: p.oneUp.walls.length, matched: result.count });
}
