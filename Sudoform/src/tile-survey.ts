import { Engine } from "./engine.js";
import { rooms, tetrominoes } from "./lits.js";
import type { Puzzle } from "./model.js";

export function tileSurvey(p: Puzzle, cell: number, cap: number) {
  const { field: f, n } = p;
  if (f?.kind !== "lits" || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a LITS room and a cap from 1 to 10,000.");
  const area = rooms(n, f.areas).find((a) => a.includes(cell));
  if (!area) throw Error("Choose a LITS room.");
  const e = new Engine(p);
  const b = e.root.slice(),
    off = f.digits ? n * n : 0;
  const valid = e.propagate(b);
  const options = tetrominoes(n, area).map((t) => {
    if (!valid || t.cells.some((i) => !(b[off + i] & 1))) return { ...t, count: 0, capped: false };
    const trial = b.slice();
    for (const i of t.cells) trial[off + i] = 1;
    const s = e.search(cap, 0, trial);
    return { ...t, count: s.count, capped: s.capped };
  });
  const supported = options.filter((t) => t.count).sort((a, b) => a.count - b.count || +a.capped - +b.capped);
  return { area, total: options.length, supported };
}
export type TileSurvey = ReturnType<typeof tileSurvey>;
