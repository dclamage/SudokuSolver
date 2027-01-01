import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { blank, validate, range, symbol } from "../dist/model.js";
import { bit, low } from "../dist/rules.js";
import { selectedHouse, selectedMachine } from "../dist/selected-house.js";
import { compileMachine, machineRule } from "../dist/machine.js";
import { linkExample } from "../dist/link-presets.js";
import { testLinked } from "../dist/linked.js";
import { newField } from "../dist/fields.js";
import { emptyRoute } from "../dist/route.js";

// Enumerate all selected assignments directly. A skipped digit is free.
function oracle(n, b, selected, copies) {
  const k = b.length / 2,
    counts = Array(n).fill(0);
  const supported = new Uint16Array(b.length);
  function visit(i, missing) {
    if (i === k) return !missing;
    if (missing > k - i) return false;
    let found = false;
    if (b[i] & ~selected && visit(i + 1, missing)) {
      found = true;
      supported[i] |= b[i] & ~selected;
      supported[k + i] |= b[k + i];
    }
    if (b[i] & selected)
      for (let j = 0; j < n; j++) {
        if (!(b[k + i] & (1 << j)) || counts[j] === copies) continue;
        counts[j]++;
        if (visit(i + 1, missing - 1)) {
          found = true;
          supported[i] |= b[i] & selected;
          supported[k + i] |= 1 << j;
        }
        counts[j]--;
      }
    return found;
  }
  if (visit(0, n * copies)) return supported;
}

test("a flexible house preserves exactly the supported label and digit masks with one or two of each", () => {
  let seed = 72;
  const next = (m) => (seed = (seed * 16807) % 2147483647) % m;
  let feasible = 0,
    impossible = 0;
  for (const [n, copies] of [
    [2, 1],
    [3, 1],
    [4, 1],
    [5, 1],
    [2, 2],
    [3, 2],
    [4, 2],
  ]) {
    for (let extra = 0; extra <= 3; extra++) {
      const len = n * copies + extra;
      const selected = extra === 2 ? 5 : 2;
      const rule = selectedHouse(
        n,
        range(len),
        range(len).map((i) => i + len),
        selected,
        copies,
      );
      for (let j = 0; j < 400; j++) {
        const b = Uint16Array.from(range(len * 2), (i) => 1 + next(i < len ? 7 : (1 << n) - 1));
        const truth = oracle(n, b, selected, copies);
        assert.equal(rule.filter(b), !!truth);
        if (truth) {
          assert.deepEqual(b, truth);
          feasible++;
        } else impossible++;
      }
    }
  }
  assert(feasible > 1000 && impossible > 1000);
});

test("the skip state cannot alias the sixteenth digit", () => {
  const n = 16;
  const rule = selectedHouse(
    n,
    range(17),
    range(17).map((i) => i + 17),
    1,
  );
  const b = new Uint16Array(34).fill(1);
  b[15] = b[16] = 3;
  for (let i = 0; i < 15; i++) b[17 + i] = bit(i + 1);
  b[32] = 65535;
  b[33] = bit(15);
  assert(rule.filter(b));
  assert.deepEqual([b[15], b[16], b[32], b[33]], [1, 2, 32768, 16384]);
});

function program(n) {
  const k = 1 << n,
    any = "*";
  const states = range(k * 3).map((i) => ({ name: String(i), start: i === 0, accept: i === k - 1 }));
  const transitions = [];
  for (let i = 0; i < k; i++) {
    transitions.push(
      { from: i, to: i + k, on: "!2" },
      { from: i + k, to: i, on: any },
      { from: i, to: i + 2 * k, on: "2" },
    );
    for (let m = (k - 1) ^ i; m; m &= m - 1) {
      const d = low(m);
      transitions.push({ from: i + 2 * k, to: i | d, on: symbol(Math.log2(d) + 1) });
    }
  }
  return { states, transitions, examples: [], wide: true };
}

test("recognition of large paired machines checks every pair, including missing and conflicting transitions", () => {
  const n = 6,
    cells = range(18);
  const m = program(n);
  const compiled = compileMachine(m, n);
  assert(selectedMachine(compiled, n, cells));
  assert(!selectedMachine(compiled, n, cells.slice(1)));
  const rule = machineRule(m, n, cells);
  const b = new Uint16Array(18).fill(63);
  for (let j = 0; j < n; j++) {
    b[j * 2] = 2;
    b[j * 2 + 1] = 1 << j;
  }
  assert(rule.filter(b));
  assert.equal(b[16], 61);
  const corrupt = structuredClone(m);
  corrupt.transitions.push({ from: (1 << n) * 2 + 1, to: 1, on: "1" });
  assert(!selectedMachine(compileMachine(corrupt, n), n, cells));
  corrupt.transitions.at(-1).from = (1 << n) * 2;
  corrupt.transitions.at(-1).to = 3;
  assert(!selectedMachine(compileMachine(corrupt, n), n, cells));
  corrupt.transitions.pop();
  corrupt.states[33].accept = true;
  assert(!selectedMachine(compileMachine(corrupt, n), n, cells));
});

test("a Star Battle hybrid has exactly the independently selected answers and candidate counts", () => {
  const p = blank(4);
  p.field = newField(4, "stars", true);
  const all = new Engine(p).search(1000, 1000);
  assert.equal(all.count, 576);
  const expected = all.samples.filter(
    (a) => new Set(a.slice(0, 16).filter((_, i) => a[i + 16] === 1)).size === 4,
  );
  assert.equal(expected.length, 48);
  const e = linkExample("occupiedSet", p).rule;
  p.elements.push(e);
  const engine = new Engine(validate(p));
  const result = engine.search(1000, 1000);
  assert.deepEqual(result.samples.map(String).sort(), expected.map(String).sort());
  const { frequency } = engine.trueCandidates(100);
  for (let i = 0; i < 32; i++)
    for (let j = 1; j <= 4; j++)
      assert.equal(frequency[16 * i + j - 1], expected.filter((a) => a[i] === j).length);
  const counts = new Engine(p, undefined, ["layout"]).search(10);
  assert.equal(counts.count, 2);
});

test("linked selected sets work on shade, visit and digit inputs with actionable validation", () => {
  const p = blank(9);
  p.field = newField(9, "stars", true);
  const { rule, sample } = linkExample("occupiedSet", p);
  assert.equal(rule.linked.checks, "everyDigit(B,A,1) == 2");
  assert(testLinked(p, rule, sample.join(" ")).valid);
  assert(!testLinked(p, rule, sample[0] + " 2" + sample[1].slice(1)).valid);
  const q = blank(4);
  q.route = emptyRoute(4, "loop", true);
  const local = linkExample("visitSet", q, [0, 4, 5, 9, 10]).rule;
  assert(testLinked(q, local, "11211 12134").valid);
  assert(!testLinked(q, local, "11211 12324").valid);
  local.linked.checks = "everyDigit(B,A,2)";
  assert(testLinked(q, local, "22122 12134").valid);
  for (const [expr, message] of [
    ["everyDigit(B,A,3)", /1 to 2/],
    ["everyDigit(A,B,1)", /digit input/],
    ["everyDigit(B,A,1) == 2", /at least 8/],
    ["everyDigit(B,A,1) == 0", /positive/],
    ["everyDigit(B,C,1)", /input C/],
  ]) {
    local.linked.checks = expr;
    assert.throws(() => validate({ ...q, elements: [local] }), message);
  }
  local.linked.checks = "everyDigit(B,A,1,3)";
  local.linked.inputs[0].read = "digit";
  local.cells.push(1, 2, 3, 6, 7);
  local.linked.inputs[0].indices = [5, 6, 7, 8, 9];
  assert(testLinked(q, local, "13132 41233").valid);
  local.linked.inputs[0].indices.pop();
  local.cells.pop();
  assert.throws(() => validate({ ...q, elements: [local] }), /same number/);
});

test("the linked stars example changes twelve answers to one", async () => {
  const { settingExamples } = await import("../dist/setting-examples.js");
  const p = settingExamples.find((e) => e.tool === "star-digits").make();
  const before = new Engine({ ...p, elements: [] }).search(20);
  assert.equal(before.count, 12);
  const after = new Engine(validate(p)).search(2);
  assert.equal(after.count, 1);
  assert.equal(after.solution.join(""), "12344321341221432122222112222212");
});
