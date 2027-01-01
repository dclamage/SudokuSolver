import { orthogonal, type Boundaries } from "./chaos.js";
import { blank, type Puzzle } from "./model.js";
import { type Board, type Rule, bit, digit, size } from "./rules.js";

export function newFill(n: number, max = n * n) {
  const p = blank(n);
  p.houses = { rows: false, columns: false, regions: false };
  p.regions.fill(0);
  p.title = "Fillomino";
  p.fill = { max, joins: [], borders: [] };
  return p;
}

export interface Fillomino extends Boundaries {
  max: number;
}
export function fillDescription(f: Fillomino) {
  return (
    `Fill each cell with a number from 1 to ${f.max}. Orthogonally connected equal numbers form a region of that size. Different regions of equal size cannot share an edge. A region can have any number of given clues, including none.` +
    (f.joins.length ? " Teal bars join cells." : "") +
    (f.borders.length ? " Heavy borders separate regions." : "")
  );
}

export function fillRelation(a: number, b: number, same: boolean): Rule {
  return {
    cells: [a, b],
    filter(board) {
      if (same) return !!(board[a] = board[b] &= board[a]);
      if (size[board[a]] === 1) board[b] &= ~board[a];
      if (size[board[b]] === 1) board[a] &= ~board[b];
      return !!(board[a] && board[b]);
    },
  };
}

export function fillRule(n: number, max: number): Rule {
  const total = n * n,
    cells = Array.from({ length: total }, (_, i) => i),
    neighbors = cells.map((i) => orthogonal(n, i));
  const visited = new Uint16Array(total),
    queue = new Uint16Array(total);
  const component = new Int16Array(total),
    length = new Uint16Array(total);
  const added = new Uint16Array(total),
    last = new Int16Array(total),
    seen = new Uint16Array(total);
  let stamp = 0;
  function canGrow(b: Board) {
    // Before searching individual regions, remove numbers too large for
    // their entire connected set of available cells.
    for (let d = 2; d <= max; d++) {
      const m = bit(d);
      if (++stamp === 65535) {
        visited.fill(0);
        stamp = 1;
      }
      for (let i = 0; i < total; i++) {
        if (visited[i] === stamp || !(b[i] & m)) continue;
        let end = 1,
          fixed = false;
        queue[0] = i;
        visited[i] = stamp;
        for (let k = 0; k < end; k++) {
          const j = queue[k];
          if (b[j] === m) fixed = true;
          for (const t of neighbors[j])
            if (visited[t] !== stamp && b[t] & m) {
              queue[end++] = t;
              visited[t] = stamp;
            }
        }
        if (end < d) {
          if (fixed) return false;
          for (let j = 0; j < end; j++) if (!(b[queue[j]] &= ~m)) return false;
        } else if (fixed && end === d) {
          for (let j = 0; j < end; j++) b[queue[j]] = m;
        }
      }
    }
    return true;
  }

  function filter(b: Board) {
    component.fill(-1);
    for (const seed of cells) {
      const m = b[seed];
      if (!m) return false;
      if (component[seed] >= 0 || size[m] !== 1) continue;
      const target = digit(m);
      let end = 1;
      component[seed] = seed;
      queue[0] = seed;
      for (let k = 0; k < end; k++)
        for (const j of neighbors[queue[k]])
          if (b[j] === m && component[j] < 0) {
            if (end === target) return false;
            queue[end++] = j;
            component[j] = seed;
          }
      length[seed] = end;
    }
    // Finish labeling before pruning. Removing a value can create a new
    // singleton that joins a component already traversed in this pass.
    for (const i of cells) {
      const id = component[i];
      if (id >= 0 && length[id] === digit(b[i]))
        for (const j of neighbors[i]) if (component[j] !== id && !(b[j] &= ~b[i])) return false;
    }
    // A new cell merges all neighboring components of the same number.
    // Count each component once even if it touches the cell on two sides.
    for (const i of cells)
      if (size[b[i]] > 1) {
        const near = neighbors[i];
        for (let k = 0; k < near.length; k++) {
          const id = component[near[k]];
          if (id < 0 || length[id] === digit(b[id])) continue;
          const m = b[id];
          if (!(m & b[i])) continue;
          let sum = 1;
          for (let h = 0; h < near.length; h++) {
            const other = component[near[h]];
            if (other < 0 || b[other] !== m) continue;
            let repeat = false;
            for (let j = 0; j < h; j++) if (component[near[j]] === other) repeat = true;
            if (!repeat) sum += length[other];
          }
          if (sum > digit(m)) {
            if (!(b[i] &= ~m)) return false;
            continue;
          }
        }
      }
    // Component labels reflect the start of this pass. A newly fixed cell
    // can also be an exit. Recollect exits before committing a forced one.
    added.fill(0);
    seen.fill(0);
    for (const i of cells)
      if (component[i] < 0)
        for (const j of neighbors[i]) {
          const id = component[j];
          if (id < 0 || seen[id] === i + 1 || !(b[i] & b[id])) continue;
          seen[id] = i + 1;
          last[id] = i;
          added[id]++;
        }
    for (const i of cells)
      if (component[i] === i && length[i] < digit(b[i])) {
        if (!added[i]) return false;
        if (added[i] === 1 && !(b[last[i]] &= b[i])) return false;
      }
    return canGrow(b);
  }
  return { cells, filter };
}

export function fillRules(p: Puzzle) {
  const f = p.fill!;
  return [
    fillRule(p.n, f.max),
    ...f.joins.map(([a, b]) => fillRelation(a, b, true)),
    ...f.borders.map(([a, b]) => fillRelation(a, b, false)),
  ];
}

export function fillLabels(n: number, values: number[]) {
  const labels = Array(n * n).fill(-1);
  let id = 0;
  for (let i = 0; i < n * n; i++)
    if (labels[i] < 0) {
      const queue = [i];
      labels[i] = id;
      for (const j of queue)
        for (const k of orthogonal(n, j))
          if (labels[k] < 0 && values[j] === values[k]) {
            labels[k] = id;
            queue.push(k);
          }
      id++;
    }
  return labels;
}

// Equal numbers can occur in separate components. A same-region goal
// therefore needs a path of equal values, not just equality of the ends.
export function fillQuantity(
  n: number,
  anchor: number,
  cells: number[],
  same: boolean,
  lo: number,
  hi: number,
  negate: boolean,
): Rule {
  const all = Array.from({ length: n * n }, (_, i) => i);
  const friends = all.map((i) => orthogonal(n, i));
  const dist = new Uint16Array(n * n);
  const queue = new Uint16Array(n * n),
    support = new Uint16Array(n * n),
    fixed = new Uint8Array(n * n);
  if (!same) [lo, hi] = [cells.length - hi, cells.length - lo];
  if (negate && lo === cells.length) {
    negate = false;
    lo = 0;
    hi = cells.length - 1;
  } else if (negate && hi === 0) {
    negate = false;
    lo = 1;
    hi = cells.length;
  }
  if (cells.length === 1 && friends[anchor].includes(cells[0]) && !negate && lo === hi)
    return fillRelation(anchor, cells[0], !!lo);
  // Try a shortest connecting route before branching in unrelated areas.
  // A failed preference never excludes a longer route from the search.
  const parent = new Int16Array(n * n);
  function prefer(b: Board): [number, number] | undefined {
    const m = b[anchor];
    if (size[m] > 1) return [anchor, m & -m];
    parent.fill(-1);
    parent[anchor] = anchor;
    queue[0] = anchor;
    let end = 1;
    for (let k = 0; k < end; k++)
      for (const j of friends[queue[k]])
        if (parent[j] < 0 && b[j] & m) {
          parent[j] = queue[k];
          queue[end++] = j;
        }
    for (const target of cells)
      if (parent[target] >= 0) {
        for (let j = target; j !== anchor; j = parent[j]) if (b[j] !== m) return [j, m];
      }
  }
  return {
    cells: all,
    prefer: !negate && lo === cells.length ? prefer : undefined,
    filter(b) {
      if (!negate && lo === cells.length) {
        for (const i of cells) if (!(b[anchor] &= b[i])) return false;
      }
      support.fill(0);
      fixed.fill(0);
      for (let bits = b[anchor]; bits; bits &= bits - 1) {
        const m = bits & -bits,
          target = digit(m);
        let end = 1;
        queue[0] = anchor;
        dist[anchor] = 0;
        support[anchor] |= m;
        for (let k = 0; k < end; k++)
          for (const j of friends[queue[k]])
            if (!(support[j] & m) && dist[queue[k]] + 1 < target && b[j] & m) {
              dist[j] = dist[queue[k]] + 1;
              support[j] |= m;
              queue[end++] = j;
            }
      }
      fixed[anchor] = 1;
      if (size[b[anchor]] === 1) {
        let end = 1;
        queue[0] = anchor;
        for (let k = 0; k < end; k++)
          for (const j of friends[queue[k]])
            if (!fixed[j] && b[j] === b[anchor]) {
              fixed[j] = 1;
              queue[end++] = j;
            }
      }
      let min = 0,
        max = 0;
      for (const i of cells) {
        if (fixed[i]) min++;
        if (support[i]) max++;
        if (!negate && lo === cells.length && (!(b[anchor] &= support[i]) || !(b[i] &= b[anchor])))
          return false;
      }
      max = Math.min(max, digit(b[anchor]) - (cells.includes(anchor) ? 0 : 1));
      return negate ? min < lo || max > hi : max >= lo && min <= hi;
    },
  };
}
