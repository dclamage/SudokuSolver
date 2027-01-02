import { Engine } from "./engine.js";
import { checkGrid, gridEngine, type CustomGrid } from "./custom-grid.js";
import { replaceCount } from "./aqre.js";
import { rooms } from "./lits.js";
import { intentionRules } from "./intentions.js";
import type { IslandOption } from "./island-survey.js";
import type { Puzzle } from "./model.js";
import { scopeAt, editCount, countLayers, layerFor, digitColors } from "./puzzle-types.js";

export type CountIdentity = "all" | "layout" | "digits";

export function compareGridCount(
  p: CustomGrid,
  cell: number,
  cap: number,
  prove = false,
  progress?: (r: IslandOption[]) => void,
) {
  const g = checkGrid(p);
  if (!p.template) throw Error("Choose a count grid.");
  const { tool, start } = layerFor(countLayers(g.width, p.template.definition, g.height), cell);
  const area = scopeAt(g.width, tool, cell - start, g.height);
  if (!area.length || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a nonempty neighborhood and a cap from 1 to 10,000.");
  const template = { ...p.template, counts: p.template.counts.slice() };
  editCount(template, cell, -1);
  const q = { ...p, template };
  return compareTotals(
    {
      offset: 0,
      size: g.active.length,
      share: true,
      stencil: true,
      engine: () => gridEngine(q, g),
      goals: Object.keys(q.intentions).length ? () => gridEngine(q, g, true) : undefined,
    },
    template.counts,
    cell,
    area,
    cap,
    tool.tone,
    prove,
    progress,
    tool.fixed && { cell: cell - start, tone: tool.fixed },
  );
}

export function counters(q: Puzzle, identity: CountIdentity) {
  const selected = identity === "all" ? undefined : [identity];
  // A single digit answer can admit several shadings with different totals.
  // Grouping it by one witness would erase valid choices, even with an
  // exhaustive digit count. Only reuse shading-determined samples.
  const share = identity !== "digits" || (q.field?.kind === "template" && exactMapping(q.n, q.field.allowed));
  return {
    size: q.n * q.n,
    offset: q.field!.digits ? q.n * q.n : 0,
    stencil: q.field?.kind === "template",
    share,
    engine: () => new Engine(q, undefined, selected),
    goals: q.intentions?.length
      ? () => new Engine(q, [...intentionRules(q), ...new Engine(q).rules])
      : undefined,
  };
}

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
      counters({ ...p, field }, identity),
      field.counts,
      cell,
      area,
      cap,
      tool.tone,
      prove,
      progress,
      tool.fixed && { cell: cell - start, tone: tool.fixed },
    );
  }
  if (f?.kind !== "aqre") throw Error("Choose an Aqre puzzle.");
  const area = rooms(n, f.areas).find((a) => a.includes(cell));
  if (!area || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a room and a cap from 1 to 10,000.");
  const counts = replaceCount(f.counts, area, cell, -1);
  return compareTotals(
    counters({ ...p, field: { ...f, counts } }, identity),
    counts,
    cell,
    area,
    cap,
    1,
    prove,
    progress,
  );
}

// Every complete answer supports blank. A numbered option additionally
// requires any fixed color of the newly numbered cell.
function compareTotals(
  source: ReturnType<typeof counters>,
  counts: number[],
  cell: number,
  area: number[],
  cap: number,
  tone: 1 | 2,
  prove: boolean,
  progress?: (r: IslandOption[]) => void,
  fixed?: { cell: number; tone: 1 | 2 },
) {
  const { size, offset, share, stencil } = source;
  // On small stencils an open board often saturates each count faster
  // by direct probing. Keep a short sample to close nearly unique boards.
  const limit = stencil ? Math.min(256, Math.max(32, cap + 1)) : 256;
  const { samples, complete } = share
    ? source.engine().sampleSpace(1, limit, 1600)
    : { samples: [], complete: false };
  const tally = new Uint16Array(area.length + 1);
  for (const answer of samples) {
    if (fixed && answer[fixed.cell + offset] !== fixed.tone) continue;
    tally[area.reduce((sum, i) => sum + Number(answer[i + offset] === tone), 0)]++;
  }
  const rows: IslandOption[] = [];
  const budget = prove ? Infinity : Math.max(size + 40, Math.floor(14000 / (area.length + 2)));
  for (let after = -1; after <= area.length; after++) {
    const count = after < 0 ? samples.length : tally[after];
    const row: IslandOption = { after };
    counts[cell] = after;
    if (complete || count > cap) {
      row.count = Math.min(count, cap);
      row.capped = count > cap;
    } else {
      const result = source.engine().boundedSearch(cap, 0, budget);
      row.count = result?.count;
      row.capped = result?.capped;
    }
    if (row.count && source.goals) row.intended = source.goals().boundedSearch(0, 0, budget)?.capped;
    rows.push(row);
    if (rows.length % 4 === 0) progress?.(rows);
  }
  return rows;
}

function exactMapping(n: number, allowed: Parameters<typeof digitColors>[1]) {
  const { dark, light } = digitColors(n, allowed);
  return dark.length + light.length === n;
}
