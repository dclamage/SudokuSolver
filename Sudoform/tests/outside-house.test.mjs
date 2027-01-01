import assert from "node:assert/strict";
import test from "node:test";
import { bit, lineClue } from "../dist/rules.js";
import { generateMachine } from "../dist/formula.js";
import { indexTest } from "../dist/index-machine.js";
import { machineRule } from "../dist/machine.js";

function clue(kind, row) {
  if (kind === "sky") return row.filter((d, i) => row.slice(0, i).every((x) => x < d)).length;
  const sum = (a) => a.reduce((s, d) => s + d, 0);
  if (kind === "xsum") return sum(row.slice(0, row[0]));
  const a = row.indexOf(1),
    b = row.indexOf(row.length);
  return sum(row.slice(Math.min(a, b) + 1, Math.max(a, b)));
}
function* permutations(digits) {
  if (!digits.length) yield [];
  for (const d of digits) for (const row of permutations(digits.filter((v) => v !== d))) yield [d, ...row];
}

for (const kind of ["xsum", "sky", "sandwich"]) {
  test(`${kind} search retains all valid completions across changing partial rows`, () => {
    let seed = 829;
    function random(n) {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    }
    for (const n of [4, 5, 6, 7, 8, 9]) {
      const digits = Array.from({ length: n }, (_, i) => i + 1);
      const cells = digits.map((d) => 2 * (n - d));
      const limit = (n * (n + 1)) / 2,
        full = (1 << n) - 1;
      const clues = Array.from({ length: limit + 2 }, (_, value) =>
        lineClue({ kind, cells, value }, true, true),
      );
      // All permutations through size six. Shuffle larger houses and
      // sample different partial masks on every trial.
      const rows =
        n <= 6
          ? [...permutations(digits)]
          : Array.from({ length: 600 }, () => {
              const row = digits.slice();
              for (let i = n - 1; i > 0; i--) {
                const j = random(i + 1);
                [row[i], row[j]] = [row[j], row[i]];
              }
              return row;
            });
      for (const row of rows) {
        const target = clue(kind, row);
        const input = new Uint16Array(2 * n).fill(full);
        cells.forEach((i, j) => (input[i] = bit(row[j])));
        const invalid = (target + 1 + random(limit + 1)) % clues.length;
        assert.equal(clues[invalid].filter(input.slice()), false);
        assert(clues[target].filter(input.slice()));
        for (const i of cells) input[i] |= random(full + 1);
        assert(clues[target].filter(input));
        for (let j = 0; j < n; j++) assert(input[cells[j]] & bit(row[j]));
      }
    }
  });
}

test("an indexed test ignores exactly the unselected positions, even with rejected transitions", () => {
  const n = 4;
  // Read an index, skip to that position, then require an even value.
  const machine = generateMachine(
    { start: "5", next: "s==5?d:s==0?0:s>1?s-1:d%2==0?0:-1", accept: "s==0" },
    n,
  );
  const e = { kind: "machine", machine, cells: [1, 3, 5, 7, 9] };
  const fast = indexTest(n, e),
    slow = machineRule(machine, n, e.cells);
  assert.deepEqual(fast.decisionCells, [1]);
  for (let k = 0; k < 4 ** 5; k++) {
    const board = new Uint16Array(10).fill(15);
    e.cells.forEach((i, j) => (board[i] = 1 << ((k >> (2 * j)) & 3)));
    assert.equal(fast.filter(board.slice()), slow.filter(board));
  }
  const b = new Uint16Array(10).fill(15);
  b[3] = b[5] = b[9] = 5;
  assert(fast.filter(b));
  assert.equal(b[1], bit(3));
  assert.equal(b[7], 10);
  const other = generateMachine({ start: "0", next: "(s+d)%2", accept: "s==0" }, n);
  assert.equal(indexTest(n, { ...e, machine: other }), undefined);
  assert.equal(indexTest(n, { ...e, cells: [1, 1, 3, 5, 7] }), undefined);
  assert.equal(indexTest(n, { ...e, cuts: [2] }), undefined);
});
