import type { Rule } from "./rules.js";
import { rowOf, colOf, pairKey, coordKey } from "./grid-geometry.js";
import type { Loops, LoopGeometry } from "./grid-loops.js";

// A simple planar cycle partitions the faces into inside and outside.
// The low bit of a parent link says whether those faces differ.
// Only the actual line segments contribute to solution identity.
export function loopParity(p: Loops, g: LoopGeometry): Rule {
  const layer = p.only!;
  const edges = g[layer];
  const width = Math.max(...edges.flat().map(colOf)),
    height = Math.max(...edges.flat().map(rowOf));
  const outside = width * height;
  const face = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? outside : y * width + x;
  const link = Uint16Array.from({ length: outside + 1 }, (_, i) => i * 2);
  function find(i: number): number {
    const next = link[i];
    if (next === 2 * i) return next;
    return (link[i] = find(next >>> 1) ^ (next & 1));
  }
  let merges = 0;
  function join(a: number, b: number, different: number) {
    const x = find(a),
      y = find(b);
    if (x >>> 1 === y >>> 1) return ((x ^ y) & 1) === different;
    link[x >>> 1] = y ^ (x & 1) ^ different;
    merges++;
    return true;
  }
  // Missing edges around cutouts permanently connect neighboring faces.
  const left = new Uint16Array(edges.length),
    right = new Uint16Array(edges.length);
  function add(a: number, b: number, x: number, y: number) {
    const slot = g.slots[layer].get(pairKey(a, b));
    if (slot === undefined) join(x, y, 0);
    else {
      left[slot] = x;
      right[slot] = y;
    }
  }
  for (let y = 0; y <= height; y++)
    for (let x = 0; x <= width; x++) {
      const a = coordKey(y, x);
      if (x < width) add(a, a + 1, face(x, y - 1), face(x, y));
      if (y < height) add(a, a + 64, face(x - 1, y), face(x, y));
    }
  // A straight crossing through a white pearl separates opposite faces
  // on both diagonals regardless of the orientation of the crossing.
  let valid = true;
  for (const [id, color] of Object.entries(p.pearls ?? {}))
    if (color === "white") {
      const x = colOf(+id),
        y = rowOf(+id);
      if (!join(face(x, y), face(x - 1, y - 1), 1) || !join(face(x - 1, y), face(x, y - 1), 1)) valid = false;
    }
  const counts = Object.entries(p.numbers)
    .filter(([, k]) => k > 0 && k < 4)
    .map(([id, k]) => {
      const x = colOf(+id),
        y = rowOf(+id);
      return {
        center: face(x, y),
        k,
        ring: [face(x - 1, y), face(x, y - 1), face(x + 1, y), face(x, y + 1)],
      };
    });
  const initial = link.slice();
  // The four neighboring faces have the parity of the border count.
  // For 1 or 3, any equal pair must be in the majority. For 2, an
  // equal pair places both remaining neighbors on the opposite side.
  function countsFit() {
    for (let j = 0; j < counts.length; j++) {
      const { ring, k, center } = counts[j];
      pairs: for (let a = 0; a < 3; a++)
        for (let b = a + 1; b < 4; b++) {
          const x = find(ring[a]),
            y = find(ring[b]);
          if (x >>> 1 !== y >>> 1) continue;
          // Find the two unused neighbors. The four indices add to six.
          const c = a === 0 ? (b === 1 ? 2 : 1) : 0,
            d = 6 - a - b - c;
          const diff = (x ^ y) & 1;
          if (!join(ring[c], ring[d], diff ^ (k & 1))) return false;
          if (k === 2) {
            if (!diff && !join(ring[a], ring[c], 1)) return false;
          } else if (!join(center, ring[diff ? c : a], k === 3 ? 1 : 0)) return false;
          break pairs;
        }
    }
    return true;
  }
  return {
    cells: edges.map((_, i) => i),
    filter(b) {
      if (!valid) return false;
      link.set(initial);
      for (let i = 0; i < edges.length; i++)
        if (b[i] !== 3 && !join(left[i], right[i], b[i] & 1)) return false;
      // Each merge reduces the number of independent faces. A later clue
      // may establish a relation that an earlier clue can now use.
      if (counts.length)
        while (true) {
          merges = 0;
          if (!countsFit()) return false;
          if (!merges) break;
        }
      for (let i = 0; i < edges.length; i++)
        if (b[i] === 3) {
          const x = find(left[i]),
            y = find(right[i]);
          if (x >>> 1 === y >>> 1) b[i] = (x ^ y) & 1 ? 1 : 2;
        }
      return true;
    },
  };
}
