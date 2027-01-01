import { Engine } from "./engine.js";
import { replaceCount } from "./aqre.js";
import { rooms } from "./lits.js";
import { intentionRule } from "./intentions.js";
import type { IslandOption } from "./island-survey.js";
import type { Puzzle } from "./model.js";

// Relax just the selected room. A solution supports one total and also
// the unnumbered choice. A capped sample never proves an absence.
export function compareRoom(
  p: Puzzle,
  cell: number,
  cap: number,
  prove = false,
  progress?: (r: IslandOption[]) => void,
) {
  const { field: f, n } = p;
  if (f?.kind !== "aqre") throw Error("Choose an Aqre puzzle.");
  const area = rooms(n, f.areas).find((a) => a.includes(cell));
  if (!area || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a room and a cap from 1 to 10,000.");
  const counts = replaceCount(f.counts, area, cell, -1);
  const q = { ...p, field: { ...f, counts } };
  const offset = f.digits ? n * n : 0;
  const { samples, complete } = new Engine(q).sampleSpace(1, 256, 1600);
  const tally = new Uint16Array(area.length + 1);
  for (const answer of samples) tally[area.reduce((sum, i) => sum + Number(answer[i + offset] === 1), 0)]++;
  const rows: IslandOption[] = [];
  const budget = prove ? Infinity : Math.max(n * n + 40, Math.floor(14000 / (area.length + 2)));
  for (let after = -1; after <= area.length; after++) {
    const count = after < 0 ? samples.length : tally[after];
    const row: IslandOption = { after };
    counts[cell] = after;
    if (complete || count > cap) {
      row.count = Math.min(count, cap);
      row.capped = count > cap;
    } else {
      const result = new Engine(q).boundedSearch(cap, 0, budget);
      row.count = result?.count;
      row.capped = result?.capped;
    }
    if (row.count && q.intentions?.length) {
      const goals = q.intentions.map((t) => intentionRule(q, t));
      row.intended = new Engine(q, [...goals, ...new Engine(q).rules]).boundedSearch(0, 0, budget)?.capped;
    }
    rows.push(row);
    if (rows.length % 4 === 0) progress?.(rows);
  }
  return rows;
}
