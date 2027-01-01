import { blank, range, validate, type ElementSpec } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { areas, entries, guard } from "./penpa-layout.js";
import { readNumbers } from "./penpa-numbers.js";
import { fitsArithmetic, type Operator } from "./tomtom.js";

export function hasArithmeticCages(data: PenpaData) {
  return !!entries(data, "numberS").length && !!entries(data, "lineE").length;
}

const signs: Record<string, Operator> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "－": "-",
  "×": "*",
  x: "*",
  X: "*",
  "*": "*",
  "÷": "/",
  "/": "/",
};

function target(raw: unknown): Pick<ElementSpec, "value" | "operation" | "label"> {
  if (!Array.isArray(raw) || raw.length !== 2 || raw[1] !== 1 || typeof raw[0] !== "string")
    throw Error("Use plain, small corner numbers for TomTom cages.");
  const text = raw[0].trim();
  if (text === "?") return { label: "?" };
  const match = /^([−－-]?\d+)\s*([+−－×÷xX*/-]?)$/.exec(text);
  if (!match) throw Error("Use an integer followed by an optional +, −, × or ÷.");
  const value = Number(match[1].replace(/[−－]/, "-"));
  if (!Number.isSafeInteger(value)) throw Error("This cage number is too large.");
  return { value, operation: signs[match[2]] };
}

export function penpaTomTom(data: PenpaData) {
  guard(data, ["number", "lineE", "deletelineE", "numberS", "surface"]);
  const { n, plane, cell, answer } = data;
  const p = blank(n);
  p.houses = { rows: true, columns: true, regions: false };
  p.regions.fill(0);
  p.title = data.title.slice(0, 100) || "TomTom";
  p.author = data.author.slice(0, 100);
  const { regions, count } = areas(data, [2, 21]);
  const groups: ElementSpec[] = range(count).map(() => ({ kind: "tomtom", cells: [] }));
  regions.forEach((id, i) => groups[id].cells.push(i));
  const notes: string[] = [];
  let ignored = 0,
    moved = 0,
    question = 0,
    blankCount = 0,
    numeric = 0;
  for (const [id, raw] of entries(data, "number")) {
    if (!/^\d+$/.test(id) || !Array.isArray(raw) || raw[1] !== 1)
      throw Error("Unrecognized number in this TomTom drawing.");
    const i = cell(+id);
    if (i < 0 && raw[2] === "6") {
      ignored++;
      continue;
    }
    if (i < 0 || raw[2] !== "1" || !/^\d+$/.test(String(raw[0])) || +raw[0] < 1 || +raw[0] > n || p.givens[i])
      throw Error("Use plain 1–N digits for TomTom givens.");
    p.givens[i] = Number(raw[0]);
  }
  // Small numbers are on a separate plane with four slots per cell.
  // The clue belongs to its whole connected room, even if it was not
  // placed on the first cell of that room.
  for (const [id, raw] of entries(data, "numberS")) {
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(+id) || +id % 4)
      throw Error("Use the upper-left corner for each result.");
    const i = cell(+id / 4 - plane);
    const clue = target(raw);
    if (i < 0) {
      ignored++;
      continue;
    }
    const e = groups[regions[i]];
    if (e.value !== undefined || e.label !== undefined)
      throw Error("Two clues share a cage. Check its borders.");
    if (e.cells[0] !== i) moved++;
    if (clue.label) question++;
    else numeric++;
    Object.assign(e, clue);
  }
  if (!numeric && !question) throw Error("No TomTom results inside the grid.");
  for (const e of groups) {
    if (e.value === undefined && e.label === undefined) {
      blankCount++;
      e.label = "";
    }
    p.elements.push(e);
  }
  const gray: number[] = [];
  for (const [id, style] of entries(data, "surface")) {
    const i = cell(+id);
    if (!/^\d+$/.test(id) || i < 0 || style !== 3)
      throw Error("Only gray cell backgrounds are supported here.");
    gray.push(i);
  }
  if (gray.length) {
    p.elements.push({ kind: "shade", color: "#d3d3d3", cells: gray });
    notes.push("Gray shading is decorative.");
  }
  if (question || blankCount)
    notes.push(
      `${question} marked ?, ${blankCount} blank. These are unrestricted.`,
    );
  if (moved) notes.push("Moved corner clues to cage starts.");
  const extra =
    entries(data, "lineE").filter(([, style]) => style === 80).length + entries(data, "deletelineE").length;
  if (extra) notes.push("Omitted extra line marks and erasures.");
  if (ignored) notes.push("Omitted off-grid labels.");
  validate(p);
  if (answer !== undefined) {
    if (
      !Array.isArray(answer) ||
      answer.length !== 6 ||
      answer.some((row, i) => !Array.isArray(row) || (i !== 4 && row.length))
    )
      throw Error("Use a TomTom answer with only the number layer.");
    const values = readNumbers(answer[4], cell, p.givens, n);
    const ids = range(n);
    for (const i of ids)
      if (
        new Set(ids.map((j) => values[n * i + j])).size !== n ||
        new Set(ids.map((j) => values[n * j + i])).size !== n
      )
        throw Error("TomTom answers need 1–N once in every row and column.");
    for (const e of groups) {
      if (e.value === undefined) continue;
      let sum = 0,
        product = 1,
        max = 0;
      for (const i of e.cells) {
        sum += values[i];
        product *= values[i];
        max = Math.max(max, values[i]);
      }
      if (!fitsArithmetic(e.value, e.operation, sum, product, max))
        throw Error("A TomTom result disagrees with the answer.");
    }
  }
  return { p, checked: answer !== undefined, numeric, notes: notes.join(" ") };
}
