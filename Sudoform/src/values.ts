import type { Puzzle } from "./model.js";

// The size alphabet of a Fillomino is independent of its board order.
export const valueCount = (p: Puzzle) => p.fill?.max ?? p.n;
export const wideFill = (p: Puzzle) => !!p.fill && p.fill.max > 16;
export const markLimit = (p: Puzzle) => (1 << Math.min(16, valueCount(p))) - 1;
export function validLargeSizes(values: number[], p: Puzzle) {
  return (
    !!p.fill &&
    Array.isArray(values) &&
    values.length <= p.n * p.n &&
    values.every((d) => Number.isInteger(d) && d >= 17 && d <= p.fill!.max) &&
    new Set(values).size === values.length
  );
}
export const valueText = (p: Puzzle, d: number) => (d ? d.toString(p.fill ? 10 : 17).toUpperCase() : "");
