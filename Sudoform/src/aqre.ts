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
  for (const area of rooms(n, f.areas)) {
    const at = area.find((i) => f.counts[i] >= 0);
    if (at === undefined) continue;
    const count = f.counts[at],
      cells = area.map((i) => i + offset);
    rules.push({ cells, filter: (b) => quota(b, cells, count) });
  }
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
