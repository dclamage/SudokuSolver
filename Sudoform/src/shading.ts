import { rectangularNeighbors } from "./connected.js";
import { type Shading, range } from "./model.js";
import { type Rule, bit } from "./rules.js";

// Pack four 2-bit color domains in clockwise order. The valid fillings
// exclude monochrome squares for the selected colors and, when both
// colors must connect, the two patterns that force a crossing.
const faces = Array.from({ length: 8 }, (_, flags) => {
  const support = new Uint8Array(256);
  for (let pattern = 0; pattern < 16; pattern++) {
    if ((flags & 1 && !pattern) || (flags & 2 && pattern === 15)) continue;
    if (flags & 4 && (pattern === 5 || pattern === 10)) continue;
    let fixed = 0;
    for (let i = 0; i < 4; i++) fixed |= (1 + ((pattern >> i) & 1)) << (2 * i);
    for (let mask = 0; mask < 256; mask++) if ((mask & fixed) === fixed) support[mask] |= fixed;
  }
  return support;
});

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
  s: Pick<Shading, "connected" | "noSquare" | "clues"> & { requiredColors?: number },
  dark = 1,
  light = 2,
  outsideDark = false,
): Rule {
  const length = cells.length;
  // A connected exterior satisfies the default dark component. Only an
  // explicit requirement asks for dark cells inside that frame as well.
  const required = s.requiredColors ?? (outsideDark ? s.connected & 2 : s.connected);
  if (!Number.isInteger(width) || width < 1 || !length || length % width || new Set(cells).size !== length)
    throw Error("Choose a rectangular area of different cells.");
  const height = length / width;
  const positions = range(length);
  const adjacent = rectangularNeighbors(width);
  const color = new Uint8Array(length + Number(outsideDark));
  const neighbors = positions.map((i) => adjacent(i).filter((j) => j >= 0 && j < length));
  const squares = positions.filter((i) => i % width < width - 1 && i + width < length);
  const support = faces[s.noSquare | (s.connected === 3 ? 4 : 0)];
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
    if (start < 0) return !(required & v) || color.includes(3);
    // The rim joins wall components. It cannot supply a required wall on the board.
    if (start === length && (required & v) && !color.includes(3)) return false;
    order.fill(0);
    time = 0;
    visit(start, -1, v);
    for (let i = 0; i < color.length; i++) if (!order[i] && !(color[i] &= ~v)) return false;
    return true;
  }
  return {
    cells,
    shadeBoundary: s.connected === 3 && !outsideDark ? perimeter.map((i) => cells[i]) : undefined,
    filter(board) {
      // A rejected trial can clear even the exterior when an enclosed
      // wall cannot reach it. Restore it alongside the visible cells.
      if (outsideDark) color[length] = 1;
      for (let i = 0; i < length; i++) {
        const m = (board[cells[i]] &= dark | light);
        if (!(color[i] = ((m & dark ? 1 : 0) | (m & light ? 2 : 0)) & (s.clues[i] || 3))) return false;
      }
      if (s.connected === 3 && !outsideDark && !noncrossing(perimeter)) return false;
      if (s.noSquare || s.connected === 3) {
        for (let j = 0; j < squares.length; j++) {
          const i = squares[j],
            k = i + width;
          const mask = color[i] | (color[i + 1] << 2) | (color[k + 1] << 4) | (color[k] << 6);
          const keep = support[mask];
          if (!keep) return false;
          if (mask === keep) continue;
          color[i] = keep & 3;
          color[i + 1] = (keep >> 2) & 3;
          color[k + 1] = (keep >> 4) & 3;
          color[k] = keep >> 6;
        }
      }
      for (let v = 1; v <= 2; v++) {
        if (s.connected & v) {
          if (!connected(v)) return false;
        } else if (required & v && !color.includes(v) && !color.includes(3)) return false;
      }
      for (let i = 0; i < length; i++) if (color[i] !== 3) board[cells[i]] &= color[i] === 1 ? dark : light;
      return true;
    },
  };
}
