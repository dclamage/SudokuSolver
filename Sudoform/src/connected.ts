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

// Record geometry only when every actual edge matches row-major
// rectangular adjacency. Variable group length alone cannot prove it.
function gridWidth(links: number[][]) {
  const width = links[0].find((i) => i > 1);
  if (!width || links.length % width) return;
  const neighbors = rectangularNeighbors(width);
  for (let i = 0; i < links.length; i++) {
    const expected = neighbors(i).filter((j) => j >= 0 && j < links.length);
    if (links[i].length !== expected.length || expected.some((j) => !links[i].includes(j))) return;
  }
  return width;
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
  // Each newly claimed cell costs one of the remaining places. Expand
  // a distance layer at a time, following already required cells for
  // free. The two work lists reuse the articulation search's storage.
  function reachable(b: Board, first: number, fixed: number, quota: number, second = false): boolean {
    if (fixed + 1 === quota) return lastCell(b);
    const budget = quota - fixed;
    let far = first;
    let start = 0, end = 0, free = 1, found = 1, joined = false;
    low[0] = first;
    order[first] = 1;
    for (let cost = 0; cost <= budget; cost++) {
      const limit = end;
      while (free || start < limit) {
        const i = free ? low[--free] : members[start++];
        const edges = links[i];
        for (let k = 0; k < edges.length; k++) {
          const j = edges[k];
          if (order[j]) continue;
          if (required[j]) {
            low[free++] = j;
            found++;
            far = j;
          } else if (cost < budget) members[end++] = j;
          else continue;
          order[j] = 1;
        }
      }
      if (!cost) {
        joined = found === fixed;
        // A component with one exit must use it to reach the quota.
        if (end === 1) b[cells[members[0]]] &= mask;
      }
      if (end === limit) break;
    }
    if (found !== fixed || end < budget) return false;
    for (let i = 0; i < n; i++) {
      if (!order[i]) {
        b[cells[i]] &= ~mask;
        order[i] = 65535;
      } else if (order[i] === 1) order[i] = 0;
    }
    if (end === budget) {
      for (let i = 0; i < end; i++) b[cells[members[i]]] &= mask;
      return true;
    }
    if (joined) return true;
    // A candidate must fit within budget from every required cell.
    // Check the farthest required component once, then test bridges.
    if (!second) return reachable(b, far, fixed, quota, true);
    // More than one required component remains. A cut vertex inside
    // the reachable area can be mandatory even if each has many exits.
    count = 0;
    visit(first, -1);
    let forced = 0;
    for (let i = 0; i < count; i++) {
      const j = members[i];
      if (required[j]) {
        b[cells[j]] &= mask;
        forced++;
      }
    }
    if (forced > quota) return false;
    if (forced + 1 === quota) return lastCell(b);
    if (forced === quota)
      for (let i = 0; i < count; i++) {
        const j = members[i];
        if (!required[j]) b[cells[j]] &= ~mask;
      }
    return true;
  }
  return {
    cells,
    connection: { mask, target, width: target === undefined ? gridWidth(links) : undefined },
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
        if (target) return reachable(b, first, fixed, target);
        visit(first, -1);
        for (let i = 0; i < n; i++) {
          if (!order[i]) {
            if (!(b[cells[i]] &= ~mask)) return false;
          } else if (required[i]) b[cells[i]] &= mask;
        }
        return true;
      } else {
        // With no anchor yet, discard islands too small for the quota.
        for (let i = 0; i < n; i++)
          if (!order[i]) {
            const start = count;
            members[count++] = i;
            order[i] = 1;
            for (let j = start; j < count; j++) {
              const edges = links[members[j]];
              for (let k = 0; k < edges.length; k++) {
                const next = edges[k];
                if (!order[next]) {
                  order[next] = 1;
                  members[count++] = next;
                }
              }
            }
            if (count - start < target!) {
              possible -= count - start;
              for (let k = start; k < count; k++) b[cells[members[k]]] &= ~mask;
            }
          }
        if (possible < target!) return false;
      }
      if (possible === target) {
        for (let i = 0; i < count; i++) {
          const j = members[i];
          if (b[cells[j]] & mask) b[cells[j]] &= mask;
        }
      }
      return true;
    },
  };
}
