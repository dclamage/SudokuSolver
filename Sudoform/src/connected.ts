import type { Board, Rule } from "./rules.js";

// Geometry and solver order are independent. Each listed position is
// adjacent only to other members of the input, regardless of draw order.
export function rectangularNeighbors(width: number) {
  return (i: number) => {
    const adjacent = [i - width, i + width];
    if (i % width) adjacent.push(i - 1);
    if (i % width < width - 1) adjacent.push(i + 1);
    return adjacent;
  };
}

export function connectedValues(
  cells: number[],
  positions: number[],
  neighbors: (position: number) => number[],
  mask: number,
  target?: number,
): Rule {
  const n = cells.length;
  const index = new Map(positions.map((p, i) => [p, i]));
  if (!n || n > 65535 || n !== positions.length || index.size !== n || new Set(cells).size !== n)
    throw Error("Choose a nonempty area with each cell listed once.");
  if (!Number.isInteger(mask) || mask < 1 || mask > 65535) throw Error("Choose at least one value.");
  if (target !== undefined && (!Number.isInteger(target) || target < 1 || target > n))
    throw Error("Use a connected area size from 1 to " + n + ".");
  const links = positions.map((p) =>
    neighbors(p)
      .filter((i) => index.has(i))
      .map((i) => index.get(i)!),
  );
  const order = new Uint16Array(n),
    low = new Uint16Array(n);
  const members = new Uint16Array(n),
    required = new Uint8Array(n);
  let count = 0;
  // Root the traversal at a mandatory cell. A subtree with another
  // mandatory cell and no way around its parent forces that parent.
  function visit(i: number, parent: number) {
    members[count++] = i;
    order[i] = low[i] = count;
    let need = required[i];
    const edges = links[i];
    for (let k = 0; k < edges.length; k++) {
      const j = edges[k];
      if (j === parent) continue;
      if (order[j]) {
        if (order[j] < low[i]) low[i] = order[j];
      } else {
        const child = visit(j, i);
        if (child) {
          need = 1;
          if (low[j] >= order[i]) required[i] = 1;
        }
        if (low[j] < low[i]) low[i] = low[j];
      }
    }
    return need;
  }
  // With just one cell left it has to touch every required component.
  // Reuse the DFS buffers to visit each component and its frontier once.
  function touch(i: number, component: number) {
    order[i] = component;
    const edges = links[i];
    for (let k = 0; k < edges.length; k++) {
      const j = edges[k];
      if (required[j]) {
        if (!order[j]) touch(j, component);
      } else if (order[j] === component - 1) order[j] = component;
    }
  }
  function lastCell(b: Board) {
    order.fill(0);
    let parts = 0;
    for (let i = 0; i < n; i++) if (required[i] && !order[i]) touch(i, ++parts);
    let only = -1;
    for (let i = 0; i < n; i++) {
      if (required[i] || !(b[cells[i]] & mask)) continue;
      if (order[i] !== parts) b[cells[i]] &= ~mask;
      else only = only === -1 ? i : -2;
    }
    if (only >= 0) b[cells[only]] &= mask;
    return only !== -1;
  }
  return {
    cells,
    connection: { mask, target },
    filter(b: Board) {
      let first = -1,
        fixed = 0,
        possible = 0;
      for (let i = 0; i < n; i++) {
        const d = b[cells[i]];
        if (!d) return false;
        const can = d & mask;
        order[i] = can ? 0 : 65535;
        required[i] = +(can === d);
        if (can) possible++;
        if (required[i]) {
          first = i;
          fixed++;
        }
      }
      if (!possible || (target !== undefined && (fixed > target || possible < target))) return false;
      if (first < 0 && (!target || target === 1)) {
        if (possible === 1) for (let i = 0; i < n; i++) if (!order[i]) b[cells[i]] &= mask;
        return true;
      }
      count = 0;
      if (first >= 0) {
        visit(first, -1);
        if (target && count < target) return false;
        fixed = 0;
        for (let i = 0; i < n; i++) {
          if (!order[i]) {
            if (!(b[cells[i]] &= ~mask)) return false;
          } else if (required[i]) {
            b[cells[i]] &= mask;
            fixed++;
          }
        }
        if (!target) return true;
        if (fixed > target) return false;
        possible = count;
        if (fixed + 1 === target && possible > target) return lastCell(b);
      } else {
        // With no anchor yet, discard islands too small for the quota.
        for (let i = 0; i < n; i++)
          if (!order[i]) {
            const start = count;
            visit(i, -1);
            if (count - start < target!) {
              possible -= count - start;
              for (let k = start; k < count; k++) b[cells[members[k]]] &= ~mask;
            }
          }
        if (possible < target!) return false;
      }
      if (possible === target || fixed === target) {
        for (let i = 0; i < count; i++) {
          const j = members[i];
          if (!required[j] && b[cells[j]] & mask) b[cells[j]] &= possible === target ? mask : ~mask;
        }
      }
      return true;
    },
  };
}
