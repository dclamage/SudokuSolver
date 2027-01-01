import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dist/engine.js";
import { ambiguousLine, blank, ruleGroup, ruleFor, validate } from "../dist/model.js";
import { groupNotice, reduceGroup } from "../dist/branch-truth.js";
import { combinations } from "../dist/branch-analysis.js";

const grids = new Engine(blank(4)).search(300, 300).samples;
const rising = { kind: "thermo", cells: [0, 1] };
const odd = { kind: "odd", cells: [3] };
const yes = { kind: "regionSum", cells: [4, 5] };
const no = { ...yes, crossRegions: true };
function check(group, predicate) {
  const p = validate({ ...blank(4), elements: [group] });
  const before = structuredClone(p);
  const actual = new Engine(p).search(300, 300);
  assert.deepEqual(p, before);
  assert.deepEqual(new Set(actual.samples.map(String)), new Set(grids.filter(predicate).map(String)));
}

test("a constant subtree casts one vote under every count comparison", () => {
  const fixed = ruleGroup("any", [no, yes, rising]);
  const nested = ruleGroup("one", [yes, odd]);
  const impossible = ruleGroup("all", [odd, no]);
  const children = [fixed, nested, rising, impossible];
  const comparisons = {
    gt: (a, b) => a > b,
    ge: (a, b) => a >= b,
    lt: (a, b) => a < b,
    le: (a, b) => a <= b,
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
  };
  for (const [operator, compare] of Object.entries(comparisons)) {
    for (let threshold = 0; threshold <= 5; threshold++) {
      const e = ruleGroup("count", children);
      Object.assign(e.group, { operator, threshold });
      check(e, (a) => compare(1 + +(a[0] < a[1]) + +(a[3] % 2 === 0), threshold));
    }
  }
  check(ruleGroup("all", children), () => false);
  check(ruleGroup("any", children), () => true);
  check(ruleGroup("one", children), (a) => a[3] % 2 && a[0] > a[1]);
  check(ruleGroup("none", children), () => false);
});

test("a short ambiguous line explains the remaining choice and retains the original branch report", () => {
  const p = blank(4);
  const e = ambiguousLine([0, 1]);
  check(e, () => true);
  assert.match(groupNotice(p, e.group), /allows every answer/);
  e.group.join = "one";
  const notConsecutive = (a) => Math.abs(a[0] - a[1]) !== 1;
  check(e, notConsecutive);
  assert.match(groupNotice(p, e.group), /Renban must fail/);
  const rows = combinations({ ...p, elements: [e] }, 0, 300).combinations;
  assert.deepEqual(
    rows.map((r) => [r.mask, r.count]),
    [
      [1, grids.filter(notConsecutive).length],
      [2, 0],
    ],
  );
  e.group.children[0].crossRegions = true;
  check(e, (a) => !notConsecutive(a));
  assert.match(groupNotice(p, e.group), /Renban must pass/);
});

test("two region visits require equality only across a border, with house facts only when enabled", () => {
  const p = blank(4);
  for (const cells of [
    [1, 2],
    [4, 8],
  ]) {
    const g = ruleGroup("all", [{ kind: "regionSum", cells }]).group;
    assert.equal(reduceGroup(p, g, true), false);
    assert.equal(reduceGroup(p, g, false), g);
    const free = { ...p, houses: { rows: false, columns: false, regions: false } };
    assert.equal(reduceGroup(free, g, true), g);
    const chaos = { ...p, chaos: { joins: [], borders: [] } };
    assert.equal(reduceGroup(chaos, g, true), g);
    assert.equal(groupNotice(chaos, g), "");
  }
  check({ kind: "regionSum", cells: [0, 6] }, (a) => a[0] === a[6]);
});

test("constant bounds include no-repeat cages but allow repeats in sums", () => {
  const cage = { kind: "killer", cells: [0, 6], value: 2 };
  check(ruleGroup("any", [cage, odd]), (a) => a[3] % 2);
  check(ruleGroup("any", [{ ...cage, kind: "sum" }, odd]), (a) => a[3] % 2 || a[0] + a[6] === 2);
  check(ruleGroup("none", [{ kind: "unique", cells: [0] }]), () => false);
  check(
    ruleGroup("one", [{ kind: "values", cells: [1], numbers: [1, 2, 3, 4] }, odd]),
    (a) => a[3] % 2 === 0,
  );
});

test("short entropic and modular lines still compare the two bands", () => {
  for (const kind of ["entropy", "modular"]) {
    const e = { kind, cells: [0, 6] };
    const band = (d) => (kind === "entropy" ? Math.floor((d - 1) / 3) : d % 3);
    check(e, (a) => band(a[0]) !== band(a[6]));
    assert.match(ruleFor(e, blank(4)), /different/);
  }
});
