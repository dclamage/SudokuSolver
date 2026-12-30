import type { Puzzle } from "./model.js";

// The size alphabet of a Fillomino is independent of its board order.
export const valueCount = (p: Puzzle) => p.fill?.max ?? p.n;
export const valueText = (p: Puzzle, d: number) => (d ? d.toString(p.fill ? 10 : 17).toUpperCase() : "");
