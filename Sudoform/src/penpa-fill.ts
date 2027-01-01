import { fillLabels, newFill } from "./fillomino.js";
import { validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { entries, guard } from "./penpa-layout.js";
import { plainNumbers, readNumbers } from "./penpa-numbers.js";

// Plain in-grid numbers 1–3 also fit a Slitherlink drawing. Do not
// examine the answer or the author's text to resolve that ambiguity.
export function canBeFill(data: PenpaData) {
  const numbers = entries(data, "number");
  return (
    !!numbers.length &&
    !entries(data, "symbol").length &&
    !entries(data, "lineE").length &&
    numbers.every(
      ([id, v]) =>
        data.cell(Number(id)) >= 0 &&
        Array.isArray(v) &&
        v[2] === "1" &&
        typeof v[0] === "string" &&
        /^[1-9]\d*$/.test(v[0]),
    )
  );
}

function verifyBoundaries(data: PenpaData, values: number[], lines: unknown) {
  if (!Array.isArray(lines)) throw Error("Expected the Fillomino boundary layer.");
  const { n, stride, plane, origin } = data;
  const expected = new Set<string>();
  for (let i = 0; i < values.length; i++) {
    const x = i % n,
      y = Math.floor(i / n);
    // The southeast corner of a cell has its center's coordinates in
    // the vertex plane. The outside frame is not part of the answer.
    const v = origin + plane + y * stride + x;
    if (x + 1 < n && values[i] !== values[i + 1]) expected.add(`${v - stride},${v}`);
    if (y + 1 < n && values[i] !== values[i + n]) expected.add(`${v - 1},${v}`);
  }
  for (const item of lines) {
    if (typeof item !== "string" || !/^([1-9]\d*),([1-9]\d*),1$/.test(item))
      throw Error("Use ordinary Fillomino boundary segments in the answer.");
    const [u, v] = item.split(",").map(Number);
    if (!expected.delete(`${Math.min(u, v)},${Math.max(u, v)}`))
      throw Error("An answer boundary is repeated or disagrees with the numbers.");
  }
  if (expected.size) throw Error("Some Fillomino boundaries are missing from the answer.");
}

export function penpaFill(data: PenpaData) {
  guard(data, ["number"]);
  const { n, answer } = data;
  const p = newFill(n);
  p.title = data.title.slice(0, 100) || "Fillomino";
  p.author = data.author.slice(0, 100);
  for (const [id, d] of plainNumbers(data, n * n)) {
    const i = data.cell(id);
    if (i < 0 || p.givens[i]) throw Error("Place one size per cell inside the Fillomino grid.");
    p.givens[i] = d;
  }
  if (!p.givens.some(Boolean)) throw Error("Choose a drawing with Fillomino sizes.");
  validate(p);
  if (answer !== undefined) {
    if (!Array.isArray(answer) || answer.length !== 2)
      throw Error("A Fillomino answer needs numbers and region boundaries.");
    const values = readNumbers(answer[0], data.cell, p.givens, n * n);
    const labels = fillLabels(n, values);
    const sizes = new Uint16Array(n * n);
    for (const j of labels) sizes[j]++;
    if (values.some((v, i) => v !== sizes[labels[i]]))
      throw Error("The supplied answer has a region of the wrong size.");
    verifyBoundaries(data, values, answer[1]);
  }
  return { p, checked: answer !== undefined };
}
