import { Engine } from "../dist/engine.js";
import { standalone } from "../dist/fields.js";

// Grow connected rooms around spaced seeds. Rotate through bare rooms,
// a few marks, and a room with a deliberately restricted supply of cells.
let state = 310;
const rand = (n) => {
  state = (state * 16807) % 2147483647;
  return state % n;
};
function generate(n, k, mode) {
  const p = standalone("stars", n);
  p.field.count = k;
  const N = n * n;
  const around = (i) =>
    [i - n, i + n, i % n === 0 ? -1 : i - 1, i % n === n - 1 ? -1 : i + 1].filter((x) => x >= 0 && x < N);
  const neighbors = Array.from({ length: N }, (_, i) => around(i));
  let seeds = [];
  for (let i = 0; i < n; i++) {
    let pos = -1,
      best = -1;
    for (let r = 0; r < 15; r++) {
      const x = rand(N);
      const score = seeds.reduce(
        (v, j) => Math.min(v, Math.abs((x % n) - (j % n)) + Math.abs(Math.floor(x / n) - Math.floor(j / n))),
        Infinity,
      );
      if (score > best) {
        pos = x;
        best = score;
      }
    }
    seeds.push(pos);
  }
  const labels = Array(N).fill(-1);
  const cells = seeds.map((s, j) => {
    labels[s] = j;
    return [s];
  });
  let left = N - n;
  while (left) {
    const avail = cells
      .map((a, j) => ({
        j,
        list: a.flatMap((i) => neighbors[i].filter((k) => labels[k] === -1)),
        cost: a.length + rand(n),
      }))
      .filter((x) => x.list.length)
      .sort((a, b) => a.cost - b.cost);
    const { j, list } = avail[0],
      i = list[rand(list.length)];
    labels[i] = j;
    cells[j].push(i);
    left--;
  }
  p.regions = labels;
  if (mode === 1) {
    const i = rand(N);
    p.field.clues[i] = 1;
    for (let j = 0; j < n / 2; j++) {
      const pos = rand(N);
      if (pos !== i) p.field.clues[pos] = 2;
    }
  }
  if (mode === 2) {
    const region = cells.at(-1),
      x = region[0];
    const allow = new Set([x, ...neighbors[x].filter((i) => i <= x)]);
    for (const i of region) if (!allow.has(i)) p.field.clues[i] = 2;
  }
  return p;
}
const log = [];
const cap = +(process.argv[2] ?? 50000);
if (!Number.isSafeInteger(cap) || cap < 1) throw Error("Expected a positive visit limit");
console.log("Order Stars Total-ms Setup-ms Visits None/One/Multiple/Unfinished");
for (const [n, k] of [
  [9, 2],
  [10, 2],
  [12, 2],
  [14, 2],
  [14, 3],
  [15, 3],
  [16, 3],
]) {
  let total = 0,
    visits = 0,
    setup = 0,
    dist = [0, 0, 0, 0];
  for (let j = 0; j < 18; j++) {
    const p = generate(n, k, j % 3);
    const start = performance.now();
    const e = new Engine(p);
    setup += performance.now() - start;
    const r = e.boundedSearch(2, 1, cap);
    const ms = performance.now() - start;
    const status = r ? Math.min(2, r.count) : 3;
    total += ms;
    visits += e.visits;
    dist[status]++;
    log.push({ n, k, j, status, ms, v: e.visits });
  }
  console.log(n, k, Math.round(total), Math.round(setup), visits, dist.join("/"));
}
for (const mode of [0, 1, 2]) {
  const rows = log.filter((r) => r.j % 3 === mode).sort((a, b) => a.ms - b.ms);
  const mid = rows.length / 2;
  console.log(
    ["Bare", "Marked", "Restricted"][mode],
    "median ms",
    ((rows[mid - 1].ms + rows[mid].ms) / 2).toFixed(3),
    "unfinished",
    rows.filter((r) => r.status === 3).length,
  );
}
