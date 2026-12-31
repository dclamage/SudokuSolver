// Run after npm run build. Pass --edits to also check the repair and pair maps.
// Build the 4x4 oracle from complete rows without using Sudoform's run logic.
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { newOneUp, runLayout } from "../dist/one-up.js";
import { nearestWalls } from "../dist/wall-repairs.js";
import { surveyWalls } from "../dist/wall-analysis.js";
import { prepareWallDigits } from "../dist/wall-digits.js";

const checkEdits = process.argv.includes("--edits");
const p = newOneUp(4);
const lines = [];
const compatible = Array.from({ length: 256 }, () => []);
for (let code = 0; code < 256; code++) {
  const digits = [0, 1, 2, 3].map((i) => 1 + ((code >> (i * 2)) & 3));
  for (let walls = 0; walls < 8; walls++) {
    let start = 0,
      valid = true;
    for (let j = 0; j < 4; j++) {
      if (j !== 3 && !(walls & (1 << j))) continue;
      if (
        digits
          .slice(start, j + 1)
          .sort()
          .join("") !== "1234".slice(0, j - start + 1)
      )
        valid = false;
      start = j + 1;
    }
    if (valid) {
      lines.push({ code, walls });
      compatible[code].push(walls);
    }
  }
}
assert.equal(lines.length, 47);

// Pack the three potential walls per line into 24 bits, rows first.
// A sequence like 1,2,1 has multiple valid partitions. Include them all.
const solutions = new Map();
let total = 0;
for (const a of lines)
  for (const b of lines)
    for (const c of lines)
      for (const d of lines) {
        const rows = a.walls | (b.walls << 3) | (c.walls << 6) | (d.walls << 9);
        function column(i) {
          return compatible[
            ((a.code >> i) & 3) |
              (((b.code >> i) & 3) << 2) |
              (((c.code >> i) & 3) << 4) |
              (((d.code >> i) & 3) << 6)
          ];
        }
        for (const i of column(0))
          for (const j of column(2))
            for (const k of column(4))
              for (const l of column(6)) {
                const key = rows | (i << 12) | (j << 15) | (k << 18) | (l << 21);
                if (!solutions.has(key)) solutions.set(key, []);
                solutions.get(key).push(a.code | (b.code << 8) | (c.code << 16) | (d.code << 24));
                total++;
              }
      }
const encode = (a) => a.reduce((v, d, i) => v | ((d - 1) << (2 * i)), 0);
const compare = (x, y) => x - y;
const bitForEdge = new Map();
function edges(vertical, mask) {
  const out = [];
  for (let i = 0; i < 12; i++)
    if (mask & (1 << i)) {
      const a = Math.floor(i / 3) * (vertical ? 1 : 4) + (i % 3) * (vertical ? 4 : 1);
      const edge = [a, a + (vertical ? 4 : 1)];
      out.push(edge);
      bitForEdge.set(String(edge), 1 << (i + (vertical ? 12 : 0)));
    }
  return out;
}
const across = Array.from({ length: 4096 }, (_, i) => edges(false, i)),
  down = Array.from({ length: 4096 }, (_, i) => edges(true, i));
let balanced = 0,
  matched = 0,
  unique = 0,
  repairs = 0,
  pairs = 0;
const counts = new Uint16Array(1 << 24);
for (const [key, answers] of solutions) counts[key] = answers.length;

// --nearby computes exact distances from every possible wall layout to
// a solvable one. Each pass allows one more bit to change. For pinned
// walls only the zero-to-one direction is available.
function distances() {
  const free = new Uint8Array(1 << 24).fill(25);
  for (const key of solutions.keys()) free[key] = 0;
  const pinned = free.slice();
  for (let bit = 1; bit < free.length; bit <<= 1) {
    for (let start = 0; start < free.length; start += 2 * bit) {
      for (let i = start; i < start + bit; i++) {
        const j = i + bit;
        const a = free[i], b = free[j];
        free[i] = Math.min(a, b + 1);
        free[j] = Math.min(b, a + 1);
        pinned[i] = Math.min(pinned[i], pinned[j] + 1);
      }
    }
  }
  return [free, pinned];
}

if (process.argv.includes("--nearby")) {
  const tables = distances();
  let checked = 0, previews = 0;
  for (let key = 0; key < 1 << 24; key++) {
    // Sample one of every 128 layouts across both axes, including the
    // empty grid and the grid with all possible walls.
    if (((key ^ (key >>> 7) ^ (key >>> 14) ^ (key >>> 21)) & 127) && key !== (1 << 24) - 1) continue;
    p.oneUp.walls = across[key & 4095].concat(down[key >>> 12]);
    for (const keep of [false, true]) {
      const want = tables[Number(keep)][key];
      const result = nearestWalls(p, 8, keep, true);
      assert.equal(result.distance, want, "Distance at layout " + key);
      assert.ok(result.layouts.length && !result.incomplete);
      const outputs = new Set();
      for (const { changes, answer, total } of result.layouts) {
        let candidate = key;
        assert.equal(changes.length, want);
        for (const edge of changes) candidate ^= bitForEdge.get(String(edge));
        if (keep) assert.equal(candidate & key, key);
        assert.ok(!outputs.has(candidate));
        outputs.add(candidate);
        assert.ok(solutions.get(candidate)?.includes(encode(answer)));
        assert.equal(total.count, Math.min(8, counts[candidate]));
        assert.equal(total.capped, counts[candidate] > 8);
        previews++;
      }
      checked++;
    }
  }
  console.log({ checked, previews });
}

function verifyMap(key, pair) {
  const status = new Map();
  const report = surveyWalls(p, { mode: pair ? "pair" : "repair", cap: 1, protect: false });
  for (const row of report.options) status.set(bitForEdge.get(String(row.cells)), row.status);
  for (let bit = 1; bit < 1 << 24; bit <<= 1) {
    let count = counts[key ^ bit];
    if (pair) {
      count = 0;
      for (let other = 1; other < 1 << 24; other <<= 1)
        if (other !== bit) {
          const n = counts[key ^ bit ^ other];
          if (n === 1) {
            count = 1;
            break;
          }
          if (n) count = n;
        }
    }
    const wanted = count === 0 ? "none" : count === 1 ? "unique" : "multiple";
    if ((status.get(bit) ?? "none") !== wanted)
      throw Error(`Wrong ${pair ? "pair" : "repair"} map at ${key}, bit ${bit}.`);
  }
  if (pair) pairs++;
  else repairs++;
}

for (let h = 0; h < 4096; h++) {
  for (let v = 0; v < 4096; v++) {
    const key = h | (v << 12);
    const want = solutions.get(key);
    p.oneUp.walls = across[h].concat(down[v]);
    const layout = runLayout(4, p.oneUp.walls);
    if (checkEdits) verifyMap(key, layout.balanced);
    if (!layout.balanced) {
      if (want) throw Error("Missed solution at " + key);
      continue;
    }
    balanced++;
    const engine = new Engine(p);
    prepareWallDigits(p, engine);
    const result = engine.search(10000, 10000);
    if (!want) {
      if (result.count) throw Error("False positive at " + key);
      continue;
    }
    assert.equal(result.capped, false);
    assert.deepEqual(result.samples.map(encode).sort(compare), want.sort(compare));
    matched++;
    if (result.count === 1) unique++;
    const frequency = new Uint16Array(16 * 16),
      masks = new Uint16Array(16);
    for (const bits of want)
      for (let i = 0; i < 16; i++) {
        const d = (bits >>> (2 * i)) & 3;
        frequency[i * 16 + d]++;
        masks[i] |= 1 << d;
      }
    const actual = engine.trueCandidates(1000);
    assert.deepEqual(actual.masks, Array.from(masks));
    assert.deepEqual(actual.frequency, Array.from(frequency));
  }
  if (checkEdits && h % 128 === 127) console.log(new Date().toISOString(), h + 1, "of 4096 row layouts");
}
assert.equal(matched, solutions.size);
console.log({ layouts: 1 << 24, balanced, matched, unique, total, repairs, pairs });
