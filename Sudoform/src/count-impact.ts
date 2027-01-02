import { checkGrid, gridEngine, type CustomGrid } from "./custom-grid.js";
import type { CountGuide } from "./count-guide.js";
import type { ClueImpact } from "./example-survey.js";
import type { Puzzle } from "./model.js";
import { countLayers, scopeAt, type Template } from "./puzzle-types.js";
import { counters, type CountIdentity } from "./room-survey.js";

export interface CountMap {
  rows: ClueImpact[];
  baseline?: number; // Exact public count if the sample covered every answer.
}

// Branch once on the storage format. The same stencil, projection and
// capped counting logic applies to physical grids and digit hybrids.
function prepare(p: Puzzle | CustomGrid, identity: CountIdentity) {
  if ("format" in p) {
    if (!p.template || identity !== "all") throw Error("Choose a standalone count grid.");
    const g = checkGrid(p);
    const template = { ...p.template, counts: p.template.counts.slice(), tips: [] };
    const q = { ...p, template };
    return {
      n: g.width, size: g.active.length, offset: 0, share: true, template,
      engine: () => gridEngine(q, g),
    };
  }
  const f = p.field;
  if (f?.kind !== "template" || (identity === "digits" && !f.digits)) throw Error("Choose a count layer.");
  const field = { ...f, counts: f.counts.slice(), tips: [] };
  return { ...counters({ ...p, field }, identity), n: p.n, template: field };
}

// A printed number is an erasure. It can admit answers missing from every
// sample, even when the entire current answer set has been enumerated.
export function surveyCounts(
  p: Puzzle | CustomGrid,
  guide: CountGuide,
  cap: number,
  identity: CountIdentity = "all",
  prove = false,
  progress?: (map: CountMap) => void,
) {
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Choose a limit from 1 to 10,000.");
  const { n, size, offset, engine, share, template } = prepare(p, identity);
  const { counts } = template;
  if (guide.layout.length !== size || guide.counts.length !== counts.length)
    throw Error("Choose a guide for this grid.");
  const rows: ClueImpact[] = guide.counts.map((v) => v < 0 ? null : {});
  const map: CountMap = { rows };
  let near: number[] | undefined = offset ? undefined : guide.layout;
  if (counts.some((v, i) => v < 0 && rows[i])) {
    const base = engine();
    if (offset) {
      // Prefer nearby digit grids, too. Clamp the shading only on a
      // temporary root used to pick the starting witness for traversal.
      const start = base.root.slice();
      for (let i = 0; i < size; i++) start[offset + i] &= guide.layout[i];
      near = base.boundedSearch(0, 1, 512, start)?.solution;
    }
    const limit = Math.min(256, Math.max(32, 3 * cap + 12));
    const { samples, complete } = base.sampleSpace(1, limit, 1800, near);
    if (complete && samples.length <= cap) map.baseline = samples.length;
    scoreSamples(template, guide, n, size / n, offset, cap, rows, samples, share && complete);
  }
  let last = 0;
  const budget = Math.max(size + 64, Math.min(1800, Math.floor(60000 / counts.length)));
  for (let pass = 0; pass <= Number(prove); pass++) {
    for (let at = 0; at < counts.length; at++) {
      const row = rows[at];
      if (!row || row.count !== undefined) continue;
      if (progress && performance.now() - last > 80) {
        progress(map);
        last = performance.now();
      }
      const prev = counts[at];
      counts[at] = prev >= 0 ? -1 : guide.counts[at];
      const e = engine();
      const r = e.boundedSearch(cap, 0, pass ? Infinity : budget, e.root, near);
      counts[at] = prev;
      if (r) rows[at] = { count: r.count, capped: r.capped };
    }
  }
  return map;
}

// Each sampled answer is distinct under the selected identity. When the
// same digits can carry several shadings, one sample per grid only gives
// a lower bound, even if we've seen every digit grid.
function scoreSamples(
  f: Template, guide: CountGuide, n: number, height: number, offset: number,
  cap: number, rows: ClueImpact[], samples: number[][], complete: boolean,
) {
  for (const { tool, start, end } of countLayers(n, f.definition, height)) {
    for (let at = start; at < end; at++) {
      if (!rows[at] || f.counts[at] >= 0) continue;
      const cells = scopeAt(n, tool, at - start, height);
      let hits = 0;
      for (const s of samples) {
        if (tool.fixed && s[offset + at - start] !== tool.fixed) continue;
        let total = 0;
        for (const i of cells) if (s[offset + i] === tool.tone) total++;
        if (total === guide.counts[at] && ++hits > cap) break;
      }
      if (complete || hits > cap) rows[at] = { count: Math.min(cap, hits), capped: hits > cap };
    }
  }
}

export function rankCounts({ rows, baseline }: CountMap, counts: number[], start: number, end: number) {
  const rank: number[] = [];
  for (let i = start; i < end; i++) {
    const row = rows[i];
    if (counts[i] < 0 && row?.count && !row.capped && row.count !== baseline) rank.push(i);
  }
  return rank.sort((a, b) => rows[a]!.count! - rows[b]!.count!);
}
