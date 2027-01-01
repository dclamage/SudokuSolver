import { subsetSums } from "./rellik.js";
import type { CustomGrid, GridClue, GridGeometry } from "./custom-grid.js";
import { blank, range } from "./model.js";
import { type Board, type Rule, bit, digit, low, size, distinct, compileElement } from "./rules.js";

export interface Deconstruction {
  extra: number;
  fixed: number[];
  excluded: number[];
  goals: number[];
}
export interface Position {
  start: number;
  cells: number[];
  index: number;
  mask: number;
}
export interface Packing {
  height: number;
  width: number;
  slots: Position[][];
  byStart: Map<number, Position>;
}

// On n + extra rows with extra < box height, every rectangle covers
// exactly one of the lattice points just before a multiple of h and w.
// There are n such points and n boxes. In each band, k earlier boxes
// leave a minimum offset of k * size and at most 'extra' cells of slack.
// One domain per lattice point removes all box-label permutations.
export function packing(n: number, h: number, w: number, extra: number): Packing {
  const side = n + extra,
    slots: Position[][] = [],
    byStart = new Map<number, Position>();
  for (let r = 0; r < n; r += h)
    for (let c = 0; c < n; c += w) {
      const slot: Position[] = [],
        index = side * side + slots.length;
      for (let y = r; y <= r + extra; y++)
        for (let x = c; x <= c + extra; x++) {
          const start = y * 64 + x,
            cells = range(n).map((i) => (y + Math.floor(i / w)) * side + x + (i % w));
          const pos = { start, cells, index, mask: bit(slot.length + 1) };
          slot.push(pos);
          byStart.set(start, pos);
        }
      slots.push(slot);
    }
  return { height: h, width: w, slots, byStart };
}
export function optionalHouse(cells: number[], empty: number): Rule {
  return {
    cells,
    filter(b) {
      let used = 0;
      for (const i of cells) {
        const m = b[i];
        if (m !== empty && !(m & (m - 1))) {
          if (!m || m & used) return false;
          used |= m;
        }
      }
      for (const i of cells) if (b[i] & (b[i] - 1) && !(b[i] &= ~used)) return false;
      return true;
    },
  };
}
function separate(a: Position[], z: Position[]): Rule | undefined {
  const i = a[0].index,
    j = z[0].index;
  const allow = new Uint16Array(1 << a.length);
  const all = (1 << z.length) - 1;
  for (const x of a)
    for (const y of z) {
      if (!x.cells.some((k) => y.cells.includes(k))) allow[x.mask] |= y.mask;
    }
  if (a.every((x) => allow[x.mask] === all)) return;
  for (let m = 1; m < allow.length; m++) allow[m] = allow[low(m)] | allow[m ^ low(m)];
  return {
    cells: [i, j],
    filter(b) {
      if (!(b[j] &= allow[b[i]])) return false;
      let possible = 0;
      for (let m = b[i]; m; m &= m - 1) if (allow[low(m)] & b[j]) possible |= low(m);
      return !!(b[i] = possible);
    },
  };
}
function boxRule(pos: Position, n: number): Rule {
  const { index, mask, cells } = pos,
    all = (1 << n) - 1;
  const house = distinct(cells, n);
  return {
    cells: [index, ...cells],
    filter(b) {
      if (!(b[index] & mask)) return true;
      if (b[index] === mask) {
        for (const i of cells) if (!(b[i] &= all)) return false;
        return house.filter(b);
      }
      let fixed = 0,
        union = 0;
      for (const i of cells) {
        const m = b[i] & all;
        if (!m) return !!(b[index] &= ~mask);
        union |= m;
        if (!(m & (m - 1))) {
          if (fixed & m) return !!(b[index] &= ~mask);
          fixed |= m;
        }
      }
      return union === all || !!(b[index] &= ~mask);
    },
  };
}
function coverage(i: number, options: Map<number, number>, empty: number): Rule {
  const links = [...options];
  return {
    cells: [i, ...options.keys()],
    filter(b) {
      if (b[i] === empty) {
        for (const [slot, mask] of links) if (!(b[slot] &= ~mask)) return false;
        return true;
      }
      let only = -1,
        uses = 0;
      for (const [slot, mask] of links) {
        if (!(b[slot] & mask)) continue;
        if (!(b[slot] & ~mask)) return !!(b[i] &= empty - 1);
        only = only === -1 ? slot : -2;
        uses = mask;
      }
      if (only === -1) return !!(b[i] &= empty);
      if (only >= 0 && !(b[i] & empty)) return !!(b[only] &= uses);
      return true;
    },
  };
}
export function boxProblem(p: CustomGrid, g: GridGeometry, honor: boolean) {
  const pack = g.packing!,
    config = p.deconstruction!,
    empty = bit(p.n + 1),
    full = empty - 1;
  const domains = new Uint16Array(g.active.length + pack.slots.length);
  const options = g.active.map(() => new Map<number, number>());
  const filters: Rule[] = g.houses.map((line) =>
    optionalHouse(
      line.map((i) => g.index.get(i)!),
      empty,
    ),
  );
  g.active.forEach((id, i) => {
    const d = p.givens[id];
    domains[i] =
      (d === p.n + 2 ? full : d ? bit(d) : full | empty) & (honor ? (p.intentions[id] ?? 65535) : 65535);
  });
  pack.slots.forEach((slot, k) => {
    const index = slot[0].index;
    domains[index] = (1 << slot.length) - 1;
    for (let j = 0; j < k; j++) {
      const pair = separate(slot, pack.slots[j]);
      if (pair) filters.push(pair);
    }
    for (const pos of slot) {
      const { mask, start } = pos;
      if (config.fixed.includes(start) || (honor && config.goals.includes(start))) domains[index] &= mask;
      if (config.excluded.includes(start)) domains[index] &= ~mask;
      filters.push(boxRule(pos, p.n));
      for (const i of pos.cells) options[i].set(index, (options[i].get(index) ?? 0) | mask);
    }
  });
  options.forEach((links, i) => filters.push(coverage(i, links, empty)));
  return { domains, filters, prefer: boxOrder(pack, g.active.length, p.n + config.extra) };
}

// Dynamic programming over the actual occupied digits. The empty
// symbol leaves the previous state unchanged, including inside a line.
function skipping(
  cells: number[],
  n: number,
  states: number,
  step: (state: number, d: number) => number,
  accept: (state: number, b: Board) => boolean,
  head?: number,
): Rule {
  const empty = bit(n + 1);
  const rows = range(cells.length + 1).map(() => new Uint8Array(states));
  rows[0][0] = 1;
  return {
    cells: head === undefined ? cells : [head, ...cells],
    filter(b) {
      for (let k = 0; k < cells.length; k++) {
        const src = rows[k],
          out = rows[k + 1],
          mask = b[cells[k]];
        out.fill(0);
        let any = false;
        for (let s = 0; s < states; s++)
          if (src[s]) {
            if (mask & empty) {
              out[s] = 1;
              any = true;
            }
            for (let m = mask & (empty - 1); m; m &= m - 1) {
              const next = step(s, digit(low(m)));
              if (next >= 0 && next < states) {
                any = true;
                out[next] = 1;
              }
            }
          }
        if (!any) return false;
      }
      let possible = 0;
      const last = rows[cells.length];
      for (let s = 0; s < states; s++)
        if (last[s]) {
          if (!accept(s, b)) last[s] = 0;
          else if (head !== undefined) possible |= s ? bit(s) : empty;
        }
      if (head !== undefined && !(b[head] &= possible)) return false;
      for (let k = cells.length - 1; k >= 0; k--) {
        const src = rows[k],
          out = rows[k + 1],
          mask = b[cells[k]];
        let keep = 0;
        for (let s = 0; s < states; s++)
          if (src[s]) {
            let ok = out[s] && mask & empty;
            for (let m = mask & (empty - 1); m; m &= m - 1) {
              const next = step(s, digit(low(m)));
              if (next >= 0 && next < states && out[next]) ok |= low(m);
            }
            if (k) src[s] = +!!ok;
            keep |= ok;
          }
        if (!(b[cells[k]] = keep)) return false;
      }
      return true;
    },
  };
}
export function optionalClue(e: GridClue, cells: number[], n: number): Rule[] {
  const empty = bit(n + 1),
    full = empty - 1,
    k = e.kind;
  switch (k) {
    case "lunchbox":
    case "connected":
    case "quota":
    case "variety":
    case "room":
      throw Error("Choose a group with mandatory digits.");
    case "unique":
      return [optionalHouse(cells, empty)];
    case "sum":
      return [
        skipping(
          cells,
          n,
          e.value! + 1,
          (s, d) => s + d,
          (s) => s === e.value,
        ),
      ];
    case "arrow":
      return [
        skipping(
          cells.slice(1),
          n,
          n + 1,
          (s, d) => s + d,
          (s, b) => !!(b[cells[0]] & (s ? bit(s) : empty)),
          cells[0],
        ),
      ];
    case "rellik":
    case "killer":
    case "renban": {
      const valid = new Uint8Array(1 << n);
      const table = k === "rellik" && subsetSums(n);
      for (let s = 0; s <= full; s++) {
        if (table) valid[s] = +!table.has(s, e.value!);
        else if (k === "renban") {
          const shifted = s ? s / low(s) : 0;
          valid[s] = +!(shifted & (shifted + 1));
        } else {
          let sum = 0;
          for (let m = s; m; m &= m - 1) sum += digit(low(m));
          valid[s] = +(sum === e.value);
        }
      }
      return [
        skipping(
          cells,
          n,
          1 << n,
          (s, d) => (s & bit(d) ? -1 : s | bit(d)),
          (s) => !!valid[s],
        ),
      ];
    }
    case "thermo":
    case "whispers":
      return [
        skipping(
          cells,
          n,
          n + 1,
          (s, d) => (!s || (k === "thermo" ? d > s : Math.abs(s - d) >= e.value!) ? d : -1),
          () => true,
        ),
      ];
    case "lockout":
    case "dot":
    case "ratio": {
      // An empty interior slot sits above all digits in the mask, so
      // the outside-range filter passes it through. Both diamonds need digits.
      const ends = k === "lockout" ? [cells[0], cells.at(-1)!] : cells;
      return [
        {
          cells: ends,
          filter(b) {
            for (const i of ends) if (!(b[i] &= full)) return false;
            return true;
          },
        },
        ...compileElement(blank(n), k === "lockout" ? { kind: k, value: e.value, cells } :
          { kind: "dot", value: k === "dot" ? 1 : 2, cells }),
      ];
    }
    case "palindrome":
      return [
        {
          cells,
          filter(b) {
            if (cells.some((i) => b[i] !== empty && b[i] & empty)) return true;
            const path = cells.filter((i) => b[i] !== empty);
            for (let i = 0; i < path.length / 2; i++) {
              const a = path[i],
                z = path[path.length - i - 1];
              if (!(b[a] = b[z] = b[a] & b[z])) return false;
            }
            return true;
          },
        },
      ];
  }
}

// In any packing, two boxes meeting one row have different column
// anchors, and conversely for columns. Within a box, the residues of
// (row, column) modulo its dimensions give every pair exactly once.
// Shifting each residue by the opposite anchor gives a Latin filling.
// Try that witness with a compatible digit permutation first. A failed
// preference never removes an alternative or changes a count.
function boxOrder(pack: Packing, count: number, side: number): Rule["prefer"] {
  const { height: h, width: w, slots } = pack;
  const base = slots.map((slot, k) =>
    slot.map((pos) =>
      pos.cells.map((i) => {
        const a = (Math.floor(i / side) + (k % h)) % h,
          b = ((i % side) + Math.floor(k / h)) % w;
        return a * w + b;
      }),
    ),
  );
  const labels = new Uint16Array(h * w);
  return (b) => {
    let best = -1,
      fewest = 17;
    for (let i = count; i < b.length; i++) {
      const n = size[b[i]];
      if (n > 1 && n < fewest) {
        best = i;
        fewest = n;
      }
    }
    if (best >= 0) return [best, low(b[best])];
    labels.fill(0);
    let taken = 0,
      target = 0;
    for (let k = 0; k < slots.length; k++) {
      const index = digit(b[count + k]) - 1;
      const cells = slots[k][index].cells,
        pattern = base[k][index];
      for (let j = 0; j < cells.length; j++) {
        const i = cells[j],
          m = b[i],
          n = size[m];
        if (n === 1) {
          if (!labels[pattern[j]] && !(m & taken)) {
            labels[pattern[j]] = m;
            taken |= m;
          }
        } else if (n > 1 && n < fewest) {
          best = i;
          target = pattern[j];
          fewest = n;
        }
      }
    }
    if (best >= 0) {
      const m = b[best];
      return [best, labels[target] & m || low(m & ~taken) || low(m)];
    }
  };
}
