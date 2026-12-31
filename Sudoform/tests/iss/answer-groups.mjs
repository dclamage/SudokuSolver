// Selected Var encodings exercise the domain compiler without claiming
// they can be imported as editable Sudoform documents.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { groupedProblem } from "../../dist/answer-groups.js";
import { anyBranch } from "../../dist/choices.js";
import { Engine } from "../../dist/engine.js";
import { generateMachine } from "../../dist/formula.js";
import { machineRule } from "../../dist/machine.js";
import { blank } from "../../dist/model.js";
import { compile, compileElement, distinct } from "../../dist/rules.js";
import { convertNFA } from "./translate.mjs";

const [index, upstream] = process.argv.slice(2);
if (!upstream) throw Error("Supply the ISS index and trusted solver checkout.");
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(resolve(upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuBuilder } = await load("solver/sudoku_builder.js");
const { NFASerializer } = await load("nfa_builder.js");

function bind(parsed) {
  const geo = parsed.getGeometry();
  geo.addVarCellsForConstraints(parsed.constraints);
  const n = geo.numRows;
  assert.equal(geo.gridType, "Sudoku");
  assert.equal(geo.valueOffset, 0);
  assert.equal(geo.numCols, n);
  assert.equal(geo.numValues, n);
  const p = blank(n);
  const groups = [
    { prefix: "grid", cells: Array.from({ length: n * n }, (_, i) => i) },
    ...geo.varCellGroups(),
  ];
  return groupedProblem(
    groups.map((g) => ({ id: g.prefix, role: "answer", domains: g.cells.map(() => (1 << n) - 1) })),
    (slot) => {
      const ids = new Map();
      for (const { prefix, cells } of groups)
        cells.forEach((i, j) => {
          const position = slot(prefix, j);
          assert.equal(position, i);
          ids.set(geo.makeCellIdFromIndex(i), position);
        });
      function address(id) {
        assert(ids.has(id), id);
        return ids.get(id);
      }
      function rules(c) {
        const cells = Array.isArray(c.cells) ? c.cells.map(address) : undefined;
        switch (c.type) {
          case "Shape":
          case "Var":
            return [];
          case "Given":
            return compileElement(p, { kind: "values", cells: [address(c.cell)], numbers: c.values });
          case "AllDifferent":
            return [distinct(cells, n)];
          case "Thermo":
            return compileElement(p, { kind: "thermo", cells });
          case "ContainExact": {
            assert.equal(c.values, "1_1");
            return [
              machineRule(
                generateMachine({ start: "0", next: "d!=1?s:s==2?-1:s+1", accept: "s==2" }, n),
                n,
                cells,
              ),
            ];
          }
          case "And":
            return c.constraints.flatMap(rules);
          case "Or": {
            const branches = c.constraints.map(rules);
            const scope = [...new Set(branches.flat(1).flatMap((r) => r.cells))];
            return [anyBranch(scope, branches, new Uint16Array(geo.totalCells()))];
          }
          case "NFA": {
            const a = NFASerializer.deserialize(c.encodedNFA);
            const cuts = [];
            let len = 0;
            for (const segment of c.segments.slice(0, -1)) cuts.push((len += segment.length));
            return [machineRule(convertNFA(a, n, !!cuts.length), n, c.segments.flat().map(address), cuts)];
          }
          default:
            throw Error(c.type);
        }
      }
      return [...compile(p), ...parsed.constraints.flatMap(rules)];
    },
  );
}

for (const id of ["kxcFKeyER0o.2", "5i7-TPXuGBA.2", "sVbb4gYqcFs", "GNu0MnrAtAA"]) {
  const parsed = SudokuParser.parseText(readFileSync(join(index, "data/puzzles", id, "puzzle.iss"), "utf8"));
  const p = bind(parsed);
  const solver = SudokuBuilder.build(parsed);
  const refs = [];
  for (let i = 0; i <= 10; i++) {
    const values = solver.nthSolution(i);
    if (!values) break;
    refs.push(Array.from(values));
  }
  assert(refs.length > 0 && refs.length <= 10);
  // The unrestricted Numbered Difference search is still expensive.
  // Fix only the grid to test recovery of both exterior clue groups.
  if (id === "GNu0MnrAtAA") {
    assert.equal(refs.length, 1);
    assert.deepEqual(
      p.groups.map((g) => g.length),
      [81, 9, 9],
    );
    for (let i = 0; i < 81; i++) p.domains[i] = 1 << (refs[0][i] - 1);
    console.log(id, "fixed grid, 18 unknown exterior values");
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
