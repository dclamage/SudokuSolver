import test from "node:test";
import assert from "node:assert/strict";
import { blank, groups, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { startLogic, movesFor } from "../dist/logic.js";
import { enterValue, emptyMarks } from "../dist/marks.js";
import { scl } from "../dist/scene.js";

const free = () => ({ ...blank(4), houses: { rows: false, columns: false, regions: false } });

test("only enabled houses create peers, including mark cleanup and logical masks", () => {
  for (let flags = 0; flags < 8; flags++) {
    const p = blank(4);
    p.houses = { rows: !!(flags & 1), columns: !!(flags & 2), regions: !!(flags & 4) };
    assert.equal(groups(validate(p)).length, 4 * Object.values(p.houses).filter(Boolean).length);
    p.notes = emptyMarks(p);
    p.notes.center.fill(15);
    enterValue(p, [0], "digit", 1, { clean: true, discard: true });
    const masks = startLogic(p).masks;
    const possible = new Engine(p).trueCandidates().masks;
    for (let i = 1; i < 16; i++) {
      const sees = (i < 4 && flags & 1) || (!(i % 4) && flags & 2) || (i % 4 < 2 && i < 8 && flags & 4);
      assert.equal(p.notes.center[i], sees ? 14 : 15);
      assert.equal(masks[i], sees ? 14 : 15);
      assert.equal(!!(possible[i] & 1), !sees);
    }
  }
  assert.throws(() => validate({ ...free(), houses: { rows: false } }));
});
test("free boards allow repeats and uneven areas, while region rules still see geometry", () => {
  const p = free();
  p.regions.fill(0);
  p.regions[2] = 1;
  p.givens.fill(2);
  p.givens[2] = p.givens[3] = 0;
  assert.equal(new Engine(p).search(16).count, 16);
  assert.deepEqual(movesFor(p, startLogic(p)), []);
  p.elements.push({ kind: "regionSum", cells: [0, 1, 2] });
  const result = new Engine(validate(p)).search(16);
  assert.equal(result.count, 4);
  assert.equal(result.solution[2], 4);
  const data = scl(p);
  assert.deepEqual(data.regions, []);
  assert.match(data.metadata.rules, /Repeats/);
  assert.ok(data.lines.length >= 3);
  p.houses.regions = true;
  assert.throws(() => new Engine(p), /region/);
});
test("outside and index clues on repeated digits do not silently restore uniqueness", () => {
  for (const [kind, expected] of [
    ["xsum", 4],
    ["sandwich", 4],
    ["sky", 2],
  ]) {
    const p = free();
    p.givens.fill(2);
    p.givens.splice(0, 4, ...(kind === "sandwich" ? [1, 2, 2, 4] : [2, 2, 4, 4]));
    p.elements = [{ kind, cells: [0, 1, 2, 3], value: expected }];
    assert.equal(new Engine(validate(p)).search().count, 1);
    p.elements[0].value++;
    assert.equal(new Engine(p).search().count, 0);
  }
  const p = free();
  p.givens.fill(1);
  p.elements = [{ kind: "rowIndex", cells: [0] }];
  assert.equal(new Engine(validate(p)).search().count, 1);
  p.givens[0] = 2;
  p.givens[4] = 2;
  assert.equal(new Engine(p).search().count, 0);
});
