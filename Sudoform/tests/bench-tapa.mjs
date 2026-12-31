import { tapaValues, tapaRing, tapaClues } from "../dist/tapa.js";
import { standalone } from "../dist/field-editor.js";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";

// Choose a connected shading by growing outwards without filling a square.
// Reveal varying fractions of its number groups and replace one number
// with a different label that fits at that position. Some edits stay valid.
const cap = Number(process.argv[2] ?? 8);
const times = { none: [], unique: [], multiple: [] };
function measure(p, guaranteed) {
  const start = performance.now();
  const { masks } = new Engine(p).trueCandidates(cap);
  const elapsed = performance.now() - start;
  const result = masks.some((m) => m === 3) ? "multiple" : masks.some(Boolean) ? "unique" : "none";
  if (guaranteed) assert.notEqual(result, "none");
  times[result].push(elapsed);
}
let seed = 642311;
const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
const shuffle = (a) => {
  for (let i = 0; i < a.length; i++) {
    let j = i + rnd(a.length - i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

for (const n of [6, 8, 9, 10, 12, 14, 16]) {
  const m = n * n,
    cells = Array.from({ length: m }, (_, i) => i),
    adj = cells.map((i) =>
      cells.filter(
        (j) => Math.abs(Math.floor(i / n) - Math.floor(j / n)) + Math.abs((i % n) - (j % n)) === 1,
      ),
    );
  const rings = cells.map((i) => tapaRing(n, i));
  const quads = cells.filter((i) => i % n < n - 1 && i < m - n).map((i) => [i, i + 1, i + n, i + n + 1]);
  const add = cells.map((i) => quads.filter((q) => q.includes(i)));
  function shape() {
    const dark = new Set([rnd(m)]);
    const max = m * (0.32 + rnd(34) * 0.01);
    for (;;) {
      const candidates = cells.filter(
        (i) =>
          !dark.has(i) &&
          adj[i].some((j) => dark.has(j)) &&
          !add[i].some((q) => q.every((j) => j === i || dark.has(j))),
      );
      if (!candidates.length || dark.size >= max) return dark;
      dark.add(candidates[rnd(candidates.length)]);
    }
  }
  for (let g = 0; g < 144; g++) {
    const shapeSet = shape();
    const free = shuffle(cells.filter((i) => !shapeSet.has(i)));
    for (const density of [0.05, 0.15, 0.25, 0.35, 0.5, 0.7]) {
      const p = standalone("tapa", n);
      const placed = free.slice(0, Math.ceil(free.length * density));
      for (const i of placed)
        p.field.clues[i] = tapaClues[rings[i].reduce((a, j, k) => a | (+shapeSet.has(j) << k), 0)];
      measure(p, true);
      const i = placed[rnd(placed.length)];
      const values = tapaValues.filter(
        (v) =>
          v !== p.field.clues[i] &&
          tapaClues.some((x, w) => x === v && rings[i].every((j, k) => j >= 0 || !(w & (1 << k)))),
      );
      p.field.clues[i] = values[rnd(values.length)];
      measure(p, false);
    }
  }
}

for (const [group, data] of Object.entries(times)) {
  data.sort((a, b) => a - b);
  const ms = (q) => data[Math.ceil(q * data.length) - 1].toFixed(2) + " ms";
  console.log(
    `Tapa · cap ${cap} · ${group} · ${data.length} states · p50 ${ms(0.5)} · p90 ${ms(0.9)} · worst ${ms(1)}`,
  );
}
assert.deepEqual(
  Object.values(times).map((a) => a.length),
  [3937, 283, 7876],
);
