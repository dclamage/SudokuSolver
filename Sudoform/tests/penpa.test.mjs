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
  if (kind === "cave" || kind === "kuromasu") {
    for (let i = 1; i < n * n; i++)
      numbers[at(i)] = [String(2 * n - 1 - Number(i < n || i % n === 0)), kind === "kuromasu" ? 6 : 1, "1"];
  } else if (kind === "kurotto") {
    if (o.large) {
      symbols[at(0)] = [1, "circle_L", 2];
      numbers[at(0)] = ["15", 1, "10"];
    } else {
      if (!o.style) symbols[at(5)] = [1, "circle_L", 2];
      numbers[at(5)] = ["3", o.style ? 6 : 1, "1"];
      numbers[at(10)] = ["0", 6, "1"];
      numbers[at(3)] = ["", 6, "1"];
      if (!o.style) {
        symbols[at(10)] = [1, "circle_L", 2];
        symbols[at(7)] = [1, "circle_L", 2];
      }
    }
  } else if (kind === "nurikabe") {
    numbers[at(0)] = [o.large ? "15" : "3", 1, "1"];
    if (!o.large) numbers[at(2)] = ["3", 1, "1"];
  } else if (kind === "yajilin") {
    surface[at(6)] = 3;
    surface[at(9)] = 6;
    if (!o.plain) {
      symbols[at(6)] = [[0, 0, 1, 0, 0, 0, 0, 0], "arrow_fouredge_B", 2];
      numbers[at(6)] = ["1", 1, "1"];
      if (!o.blank) {
        symbols[at(9)] = [[0, 0, 0, 0, 0, 1, 0, 0], "arrow_fouredge_B", 2];
        numbers[at(9)] = ["1", 1, "1"];
      }
    }
    edges[vertex(2, 1) + "," + vertex(3, 1)] = 2;
    hide[vertex(2, 2) + "," + vertex(2, 3)] = 1;
  } else if (kind === "fill") {
    numbers[at(0)] = [o.small ? "2" : String(n * n - 1), 1, "1"];
    if (!o.ungiven) numbers[at(n * n - 1)] = ["1", 1, "1"];
  } else if (kind === "masyu") {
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
  if (kind === "fill") {
    const sizes = ids.slice(1, -1).map((i) => i + "," + (n * n - 1));
    if (o.ungiven) sizes.push(at(n * n - 1) + ",1");
    const borders = [
      vertex(n - 1, n) + "," + vertex(n - 1, n - 1) + ",1",
      vertex(n - 1, n - 1) + "," + vertex(n, n - 1) + ",1",
    ];
    return url + "&a=" + zip(JSON.stringify([sizes, borders]));
  }
  const a = [[], [], [], [], [], []];
  if (kind === "cave" || kind === "kuromasu") {
    a[0] = [String(at(0))];
    return url + "&a=" + zip(JSON.stringify(o.answer ?? a));
  }
  if (kind === "kurotto") {
    a[0] = (o.large ? ids.slice(1) : [at(0), at(1), at(4)]).map(String);
    return url + "&a=" + zip(JSON.stringify(o.answer ?? a));
  }
  if (kind === "nurikabe") {
    a[0] = (o.large ? [15] : [1, 3, 5, 7, 9, 11, 12, 13, 14, 15]).map((i) => String(at(i)));
    return url + "&a=" + zip(JSON.stringify(o.answer ?? a));
  }
  if (kind === "masyu" || kind === "slitherlink" || kind === "yajilin") {
    const center = kind !== "slitherlink";
    if (kind === "yajilin") a[0] = [String(at(5)), String(at(10))];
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
import { canBeFill, penpaFill } from "../dist/penpa-fill.js";
import { FillSearch } from "../dist/fill-search.js";
import { penpaData, penpaLimit } from "../dist/penpa-data.js";
import { penpaLayout, penpaSettings } from "../dist/penpa-layout.js";
import { penpaSky, hasSkyMargin } from "../dist/penpa-sky.js";
import { parseTapa } from "../dist/tapa.js";
import { grayOnly, penpaLoopKind, penpaLoop } from "../dist/penpa-loops.js";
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

function skyline(o = {}) {
  const n = o.n ?? 4,
    inset = o.inset ?? false;
  const width = n + 2,
    stride = n + 6,
    plane = stride * stride;
  const origin = 3 * stride + 3;
  const vertex = (x, y) => origin + plane - stride - 1 + x + y * stride;
  const active = inset ? n + 2 : n;
  const ids = Array.from(
    { length: active * active },
    (_, i) => (inset ? origin - stride - 1 : origin) + (i % active) + Math.floor(i / active) * stride,
  );
  const numbers = {},
    edges = {},
    hidden = {};
  const draw = (id, value) => {
    numbers[id] = [String(value), 1, "1"];
  };
  const key = (x, y) => ((x + y) % n) + 1;
  const a = [[], [], [], [], [], []];
  for (let i = 0; i < n; i++) {
    draw(origin - stride + i, n - i);
    draw(origin + n * stride + i, i ? 2 : 1);
    draw(origin + i * stride - 1, n - i);
    draw(origin + i * stride + n, i ? 2 : 1);
    for (let j = 0; j < n; j++) {
      const id = origin + i * stride + j;
      if (o.given && i === 0 && j === 0) draw(id, key(i, j));
      else a[4].push(id + "," + key(i, j));
    }
  }
  function border(m, layer, style) {
    for (let i = -m; i < n + m; i++)
      for (const j of [-m, n + m]) {
        layer[vertex(i, j) + "," + vertex(i + 1, j)] = style;
        layer[vertex(j, i + 1) + "," + vertex(j, i)] = style;
      }
  }
  if (o.frame || inset) border(0, edges, o.frame ?? 2);
  if (inset) {
    border(1, hidden, 1);
    for (let k = 0; k <= n; k++)
      for (const j of [-1, n]) {
        hidden[vertex(j, k) + "," + vertex(j + 1, k)] = 1;
        hidden[vertex(k, j) + "," + vertex(k, j + 1)] = 1;
      }
  }
  const deltas = ids.map((id, k) => id - (k ? ids[k - 1] : 0));
  const drawing = `{zN:${JSON.stringify(numbers)},zE:${JSON.stringify(edges)},z4:${JSON.stringify(hidden)}}`;
  const header = `square,${width},${width},38,0,1,1,180,180,20,20,0,0,0,0,Title: High rise,Author: Example,,Read carefully,OFF,false`;
  const p = [header, inset ? "[0,0,0,0]" : "[1,1,1,1]", "", drawing, "", JSON.stringify(deltas)].join("\n");
  return (
    "https://example.invalid/penpa/#m=solve&p=" + zip(p) + (o.omit ? "" : "&a=" + zip(JSON.stringify(a)))
  );
}
test("Skyscrapers imports every orientation, optional givens, plain and manually drawn margins", async () => {
  for (const options of [
    {},
    { frame: 21 },
    { n: 7, inset: true },
    { n: 5, frame: 2, given: true },
    { omit: true },
  ]) {
    const data = await penpaData(skyline(options));
    assert.equal(hasSkyMargin(data), true);
    const n = options.n ?? 4;
    const { p, checked } = penpaSky(data);
    assert.equal(checked, !options.omit);
    assert.equal(p.n, n);
    assert.deepEqual(p.houses, { rows: true, columns: true, regions: false });
    assert.equal(p.givens.filter(Boolean).length, options.given ? 1 : 0);
    assert.equal(p.elements.length, n * 4);
    const clues = new Map(p.elements.map((e) => [e.cells.join(), e.value]));
    const ids = Array.from({ length: n }, (_, i) => i);
    for (const ray of [ids.map((i) => i * n + 1), ids.map((i) => n + i)]) {
      assert.equal(clues.get(ray.join()), n - 1);
      assert.equal(clues.get(ray.reverse().join()), 2);
    }
    const q = validate(JSON.parse(JSON.stringify(p)));
    const result = new Engine(q).search(2, 1);
    assert.equal(result.count, 1);
    assert.equal(scl(q, result.solution).overlays.filter((o) => o.text).length, n * 4);
    assert.doesNotMatch(JSON.stringify(p), /Read carefully|answer|example.invalid/);
  }
  const star = await penpaData(example("stars"));
  star.q.symbol = {};
  assert.equal(hasSkyMargin(star), false);
  assert.equal(penpaLayout(star).p.field.kind, "stars");
  for (const kind of ["stars", "lits", "tapa", "masyu", "slitherlink"])
    assert.equal(hasSkyMargin(await penpaData(example(kind))), false);
});

test("Skyscrapers refuses a wrong clue, missing cells, duplicate keys and incomplete frames", async () => {
  const get = async () => penpaData(skyline({ inset: true }));
  for (const change of [
    (d) => d.answer[4].pop(),
    (d) => d.answer[4].push(d.answer[4][0]),
    (d) => (d.answer[4][0] = d.answer[4][0].replace(/,1$/, ",2")),
    (d) => d.answer[1].push("0,1"),
    (d) => delete d.q.lineE[Object.keys(d.q.lineE)[0]],
    (d) => delete d.q.deletelineE[Object.keys(d.q.deletelineE)[0]],
    (d) => (d.q.number[d.origin] = ["2", 1, "1"]),
    (d) => (d.q.number[d.origin + 1] = ["1", 1, "1"]),
    (d) => (d.q.number[d.origin + 1] = ["2", 1, "4"]),
    (d) => (d.q.number[d.origin + 1] = ["0", 1, "1"]),
    (d) => (d.q.number[d.origin + 1] = ["5", 1, "1"]),
    (d) => (d.q.surface = { [d.origin]: 3 }),
  ]) {
    const data = await get();
    change(data);
    assert.throws(() => penpaSky(data));
  }
});

test("Penpa Fillomino validates every size and internal separator without saving the key", async () => {
  for (const n of [4, 6, 12, 16]) {
    const d = await penpaData(example("fill", { left: 2, bottom: 1, n }));
    assert(canBeFill(d));
    assert.equal(hasSkyMargin(d), false);
    const { p, checked } = penpaFill(d);
    assert(checked);
    assert.equal(p.fill.max, n * n);
    assert.deepEqual(p.givens.filter(Boolean), [n * n - 1, 1]);
    assert.deepEqual(p.fill.borders, []);
    assert.deepEqual(p, validate(JSON.parse(JSON.stringify(p))));
    assert.equal(p.author, "Test");
    assert.equal(p.title, "A, B");
    const count = new FillSearch(p).search(2);
    assert.equal(count.count, 1);
    assert.equal(count.solution[1], n * n - 1);
    const open = penpaFill({ ...d, answer: undefined });
    assert(!open.checked);
    assert.deepEqual(open.p, p);
  }
  const d = await penpaData(example("fill", { n: 6, ungiven: true }));
  assert.equal(new FillSearch(penpaFill(d).p).search(100).count, 35);
  const q = await penpaData(example("fill", { small: true, omit: true }));
  assert(canBeFill(q));
  assert.equal(penpaLoopKind(q), "slitherlink");
  for (const kind of ["tapa", "stars", "masyu", "slitherlink", "lits"])
    assert(!canBeFill(await penpaData(example(kind))));
});
test("invalid size keys, partial boundaries and hidden drawing marks cannot silently change a Fillomino", async () => {
  const source = await penpaData(example("fill", { n: 6 }));
  const variant = (mutate) => {
    const d = { ...source, q: structuredClone(source.q), answer: structuredClone(source.answer) };
    mutate(d);
    return () => penpaFill(d);
  };
  assert.throws(
    variant((d) => d.answer[1].pop()),
    /boundaries/,
  );
  assert.throws(
    variant((d) => d.answer[1].push(d.answer[1][0])),
    /boundary/,
  );
  assert.throws(
    variant((d) => (d.answer[1][0] = "3,4,1")),
    /boundary/,
  );
  assert.throws(
    variant((d) => (d.answer[1][1] = d.answer[1][1].slice(0, -1) + "2")),
    /boundary/,
  );
  assert.throws(
    variant((d) => d.answer[0].pop()),
    /missing/,
  );
  assert.throws(
    variant((d) => d.answer[0].push(d.answer[0][0])),
    /repeats/,
  );
  assert.throws(
    variant((d) => d.answer[0].push(d.origin + ",1")),
    /given/,
  );
  assert.throws(
    variant((d) => (d.answer[0][0] = d.answer[0][0].replace(",35", ",2"))),
    /wrong size/,
  );
  assert.throws(
    variant((d) => d.answer.push([])),
    /boundaries/,
  );
  assert.throws(
    variant((d) => (d.q.number[d.origin][0] = "37")),
    /ordinary/,
  );
  assert.throws(
    variant((d) => (d.q.number[d.origin][0] = "0")),
    /ordinary/,
  );
  assert.throws(
    variant((d) => (d.q.number[d.origin - 1] = ["1", 1, "1"])),
    /inside/,
  );
  assert.throws(
    variant((d) => (d.q.surface[d.origin] = 1)),
    /additional marks/,
  );
});

test("Penpa Yajilin reads directions and blank gray cells independently of the solution", async () => {
  for (const o of [{ left: 2 }, { query: true, blank: true }, { plain: true }]) {
    const d = await penpaData(example("yajilin", o));
    assert.equal(grayOnly(d), !!o.plain);
    assert.equal(penpaLoopKind(d), o.plain ? undefined : "yajilin");
    if (o.plain) assert.throws(() => penpaLoop(d));
    const { p, checked, count, kind } = penpaLoop(d, !!o.plain);
    assert.equal(kind, "yajilin");
    assert.equal(count, 2);
    assert.ok(checked);
    assert.deepEqual(p.loops.yajilin, {
      arrows: {
        66: o.plain ? "block" : { direction: "left", count: 1 },
        129: o.blank || o.plain ? "block" : { direction: "up", count: 1 },
      },
      marks: {},
      intentions: {},
    });
    assert.deepEqual(p, penpaLoop({ ...d, answer: undefined }, !!o.plain).p);
    assert.deepEqual(p.loops.marks, []);
    assert.deepEqual(p.loops.intentions, []);
  }
});
test("Penpa Yajilin validates both answer layers and rejects ambiguous or extra clue marks", async () => {
  const d = await penpaData(example("yajilin"));
  for (const change of [
    (a) => a[0].pop(),
    (a) => a[1].pop(),
    (a) => a[0].push(a[0][0]),
    (a) => a[0].push(String(d.origin + 1)),
    (a) => a[2].push("x"),
    (a) => a[0].push(String(d.origin + d.stride + 2)),
    (a) => a[0].push("0"),
  ]) {
    const answer = structuredClone(d.answer);
    change(answer);
    assert.throws(() => penpaLoop({ ...d, answer }), /answer|outside|leaves/);
  }
  const arrow = d.origin + d.stride + 2;
  for (const change of [
    (q) => delete q.number[arrow],
    (q) => (q.number[arrow][0] = "2"),
    (q) => (q.number[d.origin] = ["0", 1, "1"]),
    (q) => (q.symbol[arrow][0][5] = 1),
    (q) => (q.symbol[arrow][0] = [1, 0, 0, 0, 0, 0, 0, 0]),
    (q) => (q.surface[d.origin] = 1),
    (q) => (q.lineE["1,3"] = 2),
    (q) => (q.line = { "0,1": 2 }),
  ]) {
    const q = structuredClone(d.q);
    change(q);
    assert.throws(() => penpaLoop({ ...d, q }));
  }
  for (const [position, direction] of [
    [1, "down"],
    [6, "right"],
  ]) {
    const q = structuredClone(d.q);
    const count = position === 1 ? 1 : 0;
    q.number[arrow][0] = String(count);
    q.symbol[arrow][0] = Array.from({ length: 8 }, (_, i) => +(i === position));
    assert.deepEqual(penpaLoop({ ...d, q }).p.loops.yajilin.arrows[66], { direction, count });
  }
});

import { penpaNurikabe } from "../dist/penpa-islands.js";
test("Nurikabe reads island sizes and validates the complete sea without saving answers", async () => {
  for (const o of [{}, { query: true, left: 2, bottom: 1, large: true }]) {
    const d = await penpaData(example("nurikabe", o));
    assert.ok(canBeFill(d));
    assert.throws(() => penpaFill(d));
    const { p, checked } = penpaNurikabe(d);
    assert.ok(checked);
    assert.deepEqual(p, penpaNurikabe({ ...d, answer: undefined }).p);
    assert.equal(p.field.kind, "nurikabe");
    assert.equal(p.field.digits, false);
    assert.deepEqual(p.field.clues.filter(Boolean), o.large ? [18] : [6, 6]);
    assert.ok(p.givens.every((v) => !v));
  }
});
test("Nurikabe rejects shaded clues, mis-sized islands, extra drawing layers and mixed answers", async () => {
  const d = await penpaData(example("nurikabe"));
  for (const change of [
    (a) => a[0].pop(),
    (a) => a[0].push(String(d.origin)),
    (a) => a[1].push("x"),
    (a) => a[0].push(a[0][0]),
  ]) {
    const answer = structuredClone(d.answer);
    change(answer);
    assert.throws(() => penpaNurikabe({ ...d, answer }));
  }
  assert.throws(() => penpaNurikabe({ ...d, q: { ...d.q, number: {} } }));
  assert.throws(() => penpaNurikabe({ ...d, q: { ...d.q, line: { x: 1 } } }));
  for (const kind of ["yajilin", "masyu", "slitherlink", "stars", "tapa", "lits"]) {
    const other = await penpaData(example(kind, { omit: true }));
    assert.throws(() => penpaNurikabe(other));
  }
});

import { hasKurottoCircles, penpaKurotto } from "../dist/penpa-islands.js";
test("Kurotto reads explicit circles, number styles, blank circles, zero and multi-digit counts", async () => {
  for (const o of [{}, { left: 1, query: true, large: true }, { style: true }]) {
    const d = await penpaData(example("kurotto", o));
    assert.ok(hasKurottoCircles(d));
    const { p, checked } = penpaKurotto(d);
    assert.ok(checked);
    assert.deepEqual(p, penpaKurotto({ ...d, answer: undefined }).p);
    assert.deepEqual(p.field.clues.filter(Boolean), o.large ? [20] : o.style ? [4, 8, 5] : [4, 8, 4, 5]);
  }
  for (const kind of ["masyu", "nurikabe", "yajilin", "slitherlink", "stars", "tapa", "fill", "lits"]) {
    const d = await penpaData(example(kind, { omit: true }));
    assert.equal(hasKurottoCircles(d), false);
    assert.throws(() => penpaKurotto(d));
  }
});
test("Kurotto must check each count and reject unknown decoration and corrupted keys", async () => {
  const d = await penpaData(example("kurotto"));
  const mark = d.origin + d.stride + 1;
  for (const change of [
    (q) => delete q.symbol[mark],
    (q) => (q.number[mark][0] = "2"),
    (q) => (q.symbol[mark][0] = 3),
    (q) => (q.number[mark][0] = "-1"),
    (q) => (q.number[mark][0] = "16"),
    (q) => (q.number[mark][0] = "01"),
    (q) => (q.symbol["0"] = [1, "circle_L", 2]),
    (q) => (q.surface[d.origin] = 1),
  ]) {
    const q = structuredClone(d.q);
    change(q);
    assert.throws(() => penpaKurotto({ ...d, q }));
  }
  d.answer[0].push(String(mark));
  assert.throws(() => penpaKurotto(d));
});

import { penpaSight, sightStyle } from "../dist/penpa-islands.js";
test("Plain and circled sight clues preserve style independently of genre or answer", async () => {
  for (const kind of ["cave", "kuromasu"]) {
    for (const o of [{}, { left: 1, query: true, n: 10 }]) {
      const d = await penpaData(example(kind, o));
      assert.equal(sightStyle(d), kind === "cave" ? 1 : 6);
      assert.equal(hasKurottoCircles(d), kind === "kuromasu");
      const { p, checked } = penpaSight(d, kind);
      assert.ok(checked);
      assert.equal(p.field.kind, kind);
      assert.equal(p.field.circled, kind === "kuromasu");
      assert.equal(p.field.clues[0], 0);
      assert.equal(p.field.clues[1], 2 * p.n + 1);
      assert.deepEqual(p, penpaSight({ ...d, answer: undefined }, kind).p);
      assert.equal(new Engine(p).search().count, 1);
      const changed = structuredClone(d.answer);
      changed[0] = [String(d.origin + 1)];
      assert.throws(() => penpaSight({ ...d, answer: changed }, kind));
    }
  }
});
test("Sight import rejects unsupported layers, mixed number styles and impossible counts", async () => {
  const d = await penpaData(example("cave"));
  const id = d.origin + 1;
  for (const bad of [
    ["0", 1, "1"],
    ["8", 1, "1"],
    ["3", 1, "4"],
    ["3", 6, "1"],
    ["?", 1, "1"],
  ]) {
    const q = { ...d.q, number: { ...d.q.number, [id]: bad } };
    assert.equal(sightStyle({ ...d, q }), undefined);
    assert.throws(() => penpaSight({ ...d, q }, "cave"));
  }
  assert.throws(() => penpaSight({ ...d, q: { ...d.q, line: { x: 1 } } }, "kuromasu"));
  assert.equal(sightStyle(await penpaData(example("kurotto", { style: true }))), undefined);
});

function arithmeticExample(opts = {}) {
  const n = 4,
    stride = n + 4,
    plane = stride * (n + 5),
    origin = 3 * stride + 2;
  const at = (i) => origin + (i % n) + Math.floor(i / n) * stride;
  const answer = [[], [], [], [], [], []];
  const ids = Array.from({ length: 16 }, (_, i) => at(i));
  const values = ids.map((_, i) => 1 + (((i % n) + Math.floor(i / n)) % n));
  answer[4] = ids.map((id, i) => id + "," + values[i]);
  const regions = [0, 0, 0, 1, 2, 2, 3, 1, 4, 4, 3, 5, 6, 6, 6, 5];
  const edges = {};
  for (let i = 0; i < 16; i++) {
    const v = plane + at(i);
    if (i % n !== 3 && regions[i] !== regions[i + 1]) edges[[v - stride, v]] = opts.style ?? 21;
    if (i < 12 && regions[i] !== regions[i + 4]) edges[[v - 1, v]] = opts.style ?? 21;
  }
  const small = {};
  for (const [i, label] of [
    [0, " 0 "],
    [3, "4÷"],
    [4, "1－"],
    [6, "4×"],
    [9, " 7+ "],
    [11, "?"],
  ])
    small[4 * (plane + at(i))] = [label, 1];
  const drawing = `{zE:${JSON.stringify(edges)},z1:${JSON.stringify(small)},zS:{"${at(8)}":3},zN:{"${origin - stride}":["1-4",1,"6"]}}`;
  const deltas = ids.map((id, i) => id - (ids[i - 1] ?? 0));
  const question = [
    `square,4,5,38,0,1,1,180,180,20,20,0,0,0,0,Title: Arithmetic,Author: Test,,Test,OFF,false`,
    "[0,0,0,0]",
    "",
    drawing,
    "",
    JSON.stringify(deltas),
  ].join("\n");
  return (
    "https://example.invalid/penpa/#m=solve&p=" +
    zip(question) +
    (opts.omit ? "" : "&a=" + zip(JSON.stringify(answer)))
  );
}

import { hasArithmeticCages, penpaTomTom } from "../dist/penpa-tomtom.js";
import { outsideValues as cageOptions } from "../dist/outside-values.js";
import { scene as cageDrawing, rulesText as cageRules } from "../dist/scene.js";
test("TomTom recognizes small results on a padded grid, including zero, ? and blank rooms", async () => {
  for (const style of [2, 21]) {
    const data = await penpaData(arithmeticExample({ style }));
    assert.equal(hasArithmeticCages(data), true);
    const { p, checked, notes, numeric } = penpaTomTom(data);
    assert.equal(checked, true);
    assert.equal(numeric, 5);
    assert.match(notes, /1 marked \?, 1 blank/);
    assert.match(notes, /Moved corner/);
    assert.equal(p.houses.regions, false);
    const copy = penpaTomTom(await penpaData(arithmeticExample({ style, omit: true })));
    assert.equal(copy.checked, false);
    assert.deepEqual(copy.p, p);
    assert.equal(p.elements.at(-1).kind, "shade");
    assert.equal(p.givens.some(Boolean), false);
    assert.deepEqual(
      cageDrawing(p.n, p.elements).cages.map((c) => c.value),
      ["0", "4÷", "1−", "4×", "7+", "?", ""],
    );
    assert.match(cageRules(p), /no arithmetic restriction/);
    assert.ok(scl(validate(JSON.parse(JSON.stringify(p)))));
    const answers = new Engine(p).search(288, 288);
    assert.ok(answers.count >= 1);
    const stripped = { ...p, elements: p.elements.slice(0, 5) };
    assert.deepEqual(
      answers.samples.map((s) => s.join()).sort(),
      new Engine(stripped)
        .search(288, 288)
        .samples.map((s) => s.join())
        .sort(),
    );
    for (const i of [5, 6]) {
      const options = cageOptions(p, p.elements[i], i);
      assert.equal(options.complete, true);
      assert.ok(options.rows.some((r) => r.value === (i === 5 ? 5 : 7)));
    }
  }
});
test("TomTom refuses malformed corner clues, hidden rules and incompatible answer keys", async () => {
  const data = await penpaData(arithmeticExample());
  const [first] = Object.keys(data.q.numberS);
  const change = (override) => penpaTomTom({ ...data, q: { ...data.q, ...override } });
  const add = (entry) => change({ numberS: { ...data.q.numberS, ...entry } });
  assert.throws(() => add({ [+first + 4]: ["1", 1] }), /share a cage/);
  assert.throws(() => add({ [+first + 2]: ["1", 1] }), /upper-left/);
  assert.throws(() => add({ [first]: ["7≠", 1] }), /integer/);
  assert.throws(() => add({ [first]: ["7+", 1] }), /disagrees/);
  assert.throws(() => change({ symbol: { 1: [1, "circle", 1] } }), /additional marks/);
  const answer = structuredClone(data.answer);
  answer[4][0] = data.origin + ",2";
  assert.throws(() => penpaTomTom({ ...data, answer }), /row and column/);
  answer[0] = ["1"];
  assert.throws(() => penpaTomTom({ ...data, answer }), /number layer/);
});
