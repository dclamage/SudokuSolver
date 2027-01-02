import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate, range } from "../dist/model.js";
import { compress, padExport, scl, visibleCells, padUrl } from "../dist/scene.js";
import { cornerSafe, reachableLights, shownCells } from "../dist/fog.js";
import { startLogic, applyMove, movesFor, revealedBy } from "../dist/logic.js";
import { exteriorCell, spot } from "../dist/exterior.js";
import { board } from "../dist/board.js";

const answer = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
const target = spot(4, -1, 0);
function setup() {
  const p = blank(4);
  p.perimeterFog = true;
  p.elements = [
    { kind: "light", cells: [0, 1] },
    { kind: "reveal", cells: [0, 1, 4, 9, target], triggers: 2 },
  ];
  return validate(p);
}
test("the player link and JSON share one export, including a deliberate clues-only choice", () => {
  const p = blank(4);
  const clues = padExport(p);
  const verified = padExport(p, answer);
  assert.equal(clues.data.metadata.solution, undefined);
  assert.equal(verified.data.metadata.solution, answer.join(""));
  assert.notEqual(verified.url, clues.url);
  assert.throws(() => padExport(setup()), /unique solution/);
  const framed = padExport(setup(), answer);
  for (const { data, url } of [clues, verified, framed]) {
    assert.equal(decodeURIComponent(new URL(url).pathname), "/scl" + compress(JSON.stringify(data)));
  }
});
test("All triggers must be right at once, including on logical paths", () => {
  const p = setup();
  assert.deepEqual([...visibleCells(p, [1, 3], answer)], [0, 1]);
  assert.deepEqual([...visibleCells(p, [1, 2], answer)], [0, 1, 4, 9, target]);
  const a = { place: [0, 1], remove: [] },
    b = { place: [1, 2], remove: [] };
  const s = startLogic(p);
  assert.deepEqual(revealedBy(p, s, a), []);
  assert.deepEqual(revealedBy(p, applyMove(p, s, a), b), [4, 9, target]);
  assert.deepEqual(revealedBy(p, startLogic(p, [1], answer), b), [4, 9, target]);
  assert.deepEqual(revealedBy(p, startLogic(p, [2], answer), b), []);
  assert.equal(applyMove(p, applyMove(p, s, b), a).values.length, 16);
  p.elements.push({ kind: "reveal", cells: [4, 5] });
  assert.deepEqual(
    reachableLights(p).map((l) => l.size),
    [2, 5, 6],
  );
  p.givens[4] = 3;
  assert.deepEqual(
    reachableLights(p).map((l) => l.size),
    [2, 5],
  );
});

test("A covered outside clue is withheld from the logical solver even with its full ray lit", () => {
  const p = setup();
  p.elements[0].cells = range(16);
  p.elements.push({ kind: "sky", cells: [0, 4, 8, 12], value: 1 });
  const s = startLogic(p);
  assert.equal(movesFor(p, s).length, 0);
  const open = { ...s, visible: [...s.visible, target] };
  assert.ok(movesFor(p, open).length);
  p.elements.pop();
  p.exterior = { cells: [{ ...exteriorCell(4, target, "free"), value: 3 }], paths: [] };
  assert.equal(startLogic(validate(p)).values[target], 0);
  const a = applyMove(p, startLogic(p), { place: [0, 1], remove: [] });
  const b = applyMove(p, a, { place: [1, 2], remove: [] });
  assert.equal(b.values[target], 3);
  assert.equal(b.masks[target], 4);
});

test("Neighborhoods reach outside clues and entries outside never light cells", () => {
  const p = setup();
  p.elements.pop();
  const lit = shownCells(p, (i) => i === 0);
  assert.equal(lit.size, 9);
  assert.ok(lit.has(spot(4, -1, -1)));
  assert.equal(shownCells(p, (i) => i === target).size, 2);
  const effects = scl(p, answer).triggereffect;
  assert.equal(effects.length, 16);
  assert.ok(effects.every(({ trigger }) => /^r[2-5]c[2-5]$/.test(trigger.cell)));
  assert.ok(effects[0].effect.cells.includes("r1c1"));
  const art = board(p, { selected: [], hidden: new Set(), visible: lit });
  assert.match(art, /x="4" y="-1".*?#b3b3c8/);
});

test("Padding shifts artwork, clues, regions and light masks together and preserves only enabled houses", () => {
  const p = setup();
  p.elements.push({ kind: "killer", cells: [0, 1], value: 3 }, { kind: "arrow", cells: [8, 9] });
  const d = scl(p, answer);
  assert.equal(d.metadata.norowcol, true);
  assert.equal(d.metadata.solution, "???????1234??3412??2143??4321???????");
  assert.equal(d.cells.length, 6);
  assert.deepEqual(d.cages[0].cells, [
    [1, 1],
    [1, 2],
  ]);
  assert.deepEqual(d.regions[0], [
    [1, 1],
    [1, 2],
    [2, 1],
    [2, 2],
  ]);
  assert.equal(d.cages.filter((c) => c.hidden && c.type === "rowcol").length, 8);
  assert.deepEqual(d.arrows[0].wayPoints.at(-1), [3.5, 2.5]);
  assert.equal(d.triggereffect[0].effect.cells, "r3c2r4c3r1c2");
  assert.ok(padUrl(p, answer).endsWith("?setting-nogrid=1"));
  const q = blank(4);
  q.houses = { rows: true, columns: false, regions: false };
  const custom = scl(q);
  assert.equal(custom.cages.length, 4);
  assert.ok(custom.cages.every((c) => c.hidden && c.cells.every(([r]) => r === c.cells[0][0])));
});

test("Diagonal caps split at every internal grid corner in either direction with one final head", () => {
  const path = {
    color: "#cc2244",
    thickness: 12,
    headLength: 0.2,
    wayPoints: [
      [3.5, 0.5],
      [0.5, 3.5],
      [0.5, 0.5],
    ],
  };
  const parts = cornerSafe(path);
  assert.equal(parts.length, 4);
  assert.ok(parts.slice(0, 3).every((p) => !p.headLength));
  assert.equal(parts.at(-1).headLength, 0.2);
  assert.deepEqual(parts[0].wayPoints[0], path.wayPoints[0]);
  assert.deepEqual(parts.at(-1).wayPoints.at(-1), path.wayPoints.at(-1));
  assert.equal(
    cornerSafe({
      ...path,
      wayPoints: [
        [0.5, 0.5],
        [0.5, 3.5],
      ],
    }).length,
    1,
  );
  const p = setup();
  p.elements.push({ kind: "arrow", cells: [4, 9, 14] });
  assert.equal(scl(p, answer).arrows.length, 1);
  assert.equal(scl(p, answer).lines.filter((l) => !l.target).length, 2);
  p.trimFog = false;
  assert.equal(scl(p, answer).lines.filter((l) => !l.target).length, 0);
});

test("Invalid perimeter and trigger bindings fail before compilation", () => {
  const p = setup();
  assert.throws(() => validate({ ...p, perimeterFog: false }));
  for (const triggers of [0, -1, 0.5, 5, 20])
    assert.throws(() => validate({ ...p, elements: [{ ...p.elements[1], triggers }] }));
  assert.throws(() => validate({ ...p, elements: [{ kind: "reveal", cells: [target, 0] }] }));
  assert.throws(() => validate({ ...p, elements: [{ kind: "light", cells: [0], triggers: 1 }] }));
});
