import { deflateRawSync } from "node:zlib";
function zip(s) {
  return deflateRawSync(s).toString("base64");
}
function example(kind = "tapa", o = {}) {
  const n = o.n ?? 4,
    stars = kind === "stars";
  const extra = stars ? 1 : 0;
  const width = n + (o.left ?? 0),
    height = n + extra + (o.bottom ?? 0);
  const stride = width + 4,
    plane = stride * (height + 4);
  const origin = stride * (2 + extra) + 2 + (o.left ?? 0);
  const at = (i) => origin + (i % n) + Math.floor(i / n) * stride;
  const first = origin + plane - stride - 1;
  const vertex = (x, y) => first + x + y * stride;
  const ids = Array.from({ length: n * n }, (_, i) => at(i));
  if (o.holes) ids[0] = ids[1];
  const deltas = ids.map((id, j) => id - (j ? ids[j - 1] : 0));
  const numbers = {},
    symbols = {},
    edges = {},
    surface = {},
    hide = {};
  if (kind === "masyu") {
    symbols[at(0)] = [2, "circle_M", 1];
    symbols[at(1)] = [8, "circle_M", 1];
  } else if (kind === "slitherlink") {
    numbers[at(0)] = ["2", 1, "1"];
    numbers[at(n + 1)] = ["0", 1, "1"];
  } else if (kind === "lits") {
    // Two 4-by-2 rooms, plus a full exterior frame.
    for (let x = 0; x < n; x++) {
      for (const y of [0, 2, n]) edges[vertex(x, y) + "," + vertex(x + 1, y)] = 21;
      for (const y of [0, n]) edges[vertex(y, x) + "," + vertex(y, x + 1)] = 21;
    }
    for (let i = 0; i < (o.surface ?? 0); i++) surface[at(i)] = 5;
  } else if (stars) {
    const legend = origin - stride + n - 1;
    if (!o.unknown) {
      numbers[3 * plane + legend - 1] = [String(o.count ?? 1), 1, "1"];
      symbols[legend] = [2, "star", 2];
    }
    for (let y = 1; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (o.open && x === 0 && y === 1) continue;
        edges[vertex(x, y) + "," + vertex(x + 1, y)] = 21;
      }
    if (o.ink) {
      edges[vertex(1, 0) + "," + vertex(1, 1)] = 80;
      surface[at(1)] = 3;
      hide[vertex(1, 1) + "," + vertex(2, 1)] = 1;
    }
  } else {
    numbers[at(0)] = [o.clue ?? "11", 1, "4"];
    numbers[at(6)] = ["51", 1, "4"];
  }
  const drawing = `{zN:${JSON.stringify(numbers)},zY:${JSON.stringify(symbols)},zS:${JSON.stringify(surface)},z4:${JSON.stringify(hide)},zE:${JSON.stringify(edges)},zL:{},z8:{z_:[]},zT:[]${o.more ?? ""}}`;
  const text = [
    `square,${width},${height},38,0,1,1,180,180,20,20,0,0,0,0,Title: ${o.title ?? "A%2C B"},Author: Test,,Try this%2Donce,OFF,false`,
    "[0,0,0,0]",
    "",
    drawing,
    "",
    JSON.stringify(deltas),
  ].join("\n");
  const url = "https://example.invalid/penpa/" + (o.query ? "?" : "#") + "m=solve&p=" + zip(text);
  if (o.omit) return url;
  const a = [[], [], [], [], [], []];
  if (kind === "masyu" || kind === "slitherlink") {
    const center = kind === "masyu";
    const point = center ? (x, y) => at(y * n + x) : vertex;
    const size = center ? n - 1 : n;
    for (let j = 0; j < size; j++)
      for (const edge of [0, size]) {
        a[center ? 1 : 2].push(
          `${point(j, edge)},${point(j + 1, edge)},1`,
          `${point(edge, j + 1)},${point(edge, j)},1`,
        );
      }
  } else if (stars) a[5] = (o.active ?? [1, 7, 8, 14]).map((i) => at(i) + ",1E");
  else
    a[0] = (o.active ?? (kind === "lits" ? [0, 1, 2, 4, 8, 9, 10, 11] : tapaDark)).map((i) => String(at(i)));
  return url + "&a=" + zip(JSON.stringify(o.answer ?? a));
}
import { penpaData, penpaLimit } from "../dist/penpa-data.js";
import { penpaLayout, penpaSettings } from "../dist/penpa-layout.js";
import { parseTapa } from "../dist/tapa.js";
import { penpaLoopKind, penpaLoop } from "../dist/penpa-loops.js";
import { checkGrid, publicGrid } from "../dist/custom-grid.js";
import { Engine } from "../dist/engine.js";
import { validate } from "../dist/model.js";
import { scl } from "../dist/scene.js";
import assert from "node:assert/strict";
import test from "node:test";
const tapaDark = [1, 2, 3, 4, 7, 8, 9, 11, 13, 14, 15];
async function convert(kind, options, stars) {
  const data = await penpaData(example(kind, options));
  return penpaLayout(data, stars);
}

test("Tapa links in queries and fragments recover order, white centers and a verified solution", async () => {
  for (const query of [true, false]) {
    const data = await penpaData(example("tapa", { query, left: 2, bottom: 1 }));
    assert.equal(data.instructions, "Try this\nonce");
    const { p, checked } = penpaLayout(data);
    assert(checked);
    assert.equal(p.title, "A, B");
    assert.equal(p.author, "Test");
    assert.equal(new Set(p.regions).size, 1);
    assert.equal(p.field.clues[6], 19);
    const r = new Engine(p).search(2);
    assert.equal(r.count, 1);
    assert.deepEqual(
      r.solution.flatMap((d, i) => (d === 1 ? [i] : [])),
      tapaDark,
    );
    const text = JSON.stringify(p);
    assert.doesNotMatch(text, /example.invalid|Try this|answer/i);
    assert.deepEqual(validate(JSON.parse(text)), p);
    assert(scl(p, r.solution));
  }
});

test("Star Battle respects the written quota, display layers and extra margins", async () => {
  for (const bottom of [0, 1]) {
    const { p, checked, ignored } = await convert("stars", { bottom, ink: true });
    assert(checked);
    assert.deepEqual(ignored, ["shading", "decorative lines", "frame overrides"]);
    assert.equal(p.field.count, 1);
    assert.deepEqual(
      p.regions,
      Array.from({ length: 16 }, (_, i) => i >> 2),
    );
    assert.equal(new Engine(p).search(10).count, 2);
  }
  for (const count of [1, 2, 3]) {
    const { p, checked } = await convert("stars", { n: 15, count, omit: true });
    assert.equal(checked, false);
    assert.equal(p.field.count, count);
  }
  const data = await penpaData(example("stars", { unknown: true }));
  assert.equal(penpaSettings(data).quota, undefined);
  assert.throws(() => penpaLayout(data), /Choose a star count/);
  assert(penpaLayout(data, 1).checked);
});

test("reject partial drawings, unsupported clues, inconsistent answers and oversized data", async () => {
  for (const [kind, options, message] of [
    ["tapa", { clue: "??" }, /Question-mark/],
    ["tapa", { clue: "44" }, /cannot fit/],
    ["tapa", { holes: true }, /complete square/],
    ["tapa", { active: [0] }, /fails these rules/],
    ["tapa", { more: ',zW:{"1,2":1}' }, /additional marks/],
    ["tapa", { answer: [[1], [], [], ["20"], [], []] }, /additional or unsupported/],
    ["stars", { open: true }, /ends inside|regions/],
    ["stars", { active: [0, 5, 10, 15] }, /fails these rules/],
    ["stars", { count: 2 }, /fails these rules/],
    ["stars", { active: [1, 1] }, /repeated cells/],
  ])
    await assert.rejects(convert(kind, options), message);
  await assert.rejects(penpaData("https://example.invalid/#p=" + zip("x".repeat(1100000))), /unpack/);
  await assert.rejects(penpaData("x".repeat(penpaLimit + 1)), /512 KB/);
  await assert.rejects(penpaData("https://example.invalid/"), /direct Penpa/);
  await assert.rejects(penpaData("javascript:bad#p=bad"), /direct Penpa/);
});

test("unlabeled room drawings can be interpreted explicitly without using the answer to choose a type", async () => {
  const data = await penpaData(example("lits", { surface: 8 }));
  assert.deepEqual(penpaSettings(data), { kind: "lits", roomsOnly: true });
  assert.deepEqual(penpaSettings({ ...data, answer: undefined }), penpaSettings(data));
  const { p, ignored, checked } = penpaLayout(data);
  assert(checked);
  assert.deepEqual(ignored, ["shading"]);
  assert.equal(p.field.kind, "lits");
  assert.deepEqual(
    p.field.areas,
    Array.from({ length: 16 }, (_, i) => i >> 3),
  );
  assert.equal(new Engine(p).search(100).count, 84);
  assert.throws(() => penpaLayout(data, 1, "stars"), /regions/);
  await assert.rejects(convert("lits", { surface: 1 }), /Partial room shading/);
  await assert.rejects(convert("lits", { active: [0, 1, 2, 4, 8, 12, 13, 14] }), /fails these rules/);
});

test("center and border loops use different origins and leave no solution segments in the document", async () => {
  for (const kind of ["masyu", "slitherlink"]) {
    for (const n of [4, 10, 16]) {
      const data = await penpaData(example(kind, { left: 2, bottom: 3, n }));
      assert.equal(penpaLoopKind(data), kind);
      const { p, checked, count } = penpaLoop(data);
      assert.ok(checked);
      assert.equal(count, 2);
      assert.equal(p.loops.only, kind === "masyu" ? "cells" : "borders");
      assert.deepEqual(p.loops.marks, []);
      assert.deepEqual(p.loops.intentions, []);
      assert.equal(p.title, "A, B · Test");
      if (kind === "masyu") assert.deepEqual(p.loops.pearls, { 0: "black", 1: "white" });
      else assert.deepEqual(p.loops.numbers, { 0: 2, 65: 0 });
      checkGrid(publicGrid(p));
      assert.equal(penpaLoop({ ...data, answer: undefined }).checked, false);
    }
  }
  for (const kind of ["tapa", "stars", "lits"])
    assert.equal(penpaLoopKind(await penpaData(example(kind))), undefined);
});
test("Penpa loop checks refuse the wrong layer, broken loops, repeated edges, invalid clues and hidden extras", async () => {
  for (const kind of ["masyu", "slitherlink"]) {
    const data = await penpaData(example(kind));
    const slot = kind === "masyu" ? 1 : 2;
    for (const change of [
      (a) => a[slot].pop(),
      (a) => a[slot].push(a[slot][0]),
      (a) => a[slot].push("1,2,1"),
      (a) => a[slot].push("bad"),
      (a) => a[3 - slot].push(...a[slot].splice(0)),
      (a) => a[0].push("18"),
    ]) {
      const answer = structuredClone(data.answer);
      change(answer);
      assert.throws(() => penpaLoop({ ...data, answer }));
    }
    const layer = slot === 1 ? "symbol" : "number";
    const q = structuredClone(data.q);
    q[layer][data.origin][0] = slot === 1 ? 8 : "3";
    assert.throws(() => penpaLoop({ ...data, q }), /one loop/);
    q[layer][data.origin][0] = slot === 1 ? 7 : "6";
    assert.throws(() => penpaLoop({ ...data, q, answer: undefined }));
    assert.throws(() => penpaLoop({ ...data, q: { ...data.q, line: { a: 3 } } }), /additional/);
  }
});

test("question marks need explicit positive-run interpretation before checking the supplied answer", async () => {
  const data = await penpaData(example("tapa", { clue: "?1" }));
  assert.throws(() => penpaLayout(data), /Confirm/);
  const result = penpaLayout(data, undefined, undefined, true);
  assert.ok(result.checked);
  assert.equal(result.p.field.clues[0], parseTapa("1?"));
  const invalid = await penpaData(example("tapa", { clue: "?" }));
  assert.throws(() => penpaLayout(invalid, undefined, undefined, true), /answer/);
});
