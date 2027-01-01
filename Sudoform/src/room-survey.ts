import { Engine } from "./engine.js";
import { replaceCount } from "./aqre.js";
import { rooms } from "./lits.js";
import { intentionRules } from "./intentions.js";
import type { IslandOption } from "./island-survey.js";
import type { Puzzle } from "./model.js";
import { scopeAt, editCount, countLayers, layerFor, digitColors } from "./puzzle-types.js";

export type CountIdentity = "all" | "layout" | "digits";

// Relax just the selected room. A solution supports one total and also
// the unnumbered choice. A capped sample never proves an absence.
export function compareRoom(
  p: Puzzle,
  cell: number,
  cap: number,
  prove = false,
  progress?: (r: IslandOption[]) => void,
  identity: CountIdentity = "all",
) {
  const { field: f, n } = p;
  if (
    identity !== "all" &&
    (f?.kind !== "template" || (identity !== "layout" && !(identity === "digits" && f.digits)))
  )
    throw Error("Choose an answer layer on this board.");
  if (f?.kind === "template") {
    const { tool, start } = layerFor(countLayers(n, f.definition), cell);
    const area = scopeAt(n, tool, cell - start);
    if (!area.length || !Number.isInteger(cap) || cap < 1 || cap > 10000)
      throw Error("Choose a nonempty neighborhood and a cap from 1 to 10,000.");
    const field = { ...f, counts: f.counts.slice() };
    editCount(field, cell, -1);
    return compareTotals(
      { ...p, field },
      field.counts,
      cell,
      area,
      cap,
      tool.tone,
      prove,
      progress,
      identity,
      tool.fixed && { cell: cell - start, tone: tool.fixed },
    );
  }
  if (f?.kind !== "aqre") throw Error("Choose an Aqre puzzle.");
  const area = rooms(n, f.areas).find((a) => a.includes(cell));
  if (!area || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a room and a cap from 1 to 10,000.");
  const counts = replaceCount(f.counts, area, cell, -1);
  return compareTotals({ ...p, field: { ...f, counts } }, counts, cell, area, cap, 1, prove, progress);
}

// Every complete answer supports blank. A numbered option additionally
// requires any fixed color of the newly numbered cell.
function compareTotals(
  q: Puzzle,
  counts: number[],
  cell: number,
  area: number[],
  cap: number,
  tone: 1 | 2,
  prove: boolean,
  progress?: (r: IslandOption[]) => void,
  identity: CountIdentity = "all",
  fixed?: { cell: number; tone: 1 | 2 },
) {
  const { n } = q;
  const offset = q.field!.digits ? n * n : 0;
  // On small stencils an open board often saturates each count faster
  // by direct probing. Keep a short sample to close nearly unique boards.
  const limit = q.field?.kind === "template" ? Math.min(256, Math.max(32, cap + 1)) : 256;
  const selected = identity === "all" ? undefined : [identity];
  // A single digit answer can admit several shadings with different totals.
  // Grouping it by one witness would erase valid choices, even with an
  // exhaustive digit count. Only reuse shading-determined samples.
  const share = identity !== "digits" || (q.field?.kind === "template" && exactMapping(n, q.field.allowed));
  const { samples, complete } = share
    ? new Engine(q, undefined, selected).sampleSpace(1, limit, 1600)
    : { samples: [], complete: false };
  const tally = new Uint16Array(area.length + 1);
  for (const answer of samples) {
    if (fixed && answer[fixed.cell + offset] !== fixed.tone) continue;
    tally[area.reduce((sum, i) => sum + Number(answer[i + offset] === tone), 0)]++;
  }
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
      const result = new Engine(q, undefined, selected).boundedSearch(cap, 0, budget);
      row.count = result?.count;
      row.capped = result?.capped;
    }
    if (row.count && q.intentions?.length) {
      const goals = intentionRules(q);
      row.intended = new Engine(q, [...goals, ...new Engine(q).rules]).boundedSearch(0, 0, budget)?.capped;
    }
    rows.push(row);
    if (rows.length % 4 === 0) progress?.(rows);
  }
  return rows;
}

function exactMapping(n: number, allowed: Parameters<typeof digitColors>[1]) {
  const { dark, light } = digitColors(n, allowed);
  return dark.length + light.length === n;
}
