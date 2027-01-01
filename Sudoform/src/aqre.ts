import { quota } from "./field-rules.js";
import { rooms } from "./lits.js";
import { range } from "./model.js";
import type { Field } from "./fields.js";
import type { Rule } from "./rules.js";

export type Aqre = Extract<Field, { kind: "aqre" }>;

// Support all legal colorings of a four-cell window. Each domain uses
// two bits. A straight strip shares this lookup across all its windows.
const support = new Uint8Array(256);
for (let word = 1; word < 15; word++) {
  let choice = 0;
  for (let k = 0; k < 4; k++) choice |= 1 << (2 * k + ((word >> k) & 1));
  for (let mask = 0; mask < 256; mask++) if ((mask & choice) === choice) support[mask] |= choice;
}

function strip(cells: number[]): Rule {
  return {
    cells,
    filter(b) {
      for (let i = 3; i < cells.length; i++) {
        const a = cells[i - 3],
          c = cells[i - 2],
          d = cells[i - 1],
          e = cells[i];
        const word = support[b[a] | (b[c] << 2) | (b[d] << 4) | (b[e] << 6)];
        if (!word) return false;
        b[a] = word & 3;
        b[c] = (word >> 2) & 3;
        b[d] = (word >> 4) & 3;
        b[e] = word >> 6;
      }
      return true;
    },
  };
}

export function aqreRules(n: number, f: Aqre, offset: number) {
  const rules = range(2 * n).map((k) =>
    strip(range(n).map((t) => offset + (k < n ? k * n + t : t * n + k - n))),
  );
  const numbered: { area: number[]; count: number }[] = [];
  for (const area of rooms(n, f.areas)) {
    const at = area.find((i) => f.counts[i] >= 0);
    if (at === undefined) continue;
    const count = f.counts[at],
      cells = area.map((i) => i + offset);
    numbered.push({ area, count });
    rules.push({ cells, filter: (b) => quota(b, cells, count) });
  }
  if (!offset && numbered.length) rules[0].rankShading = aqrePriority(n, numbered, rules);
  return rules;
}

export function replaceCount(counts: number[], area: number[], at: number, value: number) {
  const next = counts.slice();
  for (const i of area) next[i] = -1;
  next[at] = value;
  return next;
}

export function missingCounts(n: number, f: Aqre, sample: ArrayLike<number>) {
  const next = f.counts.slice();
  const offset = f.digits ? n * n : 0;
  for (const area of rooms(n, f.areas)) {
    if (area.some((i) => next[i] >= 0)) continue;
    next[area[0]] = area.reduce((sum, i) => sum + Number(sample[offset + i] === 1), 0);
  }
  return next;
}

// Rank cells that occur in nearly complete four-cell windows and tight
// room counts. Reuse the strip and quota data compiled for propagation.
function aqrePriority(n: number, groups: { area: number[]; count: number }[], rules: Rule[]) {
  const weights = new Float64Array(n * n);

  return (b: Uint16Array, priority: Uint32Array) => {
    weights.fill(0);
    for (let g = 0; g < groups.length; g++) {
      const { area, count } = groups[g];
      let free = 0,
        left = count;
      for (let j = 0; j < area.length; j++)
        if (b[area[j]] === 1) left--;
        else if (b[area[j]] === 3) free++;
      if (!free) continue;
      const value = 16 / Math.max(1, Math.min(left, free - left)) + 8 / free;
      for (let j = 0; j < area.length; j++) weights[area[j]] += value;
    }
    for (let k = 0; k < 2 * n; k++) {
      const { cells } = rules[k];
      for (let t = 3; t < n; t++) {
        let used = 0,
          free = 0;
        for (let j = t - 3; j <= t; j++) {
          const m = b[cells[j]];
          if (m === 3) free++;
          else used |= m;
        }
        if (used === 3) continue;
        const value = free === 2 ? 8 : free === 3 ? 2 : 0.2;
        for (let j = t - 3; j <= t; j++) weights[cells[j]] += value;
      }
    }
    let best = -1,
      index = -1;
    for (let i = 0; i < b.length; i++)
      if (b[i] === 3) {
        const score = weights[i] + Math.sqrt(priority[i]);
        if (score > best) {
          best = score;
          index = i;
        }
      }
    return index;
  };
}
