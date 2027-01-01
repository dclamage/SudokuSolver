import test from "node:test";
import assert from "node:assert/strict";
import { choiceCounts } from "../dist/choice-counts.js";
import { ruleGroup, blank, range } from "../dist/model.js";
import { bit, compileElement, distinct } from "../dist/rules.js";
import { generateMachine } from "../dist/formula.js";
import { Engine } from "../dist/engine.js";

function frequency(n, cells, d, count) {
  return {
    kind: "machine",
    cells,
    machine: generateMachine(
      {
        start: "0",
        next: `d!=${d}?s:s==${count}?-1:s+1`,
        accept: `s==${count}`,
      },
      n,
    ),
  };
}
const marker = (i, ...numbers) => ({ kind: "values", cells: [i], numbers });
function choice(n, alternatives) {
  const e = ruleGroup(
    "any",
    alternatives.map((a) => ruleGroup("all", a)),
  );
  const rules = compileElement(blank(n), e);
  assert.equal(rules.length, 1);
  return rules[0];
}
test("Selector-controlled count lists preserve every support under all partial domains", () => {
  const n = 4,
    cells = [0, 1, 2];
  const r = choice(n, [
    [marker(3, 1), frequency(n, cells, 1, 2), frequency(n, cells, 3, 1)],
    [frequency(n, cells, 2, 2), marker(3, 1, 3), frequency(n, cells, 1, 1)],
    [marker(3, 2), frequency(n, cells, 3, 3)],
  ]);
  const unit = distinct([0, 1], 4);
  const [fast] = choiceCounts(n, [r, unit]);
  assert.notEqual(fast, r);
  const answers = [];
  for (let i = 0; i < 256; i++) {
    const board = Uint16Array.from(range(4), (j) => 1 << ((i >> (2 * j)) & 3));
    if (r.filter(board.slice()) && unit.filter(board.slice())) answers.push(board);
    assert.equal(fast.filter(board.slice()), r.filter(board.slice()) && unit.filter(board.slice()));
  }
  assert.ok(answers.length > 0);
  const masks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  for (const a of masks)
    for (const b of masks)
      for (const c of masks)
        for (const d of masks) {
          const board = Uint16Array.of(a, b, c, d);
          const allowed = answers.filter((s) => s.every((m, i) => m & board[i]));
          const valid = fast.filter(board);
          if (allowed.length) assert.ok(valid);
          for (const s of allowed) assert(s.every((m, i) => m & board[i]));
        }
});
test("Wide count lists rule out selectors by house capacity without generating arrangements", () => {
  const n = 16,
    cells = range(16);
  const r = choice(n, [
    [marker(16, 1), frequency(n, cells, 16, 16)],
    [marker(16, 2), ...range(4).map((i) => frequency(n, cells, i + 1, 4))],
    [marker(16, 3), frequency(n, cells, 1, 5), frequency(n, cells, 2, 11)],
  ]);
  const filters = [r, ...range(4).map((i) => distinct(cells.slice(4 * i, 4 * i + 4), n))];
  const domains = new Uint16Array(17).fill(65535);
  const engine = new Engine({ uniformDigits: true, symbols: n, filters, domains });
  const b = engine.root.slice();
  assert.ok(engine.propagate(b));
  assert.equal(b[16], bit(2));
  assert(b.subarray(0, 16).every((m) => m === 15));
  assert.equal(engine.boundedSearch(2, 1, 100)?.capped, true);
  const [withoutHouses] = choiceCounts(n, [r]);
  domains[16] = 1;
  assert(withoutHouses.filter(domains));
  assert(domains.subarray(0, 16).every((m) => m === bit(16)));
});
test("Incomplete counts, different selectors and position scopes retain ordinary branch evaluation", () => {
  const a = frequency(4, [0, 1], 1, 2);
  for (const row of [
    [marker(3, 2), frequency(4, [0, 1], 2, 1)],
    [marker(4, 1), a],
    [marker(3, 2), frequency(4, [1, 0], 2, 2)],
    [marker(3, 2), frequency(4, [0, 1], 2, 1), frequency(4, [0, 1], 2, 1)],
    [a],
  ]) {
    const r = choice(4, [[marker(3, 1), a], row]);
    assert.equal(choiceCounts(4, [r])[0], r);
  }
});
