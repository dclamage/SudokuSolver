import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { standalone, newField } from "../dist/fields.js";
import { blank, range, validate } from "../dist/model.js";
import { readRuns, streamStrip, missingRuns, pictureRuns, setRunPreset, runPreset } from "../dist/streams.js";
import { submittedShading } from "../dist/submitted-shading.js";
import { linePatterns } from "../dist/run-logic.js";
import { compareRuns } from "../dist/stream-survey.js";
import { canBeStreams, penpaStreams } from "../dist/penpa-streams.js";
import { scl } from "../dist/scene.js";

// Match a list of complete block lengths independently of the placement
// automaton. Explore every partition of runs at a wildcard.
function fits(s, bits) {
  if (!s) return true;
  const lengths = (bits.match(/1+/g) || []).map((group) => group.length);
  const clues = s === "0" ? [] : s.split(" ");
  function rec(i, k) {
    if (k === clues.length) return i === lengths.length;
    if (clues[k] === "*") return rec(i, k + 1) || (i < lengths.length && rec(i + 1, k));
    return i < lengths.length && (clues[k] === "?" || +clues[k] === lengths[i]) && rec(i + 1, k + 1);
  }
  return rec(0, 0);
}
test("run propagation retains exactly both colors with witnesses, including omitted star groups", () => {
  for (const [n, clues] of [
    [
      6,
      [
        "",
        "0",
        "*",
        "?",
        "2",
        "* ?",
        "? *",
        "* * 1",
        "? 1",
        "1 * 2",
        "* 1 *",
        "? * ?",
        "? ? ?",
        "* 1 * ? * 2 *",
      ],
    ],
    [16, ["* 12 *", "16", "* ? * 1 * ? * 1 * 1 * 1 * 2 * 1 *"]],
  ]) {
    const cells = range(n);
    for (const clue of clues) {
      const rule = streamStrip(cells, clue);
      const words = range(1 << n).filter((w) =>
        fits(clue, w.toString(2).padStart(n, "0").split("").reverse().join("")),
      );
      for (let mask = 0; mask < (n === 6 ? 729 : 5); mask++) {
        const b = Uint16Array.from(cells, (i) => 3 - (Math.floor(mask / 3 ** i) % 3));
        const valid = words.filter((w) => cells.every((i) => b[i] & ((w >> i) & 1 ? 1 : 2)));
        const proof = linePatterns(
          clue,
          Array.from(b, (m) => (m === 3 ? 0 : m)),
        );
        assert.equal(proof.count, valid.length, clue);
        assert.equal(new Set(proof.patterns).size, Math.min(valid.length, 6));
        assert.ok(proof.patterns.every((word) => valid.includes(word)));
        assert.equal(rule.filter(b), !!valid.length, clue);
        if (valid.length) assert.deepEqual([...proof.support], [...b]);
        if (valid.length)
          for (const i of cells)
            assert.equal(
              b[i],
              valid.reduce((x, w) => x | ((w >> i) & 1 ? 1 : 2), 0),
              clue,
            );
      }
    }
  }
});
const cells = range(16);
function connected(m) {
  const start = cells.find((i) => (1 << i) & m);
  if (start === undefined) return false;
  const seen = new Set([start]);
  for (const i of seen)
    for (const j of cells)
      if ((1 << j) & m && Math.abs((i % 4) - (j % 4)) + Math.abs((i >> 2) - (j >> 2)) === 1) seen.add(j);
  return seen.size === cells.filter((i) => (1 << i) & m).length;
}
const valid = range(65536).filter(
  (m) => ![0, 1, 2, 4, 5, 6, 8, 9, 10].some((i) => ((m >> i) & 51) === 51) && connected(m),
);
function matches(m, runs) {
  return runs.every((s, j) =>
    fits(
      s,
      range(4)
        .map((i) => (m >> (j < 4 ? 4 * j + i : 4 * i + j - 4)) & 1)
        .join(""),
    ),
  );
}
test("Run layouts independently choose connectivity, forbidden squares and an empty picture", () => {
  const p = standalone("nonogram", 4),
    f = p.field;
  assert.equal(runPreset(f), "nonogram");
  assert.equal(new Engine(p).rules.length, 0);
  f.runs = ["1 1", "", "?", "*", "", "1", "*", ""];
  f.clues[5] = 2;
  const square = (m) => [0, 1, 2, 4, 5, 6, 8, 9, 10].some((i) => ((m >> i) & 51) === 51);
  const answers = range(65536)
    .filter((m) => !(m & 32) && matches(m, f.runs))
    .map((m) => ({
      m,
      joins: +connected(m) + 2 * connected(m ^ 65535),
      blocks: +square(m) + 2 * square(m ^ 65535),
    }));
  for (const join of range(4))
    for (const block of range(4)) {
      f.connected = join;
      f.noSquare = block;
      const valid = answers.filter((a) => (a.joins & join) === join && !(a.blocks & block));
      const engine = new Engine(validate(p));
      const r = engine.search(65536, 65536);
      const bits = (a) => cells.reduce((m, i) => m | (a[i] === 1 ? 1 << i : 0), 0);
      assert.deepEqual(r.samples.map(bits).sort(), valid.map((v) => v.m).sort());
    }
  for (const bad of [-1, 4, 0.5, null, "1"]) {
    f.connected = bad;
    assert.throws(() => validate(p), /color rule/);
  }
  setRunPreset(f, "streams");
  assert.equal(runPreset(f), "streams");
  assert.equal(f.allowEmpty, false);
});
test("Drawing changes only run clues, so a second picture stays possible and editable", () => {
  const p = standalone("nonogram", 4),
    f = p.field;
  f.clues[0] = 1;
  const pixels = cells.map((i) => (i === 0 ? 1 : 2));
  pictureRuns(4, f, pixels);
  assert.ok(!f.clues.some(Boolean));
  pixels[15] = 1;
  pictureRuns(4, f, pixels, 15);
  assert.deepEqual(f.runs, ["1", "0", "0", "1", "1", "0", "0", "1"]);
  const engine = new Engine(p);
  assert.equal(engine.search(10).count, 2);
  const tc = engine.trueCandidates(3);
  for (const i of cells) {
    const dark = +[0, 3, 12, 15].includes(i);
    assert.equal(tc.frequency[16 * i], dark);
    assert.equal(tc.frequency[16 * i + 1], 2 - dark);
  }
  assert.equal(submittedShading(p), undefined);
  f.runs[0] = "0";
  assert.equal(new Engine(p).search(1).count, 0);
  const { choices, pending } = compareRuns(p, 0, 5, true);
  assert.equal(pending, 0);
  assert.ok(!choices.some((c) => /[?*]/.test(c.clue)));
  assert.equal(choices.find((c) => c.clue === "1").count, 2);
  f.runs.fill("0");
  assert.equal(submittedShading(p).shadingComplete, true);
  f.allowEmpty = false;
  assert.equal(new Engine(p).search(1).count, 0);
  assert.equal(submittedShading(p), undefined);
});
test("Picture clues constrain hybrid digits through the same allowed-digit rules", () => {
  const p = blank(4),
    f = (p.field = newField(4, "streams", true));
  setRunPreset(f, "nonogram");
  f.allowed = [1, 3];
  pictureRuns(
    4,
    f,
    cells.map((i) => (i < 2 ? 1 : 2)),
  );
  const whole = new Engine(validate(p)).search(1000, 1000);
  assert.equal(whole.count, 48);
  for (const a of whole.samples) {
    assert.ok([1, 3].includes(a[0]) && [1, 3].includes(a[1]));
    assert.deepEqual(
      a.slice(16),
      cells.map((i) => (i < 2 ? 1 : 2)),
    );
  }
  p.givens[0] = 2;
  assert.equal(new Engine(p).search(1).count, 0);
});
test("Cross the Streams whole answers and true candidates agree with brute force", () => {
  for (const first of ["*", "0", "1 *", "? 1", "4"]) {
    const p = standalone("streams", 4);
    p.field.runs = [first, "", "* ?", "*", "?", "* 1 *", "", "? *"];
    const answers = valid.filter((m) => matches(m, p.field.runs));
    const engine = new Engine(validate(p));
    const r = engine.search(65536, 65536);
    assert.equal(r.count, answers.length);
    const bits = (a) => cells.reduce((m, i) => m | (a[i] === 1 ? 1 << i : 0), 0);
    assert.deepEqual(r.samples.map(bits).sort(), answers.sort());
    if (!answers.length) continue;
    const tc = engine.trueCandidates(3);
    for (const i of cells)
      for (const k of [0, 1])
        assert.equal(
          tc.frequency[i * 16 + k],
          Math.min(3, answers.filter((m) => !!(m & (1 << i)) === (k === 0)).length),
        );
  }
});
test("replacing an impossible line restores answers including alternatives absent from the current layout", () => {
  const p = standalone("streams", 4);
  p.field.runs = ["4", "?", "1", "?", "", "*", "*", ""];
  p.field.clues[0] = 2;
  assert.equal(new Engine(p).search(1).count, 0);
  for (const cap of [1, 2000]) {
    const { choices, pending } = compareRuns(p, 0, cap, true);
    assert.equal(pending, 0);
    assert.ok(choices.some((c) => c.count > 0));
    for (const row of choices) {
      const runs = [row.clue, ...p.field.runs.slice(1)];
      const count = valid.filter((m) => !(m & 1) && matches(m, runs)).length;
      assert.deepEqual([row.count, row.capped], [Math.min(cap, count), count > cap]);
    }
    assert.equal(p.field.runs[0], "4");
  }
  assert.throws(() => compareRuns(p, 9, 4));
  assert.throws(() => compareRuns(p, 0, 0));
});
test("sample clues preserve wildcard choices, use the shading layer, and export above and left", () => {
  const p = blank(4),
    f = (p.field = newField(4, "streams", true));
  f.allowed = [1, 2, 3];
  f.runs[0] = "*";
  f.runs[4] = "?";
  const answer = new Engine(validate(p)).search(1, 1).solution;
  f.runs = missingRuns(4, f, answer);
  assert.equal(f.runs[0], "*");
  assert.equal(f.runs[4], "?");
  assert.ok(f.runs.every(Boolean));
  assert.ok(
    matches(
      cells.reduce((m, i) => m | (answer[i + 16] === 1 ? 1 << i : 0), 0),
      f.runs,
    ),
  );
  const { overlays } = scl(p);
  assert.ok(overlays.some((o) => o.text === "?" && o.center[0] < 0));
  assert.ok(overlays.some((o) => o.text === "*" && o.center[1] < 0));
  assert.equal(readRuns("  ? , 2 ", 4), "? 2");
  for (const bad of ["0 1", "4 ?", "? ? ?", "-1", "?  1", "<img>", "1*", "01", null]) {
    f.runs[0] = bad;
    assert.throws(() => validate(p));
  }
});
test("Penpa margin runs are read far to near without consulting an embedded answer", () => {
  const d = {
    n: 4,
    stride: 10,
    origin: 44,
    plane: 100,
    title: "Example",
    author: "",
    q: {
      number: { 42: ["1", 1, "1"], 43: ["*", 1, "1"], 34: ["?", 1, "1"], 24: ["*", 1, "1"] },
      lineE: { "102,103": 80 },
    },
    cell: (i) => +i - 44,
  };
  assert.ok(canBeStreams(d));
  const { p, formatting, checked } = penpaStreams(d);
  assert.equal(checked, false);
  assert.ok(formatting);
  assert.equal(p.field.runs[0], "1 *");
  assert.equal(p.field.runs[4], "* ?");
  d.answer = [["44"], [], [], [], [], []];
  assert.ok(penpaStreams(d).checked);
  assert.deepEqual(penpaStreams(d).p, p);
  d.answer[0].push("45");
  assert.throws(() => penpaStreams(d), /fails/);
  delete d.answer;
  d.q.lineE["102,103"] = 21;
  assert.throws(() => penpaStreams(d), /strokes/);
  delete d.q.lineE;
  delete d.q.number[43];
  assert.throws(() => penpaStreams(d), /contiguous/);
  d.q.number = { 43: ["3", 1, "1"] };
  assert.equal(canBeStreams(d), false);
});

test("an optional run beside a full-length clue needs no room, replacing it may need more", () => {
  const p = standalone("streams", 4);
  p.field.runs[0] = "* 4";
  const { choices } = compareRuns(p, 0, 1, true);
  assert.ok(choices.some((o) => o.clue === "* 4" && o.count));
  assert.ok(!choices.some((o) => o.clue === "? 4"));
});
