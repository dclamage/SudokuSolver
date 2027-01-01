import { circleSets, countingGroups } from "./counting-circles.js";
import { bit, digit, low, size, type Rule } from "./rules.js";

// A ring with digit d must claim at least d + shift cells of its
// own region from this footprint, including the center. It may be
// a sight line, in which case ignoring the order gives a safe bound.
export interface Footprint {
  at: number;
  cells: number[];
  shift: number;
  enclosed: boolean;
}

function support(n: number, rings: Footprint[], houses: number[][]) {
  const length = rings.length;
  const peers = new Uint32Array(length);
  for (const house of houses) {
    let mask = 0;
    for (let i = 0; i < length; i++) if (house.includes(rings[i].at)) mask |= 1 << i;
    for (let m = mask; m; m &= m - 1) peers[digit(low(m)) - 1] |= mask;
  }
  const words = Math.ceil((n * n) / 16);
  const footprints = new Uint16Array(words * length);
  for (let i = 0; i < length; i++)
    for (const j of rings[i].cells) footprints[words * i + (j >> 4)] |= 1 << (j & 15);

  // Equal digits occupy different regions, so any subset of the
  // chosen rings must have room for all its claims without overlap.
  // Extend the subset table only at setup. Each level owns its half.
  const unions = new Uint16Array(words * (1 << n));
  const totals = new Uint16Array(1 << n);
  const places = new Uint32Array(n + 1),
    forced = places.slice();
  const pop = (m: number) => size[m & 65535] + size[m >>> 16];
  let available = 0;
  for (let d = 1; d <= n; d++) {
    let eligible = 0;
    for (let i = 0; i < length; i++) {
      const r = rings[i],
        needed = d + r.shift;
      if (needed >= (r.enclosed ? 2 : 1) && needed <= Math.min(n, r.cells.length)) eligible |= 1 << i;
    }
    if (pop(eligible) < d) continue;
    let budget = 30000;
    let some = 0,
      every = eligible;
    function collect(choices: number, chosen: number, depth: number): boolean {
      if (depth === d) {
        some |= chosen;
        every &= chosen;
        return some === eligible && !every;
      }
      const start = 1 << depth;
      next: while (pop(choices) >= d - depth) {
        const pos = low(choices),
          i = digit(pos) - 1;
        choices ^= pos;
        // On very broad clues fall back to the ordinary circle rules.
        // A partial enumeration cannot justify excluding any placement.
        if ((budget -= start) < 0) {
          some = eligible;
          every = 0;
          return true;
        }
        for (let k = 0; k < start; k++) {
          let room = 0;
          const demand = (totals[start + k] = totals[k] + d + rings[i].shift);
          for (let j = 0; j < words; j++) {
            const union = (unions[(start + k) * words + j] =
              unions[k * words + j] | footprints[i * words + j]);
            room += size[union];
          }
          if (room < demand) continue next;
        }
        if (collect(choices & ~peers[i], chosen | pos, depth + 1)) return true;
      }
      return false;
    }
    collect(eligible, 0, 0);
    if (!some) continue;
    available |= bit(d);
    places[d] = some;
    forced[d] = every;
  }
  let any = 0,
    common = available;
  for (const mask of circleSets(n, length)) {
    if (mask & ~available) continue;
    any |= mask;
    common &= mask;
  }
  const allowed = new Uint16Array(length);
  for (let i = 0; i < length; i++) {
    let required = 0;
    for (let ds = any; ds; ds &= ds - 1) {
      const value = low(ds),
        d = digit(value);
      if (places[d] & (1 << i)) allowed[i] |= value;
      if (common & value && forced[d] & (1 << i)) required |= value;
    }
    if (required) allowed[i] = size[required] === 1 ? required : 0;
  }
  return allowed;
}

export function regionCircleBounds(n: number, houses: number[][], rules: Rule[], areas: Footprint[]): Rule[] {
  if (n > 9 || !areas.length) return [];
  const out: Rule[] = [];
  for (const group of countingGroups(n, rules)) {
    const cells = group[0].cells;
    if (cells.length > 30) continue;
    const rings: Footprint[] = [];
    for (const i of cells) {
      const r = areas.find((a) => a.at === i);
      if (!r || r.cells.some((j) => j < 0 || j >= n * n)) break;
      rings.push(r);
    }
    if (rings.length !== cells.length) continue;
    const allowed = support(n, rings, houses);
    out.push({
      cells,
      decisionCells: [],
      filter(b) {
        for (let i = 0; i < cells.length; i++) if (!(b[cells[i]] &= allowed[i])) return false;
        return true;
      },
    });
  }
  return out;
}
