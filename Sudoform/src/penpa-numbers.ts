import type { PenpaData } from "./penpa-data.js";
import { entries } from "./penpa-layout.js";

export function plainNumbers(data: PenpaData, maximum: number) {
  return entries(data, "number").map(([id, value]) => {
    if (
      !/^\d+$/.test(id) ||
      String(Number(id)) !== id ||
      !Number.isSafeInteger(Number(id)) ||
      !Array.isArray(value) ||
      value.length !== 3 ||
      value[1] !== 1 ||
      value[2] !== "1" ||
      typeof value[0] !== "string" ||
      !/^[1-9]\d*$/.test(value[0]) ||
      Number(value[0]) > maximum
    )
      throw Error(`Use ordinary numbers from 1 to ${maximum}.`);
    return [Number(id), Number(value[0])] as const;
  });
}

// Penpa can omit givens from the number answer. Keep the combined
// answer local to validation and never write it to the document.
export function readNumbers(layer: unknown, cell: (id: number) => number, givens: number[], maximum: number) {
  if (!Array.isArray(layer)) throw Error("Missing number answer layer.");
  const values = givens.slice(),
    seen = new Set<number>();
  for (const entry of layer) {
    if (typeof entry !== "string" || !/^\d+,[1-9]\d*$/.test(entry))
      throw Error("The answer must contain plain numbers.");
    const [id, value] = entry.split(",").map(Number);
    const i = cell(id);
    if (i < 0 || i >= values.length || value > maximum || seen.has(i) || (givens[i] && givens[i] !== value))
      throw Error("The answer repeats a cell, is out of range or contradicts a given.");
    seen.add(i);
    values[i] = value;
  }
  if (values.some((v) => !v)) throw Error("The supplied answer is missing cells.");
  return values;
}
