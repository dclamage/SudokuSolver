import { size, type Board, type Rule } from "./rules.js";
import type { Field } from "./fields.js";
import { placements, pieceSize, type Placement } from "./pieces.js";
import { quota } from "./field-rules.js";
import { range } from "./model.js";

// A placed piece includes its empty perimeter. On the answer board,
// every orthogonally connected occupied component is one whole piece.
// Repeated pieces have a multiplicity, never individual identities.
export function place(b: Board, p: Placement) {
  for (let j = 0; j < p.body.length; j++) if (!(b[p.body[j]] &= 1)) return false;
  for (let j = 0; j < p.border.length; j++) if (!(b[p.border[j]] &= 2)) return false;
  return true;
}

type Inventory = Field & { kind: "ships" | "park" };
export function inventoryRule(n: number, f: Inventory, offset: number): Rule {
  const sea = f.kind === "ships",
    area = f.pieces.reduce((a, x) => a + pieceSize(x), 0);
  const cells = range(n * n).map((i) => offset + i),
    length = offset + cells.length;
  const types = [...new Set(f.pieces)].sort((a, b) => pieceSize(b) - pieceSize(a));
  const all: Placement[] = [];
  const buckets = types.map((name) => {
    const first = all.length;
    const options = placements(n, name, sea, f.clues, offset);
    all.push(...options);
    return { first, last: all.length, need: f.pieces.filter((k) => k === name).length };
  });
  const index = Array.from({ length }, () => [] as number[]);
  all.forEach(({ body }, k) => {
    for (const i of body) index[i].push(k);
  });
  const status = new Uint8Array(all.length),
    support = new Uint32Array(length);
  const last = new Uint16Array(length);
  const levels: Placement[][] = [];
  const rows = range(2 * n).map((j) => range(n).map((t) => offset + (j < n ? j * n + t : t * n + j - n)));
  const limits = Int16Array.from(sea ? f.totals : []);
  // Missing totals on the same side share the remaining fleet area.
  // A partial puzzle can exhaust that allowance before any specific
  // row total is known, even if no complete answer has been found.
  const pools: { cells: number[]; target: number; axis: number }[] = [];
  const pooled = new Uint8Array(2 * n);
  const space = new Int16Array(2),
    water = new Int16Array(2);
  let impossible = false;
  if (sea)
    for (const start of [0, n]) {
      let free = 0,
        left = area,
        slot = 0;
      for (let j = start; j < start + n; j++)
        if (limits[j] < 0) {
          free++;
          slot = j;
        } else left -= limits[j];
      if (left < 0 || left > free * n) impossible = true;
      if (free === 1) limits[slot] = left;
      else if (free > 1 && free < n) {
        const missing: number[] = [];
        for (let j = start; j < start + n; j++)
          if (limits[j] < 0) {
            if (!left || left === free * n) limits[j] = left ? n : 0;
            else {
              pooled[j] = 1;
              missing.push(...rows[j]);
            }
          }
        if (missing.length) pools.push({ cells: missing, target: left, axis: start / n });
      }
    }
  // A ship spends both occupied places and water places. Compile the
  // affected parts of each strip once, including both ends of its moat.
  const strips = sea
    ? all.map(({ body, border }) => {
        const masks = new Uint16Array(4 * n);
        function add(i: number, start: number) {
          const x = (i - offset) % n,
            y = Math.floor((i - offset) / n);
          masks[start + y] |= 1 << x;
          masks[start + n + x] |= 1 << y;
        }
        for (const i of body) add(i, 0);
        for (const i of border) add(i, 2 * n);
        const triples: number[] = [];
        for (let j = 0; j < 2 * n; j++)
          if ((limits[j] >= 0 || pooled[j]) && (masks[j] || masks[2 * n + j]))
            triples.push(j, masks[j], masks[2 * n + j]);
        return triples;
      })
    : [];
  const occupied = new Uint16Array(2 * n),
    possible = new Uint16Array(2 * n);
  const hits = new Int32Array(length);
  // Every occupied cell belongs to a single placement. Shared body or
  // perimeter cells of its alternatives can be committed immediately.
  function common(b: Board, i: number) {
    const options = index[i];
    let initial = -1;
    if (support[i] > 1) hits.fill(0);
    for (let j = 0; j < options.length; j++) {
      const k = options[j];
      if (!status[k]) continue;
      if (initial < 0) initial = k;
      if (support[i] === 1) return place(b, all[k]);
      const { body, border } = all[k];
      for (let t = 0; t < body.length; t++) hits[body[t]]++;
      for (let t = 0; t < border.length; t++) hits[border[t]]--;
    }
    if (initial < 0) return false;
    const { body, border } = all[initial];
    for (let t = 0; t < body.length; t++)
      if (hits[body[t]] === support[i] && !(b[body[t]] &= 1)) return false;
    for (let t = 0; t < border.length; t++)
      if (hits[border[t]] === -support[i] && !(b[border[t]] &= 2)) return false;
    return true;
  }
  let first = 0,
    end = 0,
    anchor = -1;
  function filter(b: Board) {
    last.fill(0);
    if (impossible || !quota(b, cells, area)) return false;
    for (let j = 0; j < limits.length; j++) if (limits[j] >= 0 && !quota(b, rows[j], limits[j])) return false;
    for (let t = 0; t < pools.length; t++) if (!quota(b, pools[t].cells, pools[t].target)) return false;
    space[0] = space[1] = water[0] = water[1] = 0;
    for (let j = 0; j < limits.length; j++)
      if (limits[j] >= 0 || pooled[j]) {
        const row = rows[j];
        let one = 0,
          maybe = 0;
        for (let d = 0; d < n; d++) {
          const v = b[row[d]];
          if (v === 1) one |= 1 << d;
          if (v & 1) maybe |= 1 << d;
        }
        occupied[j] = one;
        possible[j] = maybe;
        if (pooled[j]) {
          const side = j < n ? 0 : 1;
          space[side] -= size[one];
          water[side] += size[maybe];
        }
      }
    for (let t = 0; t < pools.length; t++) {
      const axis = pools[t].axis;
      space[axis] += pools[t].target;
      water[axis] -= pools[t].target;
    }
    support.fill(0);
    status.fill(0);
    let best = Infinity;
    anchor = -1;
    first = end = 0;
    for (let t = 0; t < buckets.length; t++) {
      const group = buckets[t];
      let count = 0,
        fixed = 0;
      next: for (let k = group.first; k < group.last; k++) {
        const { body, border } = all[k];
        let undecided = 0;
        for (let j = 0; j < body.length; j++) {
          const m = b[body[j]];
          if (!(m & 1)) continue next;
          undecided |= m ^ 1;
        }
        for (let j = 0; j < border.length; j++) {
          const m = b[border[j]];
          if (!(m & 2)) continue next;
          undecided |= m ^ 2;
        }
        if (sea && undecided) {
          const line = strips[k];
          let rowSpace = space[0],
            colSpace = space[1],
            rowWater = water[0],
            colWater = water[1];
          for (let d = 0; d < line.length; d += 3) {
            const j = line[d];
            if (pooled[j]) {
              const add = size[line[d + 1] & ~occupied[j]],
                remove = size[line[d + 2] & possible[j]];
              if (j < n) {
                if ((rowSpace -= add) < 0 || (rowWater -= remove) < 0) continue next;
              } else if ((colSpace -= add) < 0 || (colWater -= remove) < 0) continue next;
              continue;
            }
            if (size[occupied[j] | line[d + 1]] > limits[j] || size[possible[j] & ~line[d + 2]] < limits[j])
              continue next;
          }
        }
        if (!undecided) fixed++;
        count++;
        status[k] = undecided ? 1 : 2;
      }
      if (count < group.need || fixed > group.need) return false;
      for (let k = group.first; k < group.last; k++) {
        if (!status[k]) continue;
        if (status[k] === 1 && fixed === group.need) {
          status[k] = 0;
          continue;
        }
        const p = all[k];
        if (count === group.need && !place(b, p)) return false;
        for (let j = 0; j < p.body.length; j++) support[p.body[j]]++;
      }
      // Only the last copy has a unique location to branch over.
      if (group.need - fixed === 1 && count - fixed < best) {
        best = count - fixed;
        first = group.first;
        end = group.last;
      }
    }
    for (let i = offset; i < length; i++) {
      if (!support[i]) {
        if (!(b[i] &= 2)) return false;
      } else if (b[i] === 1) {
        if (support[i] <= 24 && !common(b, i)) return false;
        if (support[i] > 1 && support[i] <= best) {
          best = support[i];
          anchor = i;
        }
      }
    }
    for (let i = offset; i < length; i++) last[i] = b[i];
    return true;
  }
  return {
    cells,
    filter,
    pieces(b, depth) {
      // Propagation can be called on unrelated probes between decisions.
      // Fall back to ordinary cell search if these supports are stale.
      for (let i = offset; i < length; i++) if (b[i] !== last[i]) return;
      const options = (levels[depth] ??= []);
      options.length = 0;
      if (anchor >= 0) {
        const list = index[anchor];
        for (let j = 0; j < list.length; j++) if (status[list[j]] === 1) options.push(all[list[j]]);
      } else for (let k = first; k < end; k++) if (status[k] === 1) options.push(all[k]);
      return options.length > 1 ? options : undefined;
    },
  };
}
