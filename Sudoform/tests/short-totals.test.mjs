import test from "node:test";
import assert from "node:assert/strict";
import { blank, range } from "../dist/model.js";
import { bit, distinct, compileElement } from "../dist/rules.js";
import { shortTotals } from "../dist/sum-support.js";
import { Engine } from "../dist/engine.js";
import { generateMachine } from "../dist/formula.js";

test("Short sums keep exactly the supported tuples through 16 with partial peer restrictions", () => {
  let seed = 23706;
  const random = () => (seed = (seed * 16807) % 2147483647);
  for (const n of [4, 9, 16]) {
    const p = blank(n);
    for (const length of [2, 3]) {
      const terms = range(length),
        total = length,
        positions = terms.concat(total);
      for (const pattern of range(length === 2 ? 2 : 8)) {
        const pairs = [
          [0, 1],
          [0, 2],
          [1, 2],
        ].filter((_, i) => pattern & (1 << i));
        const groups = pairs.map((pair) => distinct(pair, n));
        const specs = [
          { kind: "segmentSum", cells: positions, cuts: [length] },
          { kind: "segmentSum", cells: [total, ...terms], cuts: [1] },
          { kind: "arrow", cells: [total, ...terms] },
        ];
        const filters = specs.map((e) => shortTotals([...compileElement(p, e), ...groups])[0]);
        const tuples = [];
        for (let x = 1; x <= n; x++)
          for (let y = 1; y <= n - x; y++)
            for (let z = length === 2 ? 0 : 1; z <= (length === 2 ? 0 : n - x - y); z++) {
              const tuple = length === 2 ? [x, y, x + y] : [x, y, z, x + y + z];
              if (pairs.every(([a, b]) => tuple[a] !== tuple[b])) tuples.push(tuple.map(bit));
            }
        for (let t = 0; t < 180; t++) {
          const board = Uint16Array.from(positions, () =>
            t ? 1 + (random() % ((1 << n) - 1)) : (1 << n) - 1,
          );
          const expected = new Uint16Array(positions.length);
          for (const tuple of tuples)
            if (tuple.every((m, i) => board[i] & m)) for (const i of positions) expected[i] |= tuple[i];
          for (const f of filters) {
            const b = board.slice();
            assert.equal(f.filter(b), !!expected[0]);
            if (expected[0]) assert.deepEqual(b, expected);
          }
        }
      }
    }
  }
});
test("Short total optimization skips overlapping runs", () => {
  const r = { cells: [0, 1, 1], runs: [[0, 1], [1]], filter: () => false };
  assert.equal(shortTotals([r])[0], r);
});
test("Sixteen-symbol frequency families constrain sums even when the grid uses a smaller alphabet", () => {
  const n = 16;
  const cells = range(22),
    p = blank(n);
  const filters = range(n).flatMap((i) => {
    const d = i + 1;
    const machine = generateMachine(
      { start: "0", next: `d!=${d}?s:s==${d}?-1:s+1`, accept: `s==0||s==${d}` },
      n,
    );
    return compileElement(p, { kind: "machine", cells, machine });
  });
  const domains = Uint16Array.from(cells, (i) => (i < 16 ? bit(16) : bit(5) | bit(6)));
  const problem = { symbols: n, uniformDigits: true, domains, filters };
  const engine = new Engine(problem);
  const b = engine.root.slice();
  assert.ok(engine.propagate(b));
  assert.ok(b.slice(16).every((m) => m === bit(6)));
  const result = engine.search();
  assert.equal(result.count, 1);
  assert.equal(result.capped, false);
  // No inference about an unobserved symbol when a counter is absent.
  const other = domains.slice();
  other[0] = bit(1);
  const partial = new Engine({ ...problem, domains: other, filters: filters.slice(0, -1) });
  assert.equal(partial.search().count, 1);
  const complete = new Engine({ ...problem, domains: other });
  assert.equal(complete.search().count, 0);
});
