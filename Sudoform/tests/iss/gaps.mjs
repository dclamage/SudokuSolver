// Inspect every encoded document, including rules hidden behind an earlier
// rejection. Only the separately supplied, trusted ISS checkout runs code.
import assert from "node:assert/strict";
import { searchApi } from "./search-api.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { liveWidth } from "./profile.mjs";
import { translateForSearch as translate, Unsupported } from "./translate.mjs";

const [index, upstream, output, ...auditPaths] = process.argv.slice(2);
if (!output || !auditPaths.length)
  throw Error(
    "Supply index, trusted ISS checkout, output JSON, audit JSON and any timeout retries in order.",
  );
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const { rows, generated_at } = read(join(index, "data/mappings.json"));
assert(generated_at);
const audit = new Map();
for (const [i, file] of auditPaths.entries()) {
  const run = read(file);
  assert.equal(run.generated_at, generated_at, "Mixed index snapshots");
  const ids = new Set();
  for (const r of run.results) {
    assert(!ids.has(r.id), "Duplicate audit ID");
    ids.add(r.id);
    if (i) assert.equal(audit.get(r.id)?.status, "timeout", r.id);
    audit.set(r.id, r);
  }
}
assert.equal(audit.size, rows.length);
globalThis.self = globalThis;
self.VERSION_PARAM = "";
const load = (file) => import(pathToFileURL(resolve(upstream, "js", file)));
const { SudokuParser } = await load("sudoku_parser.js");
const { SudokuConstraint } = await load("sudoku_constraint.js");
const api = await searchApi(load);
const { NFASerializer, regexToNFA } = api;

const machines = new Map();
function measure(c, geo) {
  const regex = c.type === "Regex";
  const lengths = regex ? [c.cells.length] : c.segments.map((s) => s.length);
  const key = JSON.stringify([regex, c.pattern ?? c.encodedNFA, geo.numValues, geo.valueOffset, lengths]);
  if (!machines.has(key)) {
    const machine = regex
      ? regexToNFA(c.pattern, geo.numValues, geo.valueOffset)
      : NFASerializer.deserialize(c.encodedNFA);
    const steps = [];
    for (const [i, len] of lengths.entries()) {
      if (i) steps.push(true);
      for (let j = 0; j < len; j++) steps.push(false);
    }
    const count = machine.numStates();
    const width = count > 128 ? liveWidth(machine, steps, geo.numValues) : 0;
    machines.set(key, { count, width });
  }
  return machines.get(key);
}
function rejection(parsed) {
  try {
    translate(parsed, api);
    return null;
  } catch (e) {
    if (e instanceof Unsupported) return e.message;
    throw e;
  }
}
function inspect(parsed, reason) {
  const geo = parsed.getGeometry();
  geo.addVarCellsForConstraints(parsed.constraints);
  const { numRows: height, numCols: width, numValues: symbols, valueOffset, gridType: grid } = geo;
  const group = Array(geo.totalCells()).fill("grid");
  for (const { prefix, cells } of geo.varCellGroups()) for (const i of cells) group[i] = prefix;
  const mixed = new Set(),
    leaves = new Set();
  const types = new Set(),
    repeat = new Set(),
    flags = new Set(),
    isolated = new Set();
  if (grid !== "Sudoku") flags.add(grid);
  if (width !== height) flags.add("Rectangle");
  if (height < 4 || width < 4 || height > 16 || width > 16) flags.add("Board dimension outside 4–16");
  if (symbols !== Math.max(width, height)) flags.add("Independent alphabet size");
  if (valueOffset) flags.add("Shifted alphabet");
  const geometry = flags.size > 0;
  let maxWidth = 0,
    maxGroup = 0;
  let groups = 0,
    variables = 0,
    maxStates = 0,
    widestChoice = 0,
    maxTerms = 0,
    maxAbsCoefficient = 0;
  // Do not expand Replicate. The question is which features appear in
  // the source, so a template and a thousand copies have the same weight.
  function visit(c) {
    const t = c.type;
    types.add(t);
    if (t === "Var") {
      groups++;
      maxGroup = Math.max(maxGroup, c.count);
      variables += c.count;
      if (c.count === geo.numGridCells) flags.add("Board-sized Var");
      if (c.columns) flags.add("Shaped Var");
      if (c.count === 1) flags.add("Scalar Var");
    }
    if (t === "Or") widestChoice = Math.max(widestChoice, c.constraints.length);
    if (t === "NFA" || t === "Regex") {
      const { count, width } = measure(c, geo);
      maxStates = Math.max(maxStates, count);
      maxWidth = Math.max(maxWidth, width);
      if (count > 128 && !width) flags.add("No accepting path at source length");
      if (width > 128) flags.add("Live width above 128");
      if (t === "NFA" && c.segments.length > 1) flags.add("Segmented NFA");
    }
    if (t === "Sum" && c.coeffs) {
      flags.add("Weighted sum");
      maxTerms = Math.max(maxTerms, c.coeffs.length);
      for (const w of c.coeffs) maxAbsCoefficient = Math.max(maxAbsCoefficient, Math.abs(w));
    }
    const cells = t === "NFA" ? c.segments.flat() : Array.isArray(c.cells) ? c.cells : [];
    const ids = cells.filter((id) => id && id !== "LOOP");
    if (new Set(ids).size !== ids.length) repeat.add(t);
    // Count explicit scopes, not implicit references, replicated copies
    // or links mediated by an AND/OR parent.
    if (ids.length > 1 && geo.totalCells() > geo.numGridCells) {
      const scopes = new Set(ids.map((id) => group[geo.parseCellId(id).cellIndex]));
      if (scopes.size > 1) {
        mixed.add(t);
        if (scopes.has("grid")) flags.add("Grid and extra cells in one rule");
        scopes.delete("grid");
        if (scopes.size > 1) flags.add("Multiple extra groups in one rule");
      }
    }
    if (cells.includes("LOOP")) flags.add("Loop token");
    for (const child of c.constraints ?? []) visit(child);
  }
  for (const c of parsed.constraints) visit(c);
  if (maxStates > 128) flags.add("Machine above 128 states");
  if (maxAbsCoefficient > 1) flags.add("Nonunit coefficient");
  if (groups > 1) flags.add("Multiple Var groups");
  if (repeat.size) flags.add("Repeated reference");
  if (widestChoice > 2) flags.add("Wide Or");
  // A validation failure can obscure which source clue produced it.
  // A stand-alone error is diagnostic only. Never promote a successful
  // isolated translation to evidence that its parent puzzle works.
  if ((reason?.startsWith("Document ·") || reason === "Weighted sum state limit") && !geometry) {
    // Isolated rules can still refer to every declared variable group.
    const config = parsed.constraints.filter((c) =>
      ["Shape", "Jigsaw", "NoBoxes", "RegionSize", "Var", "ChaosConstruction", "YinYang", "Doppelganger"].includes(c.type),
    );
    function isolate(c, top) {
      if (config.includes(c)) return;
      // The translator registers extra cells on a fresh geometry for each isolated rule.
      const err = rejection(new SudokuConstraint.Container([...config, c]));
      if (err && top) isolated.add(c.type + " · " + err);
      if (err && c.constraints) {
        for (const child of c.constraints) isolate(child, false);
      } else if (err === reason) {
        const size = c.type === "NFA" ? c.segments.flat().length : c.cells?.length;
        const empty = c.type === "NFA" && c.segments.some((s) => !s.length);
        leaves.add(
          c.type + (size === undefined ? "" : " (" + size + ")") + (empty ? " with empty segment" : ""),
        );
      }
    }
    for (const c of parsed.constraints) isolate(c, true);
  }
  return {
    grid,
    height,
    width,
    symbols,
    first: 1 + valueOffset,
    geometry,
    groups,
    variables,
    maxGroup,
    maxWidth,
    extraCells: geo.totalCells() - geo.numGridCells,
    maxStates,
    maxTerms,
    maxAbsCoefficient,
    widestChoice,
    mixed: [...mixed].sort(),
    types: [...types].sort(),
    repeats: [...repeat].sort(),
    flags: [...flags].sort(),
    isolated: [...isolated].sort(),
    leaves: [...leaves].sort(),
  };
}
const result = [];
for (const row of rows) {
  const id = row.puzzle_id;
  assert(/^[\w-]+(\.\d+)?$/.test(id) && audit.has(id), id);
  const { status, reason, source, expected } = audit.get(id);
  assert(
    ["matched", "unsupported", "no completed reference"].includes(status),
    id + ": unresolved " + status,
  );
  assert.equal(source, row.status, id);
  assert.equal(expected, row.solutions_found, id);
  const eligible =
    source === "validated" &&
    row.search_completed &&
    !row.hit_cap &&
    Number.isInteger(expected) &&
    expected >= 1 &&
    expected <= 10;
  assert.equal(status !== "no completed reference", !!eligible, id);
  audit.delete(id);
  if (!row.iss_size) {
    assert.equal(status, "no completed reference");
    result.push({ id, status, encoded: false });
    continue;
  }
  const src = readFileSync(join(index, "data", "puzzles", id, "puzzle.iss"), "utf8");
  const parsed = SudokuParser.parseText(src);
  const firstStop = rejection(parsed);
  if (status === "unsupported") assert.equal(firstStop, reason, id);
  if (status === "matched") assert.equal(firstStop, null, id);
  result.push({ id, status, encoded: true, firstStop, ...inspect(parsed, firstStop) });
}
assert.equal(audit.size, 0);
writeFileSync(output, JSON.stringify({ generated_at, rows: result }));
const count = (list) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(list, String))
      .sort((a, b) => b[1].length - a[1].length)
      .map(([name, items]) => [name, items.length]),
  );
const unsupported = result.filter((r) => r.status === "unsupported");
console.log("Audit", count(result.map((r) => r.status)));
console.log("First rejection", count(unsupported.map((r) => r.firstStop)));
console.log("Overlapping features", count(unsupported.flatMap((r) => r.flags)));

const matchedTypes = new Set(result.filter((r) => r.status === "matched").flatMap((r) => r.types));
console.log(
  "Only in rejected vs matched",
  count(unsupported.flatMap((r) => r.types.filter((t) => !matchedTypes.has(t)))),
);
console.log("Mixed scopes by type", count(unsupported.flatMap((r) => r.mixed)));
console.log("Rejected entries", {
  boardOrVar: unsupported.filter((r) => r.geometry || r.groups).length,
  boardAndVar: unsupported.filter((r) => r.geometry && r.groups).length,
  boardOrVarOrLayers: unsupported.filter(
    (r) => r.geometry || r.groups || r.types.includes("YinYang") || r.types.includes("ChaosConstruction"),
  ).length,
  mixedScopes: unsupported.filter((r) => r.mixed.length).length,
  oversizedWithSmallWidth: unsupported.filter((r) => r.maxStates > 128 && r.maxWidth <= 128).length,
});
