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
  if (stars) {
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
  if (stars) a[5] = (o.active ?? [1, 7, 8, 14]).map((i) => at(i) + ",1E");
  else a[0] = (o.active ?? tapaDark).map((i) => String(at(i)));
  return url + "&a=" + zip(JSON.stringify(o.answer ?? a));
}
import { penpaData, penpaLimit } from "../dist/penpa-data.js";
import { penpaLayout, penpaSettings } from "../dist/penpa-layout.js";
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
