import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate, ruleGroup } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { bit, digits } from "../dist/rules.js";
import { outsideValues } from "../dist/outside-values.js";
import { hiddenSky } from "../dist/outside-house.js";
import { scene, scl } from "../dist/scene.js";
import { movesFor, startLogic } from "../dist/logic.js";

function firstHidden(ds) {
  return ds.find((d, i) => ds.slice(0, i).some((x) => x >= d));
}

test("fixed and playable heights preserve every supported digit, even when the tallest height repeats", () => {
  let seed = 66231;
  const random = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (const n of [4, 8, 16]) {
    const cells = [3, 2, 0, 1],
      variable = 4;
    for (const unique of [true, false]) {
      const rule = hiddenSky(cells, { output: variable }, unique);
      const fixed = range(n).map((i) => hiddenSky(cells, i + 1, unique));
      for (let t = 0; t < 480; t++) {
        const mask = () => bit(random(n) + 1) | bit(random(n) + 1) | bit(random(n) + 1);
        const input = Uint16Array.from([...cells, variable], mask);
        if (t % 5 === 0) input[variable] = bit(random(n) + 1);
        if (t % 11 === 0) input.fill(bit(n));
        const expected = new Uint16Array(5);
        function walk(ds) {
          if (ds.length === 4) {
            const target = firstHidden(ds);
            if (!target || !(input[variable] & bit(target))) return;
            expected[variable] |= bit(target);
            cells.forEach((i, j) => (expected[i] |= bit(ds[j])));
            return;
          }
          for (const d of digits(input[cells[ds.length]])) if (!unique || !ds.includes(d)) walk(ds.concat(d));
        }
        walk([]);
        const msg = JSON.stringify({ input, unique });
        const actual = input.slice();
        const ok = rule.filter(actual);
        if (!unique) assert.equal(ok, !!expected[0], msg);
        if (expected[0]) {
          assert(ok, msg);
          for (let i = 0; i < 5; i++) assert.equal(expected[i] & actual[i], expected[i], msg);
          if (!unique) assert.deepEqual(actual, expected, msg);
        }
        const targets = digits(input[variable]);
        if (targets.length === 1) {
          const direct = input.slice();
          assert.equal(fixed[targets[0] - 1].filter(direct), ok, msg);
          if (ok) assert.deepEqual(direct, actual, msg);
        }
      }
    }
  }
});

test("illustrated choices come from possible solutions and honor givens and intentions", () => {
  for (const kind of ["sky", "hiddenSky"])
    for (const n of [4, 6, 9, 16]) {
      const cells = range(n).toReversed(),
        p = blank(n);
      for (const mode of n === 16 ? ["blank"] : ["blank", "given", "intended"]) {
        if (mode === "given") p.givens[cells[0]] = 3;
        if (mode === "intended")
          p.intentions = [{ mode: "every", cells: [cells[1]], count: 0, layer: "digits", mask: bit(2) }];
        const e = { kind, cells };
        const batches = [];
        const result = outsideValues(p, e, -1, true, (r) => batches.push(r), true);
        if (mode === "blank") assert.equal(result.rows.length, n - Number(kind === "hiddenSky"));
        assert(result.rows.length);
        for (const batch of [...batches, result])
          for (const { view, value } of batch.rows) {
            assert.equal(view.length, n);
            assert.equal(new Set(view).size, n);
            if (mode !== "blank") assert.equal(view[0], 3);
            if (mode === "intended") assert.equal(view[1], 2);
            const seen = view.filter((d, i) => view.slice(0, i).every((x) => x < d));
            assert.equal(value, kind === "sky" ? seen.length : firstHidden(view));
            const q = structuredClone(p);
            q.elements.push({ ...e, value });
            cells.forEach((i, j) => (q.givens[i] = view[j]));
            assert(new Engine(validate(q)).search(1).count > 0);
          }
      }
    }
});
test("bars distinguish hidden heights in exports, and the first fall stays local to a choice", () => {
  const p = blank(4),
    cells = range(4);
  const hidden = { kind: "hiddenSky", cells, value: 2 };
  p.elements = [hidden];
  p.givens[0] = 4;
  const s = new Engine(validate(p)).trueCandidates(500);
  assert.equal(s.masks[1], bit(2));
  const m = movesFor(p, startLogic(p)).find((m) => m.title === "Hidden Skyscraper");
  assert.match(m.reason, /r1c1 is visible.*Only r1c2/i);
  assert.match(scl(p).metadata.rules, /first hidden/);
  assert.equal(scene(4, [hidden]).overlays[0].text, "|2|");
  p.givens[1] = 1;
  assert.equal(new Engine(p).search(1).count, 0);
  p.elements = [ruleGroup("any", [hidden, { kind: "sky", cells, value: 1 }])];
  assert(new Engine(validate(p)).search(1).count > 0);
});
