import { rectangularNeighbors } from "./connected.js";
import { type Shading, range } from "./model.js";
import { type Rule, bit } from "./rules.js";

// One two-color propagator works directly on color domains or on projections
// of the Sudoku candidates. No Latin-square constraints enter a sketch.
export function shadeRule(n: number, s: Shading, linked = true): Rule {
  const cells = range(n * n);
  const dark = linked ? s.dark.reduce((m, d) => m | bit(d), 0) : 1;
  const light = linked ? ((1 << n) - 1) ^ dark : 2;
  return shadeArea(n, cells, s, dark, light);
}

// Supply the actual solver slots in row-major order. A second layer
// need not begin at zero or use the same width as its digit alphabet.
export function shadeArea(
  width: number,
  cells: number[],
  s: Pick<Shading, "connected" | "noSquare" | "clues">,
  dark = 1,
  light = 2,
  outsideDark = false,
): Rule {
  const length = cells.length;
  if (!Number.isInteger(width) || width < 1 || !length || length % width || new Set(cells).size !== length)
    throw Error("Choose a rectangular area of different cells.");
  const height = length / width;
  const positions = range(length);
  const adjacent = rectangularNeighbors(width);
  const color = new Uint8Array(length + Number(outsideDark));
  const neighbors = positions.map((i) => adjacent(i).filter((j) => j >= 0 && j < length));
  const squares = positions
    .filter((i) => i % width < width - 1 && i + width < length)
    .map((i) => [i, i + 1, i + width + 1, i + width]);
  const horizontal = range(width - 1);
  const vertical = range(height - 1);
  const perimeter =
    width === 1 || height === 1
      ? []
      : [
          ...horizontal,
          ...vertical.map((r) => (r + 1) * width - 1),
          ...horizontal.map((c) => length - 1 - c),
          ...vertical.map((r) => width * (height - 1 - r)),
        ];
  // In Cave the outside is a single dark vertex touching every edge.
  // It never occupies a solver variable or counts as a second solution.
  if (outsideDark) {
    color[length] = 1;
    neighbors.push(perimeter);
    for (const i of perimeter) neighbors[i].push(length);
  }
  // Connected opposite colors cannot cross on a planar grid. Around the
  // outer face or any 2×2 face there can be at most two changes of color.
  function noncrossing(face: number[]) {
    let first = 0;
    while (first < face.length && color[face[first]] === 3) first++;
    if (first === face.length) return true;
    let last = first,
      changes = 0;
    for (let k = first + 1; k <= first + face.length; k++) {
      const i = face[k % face.length];
      if (color[i] === 3) continue;
      if (color[face[last % face.length]] !== color[i] && ++changes > 2) return false;
      last = k;
    }
    if (changes === 2) {
      last = first;
      for (let k = first + 1; k <= first + face.length; k++) {
        const i = face[k % face.length];
        if (color[i] === 3) continue;
        if (color[face[last % face.length]] === color[i])
          for (let t = last + 1; t < k; t++) color[face[t % face.length]] = color[i];
        last = k;
      }
    }
    return true;
  }
  const order = new Uint16Array(color.length),
    low = new Uint16Array(color.length);
  let time = 0;
  // Start at a required cell. If a child subtree contains a required cell
  // and has no back edge above i, i is a mandatory connection.
  function visit(i: number, parent: number, v: number) {
    low[i] = order[i] = ++time;
    let required = color[i] === v;
    for (const j of neighbors[i]) {
      if (!(color[j] & v) || j === parent) continue;
      if (order[j]) low[i] = Math.min(low[i], order[j]);
      else {
        if (visit(j, i, v)) {
          required = true;
          if (low[j] >= order[i]) color[i] = v;
        }
        low[i] = Math.min(low[i], low[j]);
      }
    }
    return required;
  }
  function connected(v: number) {
    const start = color.indexOf(v);
    if (start < 0) return color.includes(3);
    order.fill(0);
    time = 0;
    visit(start, -1, v);
    for (let i = 0; i < color.length; i++) if (!order[i] && !(color[i] &= ~v)) return false;
    return true;
  }
  return {
    cells,
    filter(board) {
      for (let i = 0; i < length; i++) {
        const m = (board[cells[i]] &= dark | light);
        if (!(color[i] = ((m & dark ? 1 : 0) | (m & light ? 2 : 0)) & (s.clues[i] || 3))) return false;
      }
      if (s.connected === 3) {
        if (!outsideDark && !noncrossing(perimeter)) return false;
        for (const square of squares) if (!noncrossing(square)) return false;
      }
      for (let v = 1; v <= 2; v++) {
        if (s.noSquare & v)
          for (const square of squares) {
            let free = -1;
            for (const i of square)
              if (color[i] !== v) {
                if (free !== -1) {
                  free = -2;
                  break;
                }
                free = i;
              }
            if (free === -1) return false;
            if (free >= 0) color[free] = 3 - v;
          }
        if (s.connected & v && !connected(v)) return false;
      }
      for (let i = 0; i < length; i++) if (color[i] !== 3) board[cells[i]] &= color[i] === 1 ? dark : light;
      return true;
    },
  };
}
