// Selected Var encodings exercise the domain compiler without claiming
// they can be imported as editable Sudoform documents.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Engine } from "../../dist/engine.js";
import { translateForSearch } from "./translate.mjs";

const [index, upstream] = process.argv.slice(2);
if (!upstream) throw Error("Supply the ISS index and trusted solver checkout.");
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(resolve(upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const { NFASerializer, regexToNFA } = await load("nfa_builder.js");
const { Base64Codec } = await load("util.js");

for (const id of ["kxcFKeyER0o.2", "5i7-TPXuGBA.2", "sVbb4gYqcFs", "GNu0MnrAtAA"]) {
  const parsed = SudokuParser.parseText(readFileSync(join(index, "data/puzzles", id, "puzzle.iss"), "utf8"));
  const p = translateForSearch(parsed, { NFASerializer, regexToNFA, Base64Codec });
  const solver = SudokuBuilder.build(parsed);
  const refs = [];
  for (let i = 0; i <= 10; i++) {
    const values = solver.nthSolution(i);
    if (!values) break;
    refs.push(Array.from(values));
  }
  assert(refs.length > 0 && refs.length <= 10);
  if (id === "GNu0MnrAtAA") {
    assert.equal(refs.length, 1);
    assert.deepEqual(
      p.groups.map((g) => g.length),
      [81, 9, 9],
    );
    assert.ok(
      p.domains.every((m) => m === 511),
      "All 99 positions start unrestricted",
    );
  }
  // Compare whole answers and each individual group against independent
  // projections of ISS's complete assignments. Include unselected positions
  // in a sample only as one valid witness for the selected group.
  function verify(groups, key) {
    const expected = new Set(refs.map(key));
    const result = new Engine(p, undefined, groups).boundedSearch(expected.size, 10, 5000);
    assert(result && !result.capped, id);
    assert.equal(result.count, expected.size, id);
    assert.deepEqual(new Set(result.samples.map(key)), expected, id);
    for (const sample of result.samples)
      assert(
        refs.some((s) => String(s) === String(sample)),
        id,
      );
    console.log(id, groups?.join("+") ?? "joint", result.count, result.visits);
  }
  verify(undefined, String);
  let start = 0;
  for (const group of p.groups) {
    const end = start + group.length;
    verify([group.id], (s) => s.slice(start, end).join());
    start = end;
  }
}
