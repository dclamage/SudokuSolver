import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkGrid } from "../../dist/custom-grid.js";
import { blank, validate } from "../../dist/model.js";
import { generateMachine } from "../../dist/formula.js";
import { preset } from "../../dist/recipe-presets.js";

export const source =
  "https://docs.google.com/spreadsheets/d/1C5rQaYlDJb3HVzHJSp5UibgM9uo57fwRdxgUOl8t7nA/edit#gid=0&range=B";
export const inventory = readFileSync(new URL("inventory.tsv", import.meta.url), "utf8")
  .trimEnd()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [row, type, name, family, credit, ...rest] = line.split("\t");
    assert.ok(!rest.length && name && family && credit && ["rule", "template"].includes(type), line);
    return { id: Number(row), type, name, family, credit };
  });
export const cases = new Map();
export const seq = (n) => Array.from({ length: n }, (_, i) => i);
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const distinct = (a) => new Set(a).size === a.length;
export const pairs = (a, f) => a.slice(1).every((v, i) => f(a[i], v));

// Separated cells keep the example independent of unrequested peer restrictions.
export const path = (k) => [0, 12, 24, 28, 40, 52, 56, 68, 80].slice(0, k);
export const el = (kind, cells, value, extra = {}) => ({ kind, cells, value, ...extra });
export const built = (cells, ...elements) => ({ mode: "native", cells, elements });
export const custom = (cells, ...elements) => ({ mode: "custom", cells, elements });
export const combined = (cells, ...elements) => ({ mode: "combined", cells, elements });
export const missing = (reason) => ({ mode: "reference", reason });
export function restrict(cells, allowed, ...elements) {
  return { ...combined(cells, ...elements), allowed };
}
export function recipe(key, cells, options = {}, extra = {}, n = 9) {
  const e = preset(key, n);
  return { ...e, cells, recipe: { ...e.recipe, ...options }, ...extra };
}
export function graph(formula, scope, cells, options = {}, extra = {}) {
  return recipe("dots", cells, { scope, formula, ...options }, extra);
}
export function machine(cells, next, accept, start = "0", n = 9) {
  const formula = { start, next, accept };
  return el("machine", cells, undefined, { machine: { ...generateMachine(formula, n), formula } });
}

// Encode a small named state table as a regular editable Sudoform machine.
// Only the transition function sees the prefix. It never calls a reference predicate.
export function table(cells, start, step, finish, n = 9) {
  const states = [],
    transitions = [],
    pending = [],
    ids = new Map();
  function index(s) {
    const key = JSON.stringify(s);
    if (!ids.has(key)) {
      assert.ok(states.length < 128, "Example exceeds the state limit");
      ids.set(key, states.length);
      pending.push(s);
      states.push({ name: String(states.length), start: states.length === 0, accept: !!finish(s) });
    }
    return ids.get(key);
  }
  index(start);
  for (const [from, s] of pending.entries()) {
    const row = new Map();
    for (let d = 1; d <= n; d++) {
      const target = step(s, d);
      if (target === null) continue;
      const to = index(target);
      row.set(to, (row.get(to) || "") + d);
    }
    for (const [to, on] of row) transitions.push({ from, to, on });
  }
  return el("machine", cells, undefined, { machine: { states, transitions, examples: [] } });
}

// Literals are independently labeled witnesses. The first passes, the second fails.
export function define(rows, scope, oracle, setup, witnesses = []) {
  for (const id of [rows].flat()) {
    const meta = inventory.find((row) => row.id === id);
    assert.ok(meta && !cases.has(id), `Missing or repeated row ${id}`);
    const { mode, cells, elements, n = 9, allowed, reason, boxHeight } = setup;
    let puzzle;
    if(setup.layout){
      puzzle=validate(JSON.parse(JSON.stringify(setup.layout)));
      puzzle.title=meta.name+" · row "+id;
    }else if (setup.grid) {
      puzzle = JSON.parse(JSON.stringify(setup.grid));
      puzzle.title = meta.name + " · row " + id;
      const geom = checkGrid(puzzle);
      assert.ok(cells.length && cells.every((i) => geom.index.has(i)));
    } else if (mode !== "reference") {
      puzzle = blank(n, boxHeight);
      if (setup.exterior) puzzle.exterior = setup.exterior;
      puzzle.title = `${meta.name} · row ${id}`;
      puzzle.rules = scope;
      puzzle.elements = elements.map((e, i) => ({
        ...e,
        ...(["recipe", "machine"].includes(e.kind)
          ? { label: meta.name.slice(0, 69) + " " + (i + 1), description: scope }
          : {}),
      }));
      if (allowed) {
        const center = Array(n * n).fill(0);
        for (const [i, digits] of Object.entries(allowed)) {
          assert.ok(digits.length);
          center[i] = digits.reduce((m, d) => m | (1 << (d - 1)), 0);
        }
        puzzle.givenMarks = { center, corner: Array(n * n).fill(0) };
      }
      puzzle = validate(JSON.parse(JSON.stringify(puzzle)));
      assert.ok(
        distinct(cells) &&
          cells.length &&
          cells.every((i) => i >= 0 && i < n * n + (puzzle.exterior?.cells.length ?? 0)),
      );
    } else assert.ok(reason && witnesses.length >= 2, `Row ${id} needs a gap and witnesses`);
    cases.set(id, {
      ...meta,
      scope,
      mode,
      cells,
      puzzle,
      reason,
      oracle,
      witnesses: witnesses.map((w) => (typeof w === "string" ? Array.from(w, Number) : w)),
    });
  }
}
