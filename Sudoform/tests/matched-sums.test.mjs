import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate, ruleGroup } from "../dist/model.js";
import { compileElement } from "../dist/rules.js";
import { Engine } from "../dist/engine.js";
import { arrowSample, resizeArrows } from "../dist/broken-inputs.js";
import { linkedClue, linkExample } from "../dist/link-presets.js";
import { bindInputs, brokenRule, resolveInputs, testLinked, valueCheck } from "../dist/linked.js";
import { scene, scl } from "../dist/scene.js";

const arrow = (paths) =>
  linkedClue(
    "Broken arrows",
    brokenRule,
    paths,
    valueCheck(paths.length, "matchSums"),
    "",
    paths.map((_, i) => (i ? "arrow" : "ring")),
  );
const key = (digits) => digits.toSorted((a, b) => a - b).join(",");
function accepts([circles, ...shafts], digits) {
  return (
    key(circles.map((i) => digits[i])) ===
    key(shafts.map((path) => path.reduce((sum, i) => sum + digits[i], 0)))
  );
}

test("compare a bag of circle values with sums, preserving multiplicities and partial samples", () => {
  const p = blank(9),
    e = arrow([
      [0, 1, 2],
      [3, 4],
      [5, 6],
      [7, 8, 9],
    ]);
  assert(testLinked(p, e, "544 13 22 212").valid);
  assert(!testLinked(p, e, "554 13 22 212").valid);
  assert(testLinked(p, e, "54. 13 22 21.").valid);
  assert(!testLinked(p, e, "544 13 22 229").valid);
  assert.match(arrowSample("544 13 22 212", 9), /D · 2 \+ 1 \+ 2 = 5/);
  assert.match(arrowSample("544 13 22 229", 9), /13 \(too high\)/);
  assert.match(arrowSample("AB 46 B", 16), /4 \+ 6 = A/);
  assert.equal(scene(p.n, [e]).arrows.length, 3);
  assert.equal(scl({ ...p, elements: [e] }).overlays.length, 3);
  assert.match(scl({ ...p, elements: [e] }).metadata.rules, /each loose arrow/);
  e.linked.inputs[1].shape = "none";
  assert.match(scl({ ...p, elements: [e] }).metadata.rules, /Arrow B · [rR]1[cC]4, [rR]1[cC]5/);
});

test("sum witnesses never multiply solutions, cross worker partitions or escape into candidates", () => {
  const p = blank(4),
    all = new Engine(p).search(300, 300).samples;
  for (const paths of [
    [
      [3, 8],
      [0, 1],
      [6, 7],
    ],
    [
      [3, 13],
      [0, 1],
      [0, 1],
    ],
    [[0, 5], [3], [6]],
    [
      [2, 4],
      [8, 9],
      [1, 7],
    ],
    [[3], [0, 6, 9]],
    [
      [6, 11],
      [1, 4],
      [2, 5],
    ],
  ]) {
    const e = arrow(paths);
    for (const extra of [null, { kind: "even", cells: [4] }]) {
      const q = validate({ ...p, elements: [extra ? ruleGroup("any", [extra, e]) : e] });
      const expected = all.filter((g) => accepts(paths, g) || (extra && g[4] % 2 === 0));
      const en = new Engine(q);
      assert.equal(en.root.length, 16);
      const got = en.search(300, 300);
      assert.deepEqual(got.samples.map(String).sort(), expected.map(String).sort());
      const frequencies = en.trueCandidates(7).frequency;
      assert.equal(frequencies.length, 16 * 16);
      for (let i = 0; i < 16; i++)
        for (let d = 1; d <= 4; d++) {
          const count = expected.filter((a) => a[i] === d).length;
          assert.equal(frequencies[i * 16 + d - 1], Math.min(count, 7));
        }
      const seen = en.partition(5).flatMap((b) => {
        assert.equal(b.length, 16);
        return en.search(300, 300, b).samples.map(String);
      });
      assert.deepEqual(seen.sort(), expected.map(String).sort());
      assert.equal(en.visitAnswers(300, (a) => assert.equal(a.length, 16)).count, expected.length);
    }
  }
});

test("local tests use scratch sums, including small cell indices and additional conditions", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  const e = arrow([
    [0, 1],
    [2, 3],
    [4, 5],
  ]);
  e.linked.checks += "\nunique(A)";
  assert(testLinked(p, e, "43 12 22").valid);
  assert(!testLinked(p, e, "33 12 21").valid);
  const b = Uint16Array.from(range(16), () => 15);
  for (const [i, d] of [4, 3, 1, 2, 2].entries()) b[i] = 1 << (d - 1);
  assert(compileElement(p, e, true).every((r) => r.filter(b)));
  assert.equal(b[5], 2);
  assert.equal(b[6], 15);
});

test("editor resizing preserves drawn shafts, existing colors, and the circle list", () => {
  const p = blank(9),
    e = linkExample("broken", p).rule;
  const paths = resolveInputs(e);
  paths[0].push(22);
  resizeArrows(e.linked, paths);
  assert.equal(e.linked.checks, "matchSums(A,B,C,D)");
  assert.deepEqual(paths[3], []);
  assert.equal(e.linked.inputs[3].shape, "arrow");
  e.linked.inputs[2].color = "#123456";
  paths[0].splice(1, 2);
  resizeArrows(e.linked, paths);
  bindInputs(e, paths);
  assert.equal(paths.length, 3);
  assert.equal(e.linked.inputs[2].color, "#123456");
  assert.throws(() => validate({ ...p, elements: [e] }), /Choose 2 circles/);
  paths[0].push(13);
  bindInputs(e, paths);
  const art = scl(validate({ ...p, elements: [e] }));
  assert.equal(art.arrows[1].color, "#123456");
  assert.equal(art.arrows[1].wayPoints.length, 2);
});
