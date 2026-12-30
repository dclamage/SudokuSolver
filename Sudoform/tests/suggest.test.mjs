import test from "node:test";
import assert from "node:assert/strict";
import { blank, validate } from "../dist/model.js";
import { Engine } from "../dist/engine.js";
import { newField } from "../dist/fields.js";
import { emptyRoute } from "../dist/route.js";
import { emptyChaos } from "../dist/chaos.js";
import { checkIntentions } from "../dist/intentions.js";
import { families, propose } from "../dist/proposals.js";
import { suggest } from "../dist/suggest.js";

function options(p, cap = 500) {
  return { types: Object.keys(families(p)), avoid: true, target: 0, area: [], cap };
}
const t = (layer, cells, mask = 1) => ({ layer, cells, mask, mode: "every", count: 0 });
function verify(p, req, limit = 300) {
  const r = suggest(validate(p), req);
  assert.ok(r.rows.length > 0);
  for (const row of r.rows.slice(0, limit)) {
    const q = validate(propose(p, row.clue));
    const all = new Engine(q).search(req.cap, req.cap);
    assert.equal(row.count, all.count);
    assert.equal(row.capped, all.capped);
    if (!all.capped && !p.chaos) {
      const answers = new Set(all.samples.map((a) => a.join()));
      assert.ok(answers.has(r.answer.join()));
      assert.ok(!answers.has(row.removed.join()));
      if (row.example.length) assert.ok(answers.has(row.example.join()));
    }
    const status =
      req.target === -1
        ? all.count === 1
          ? "forced"
          : "open"
        : checkIntentions(q).tests[req.target].verdict;
    assert.equal(row.status, status, JSON.stringify(row.clue));
  }
  return r;
}

test("a different given forces the desired digit and keeps the remaining grid open", () => {
  const p = blank(4);
  p.givens[0] = 1;
  p.givens[1] = 2;
  p.intentions = [t("digits", [2], 4)];
  for (const cap of [2, 500]) {
    const r = verify(p, { ...options(p, cap), types: ["given"], area: [3] });
    assert.deepEqual(
      r.rows.map((x) => x.clue),
      [{ family: "given", cells: [3], value: 4 }],
    );
    assert.equal(r.rows[0].status, "forced");
    assert.ok(r.rows.every((x) => !x.clue.cells.includes(2)));
  }
});
test("every classic proposal agrees with independently adding it, including tiny caps", () => {
  const p = blank(4);
  p.intentions = [t("digits", [0], 1)];
  for (const cap of [500, 3]) {
    const r = verify(p, options(p, cap));
    assert.ok(r.rows.every((x) => !x.clue.cells.includes(0)));
  }
  verify(p, { ...options(p), target: -1 });
});
test("layout, region and path proposals preserve the requested complete answer", () => {
  const p = blank(4);
  p.houses = { rows: false, columns: false, regions: false };
  p.field = newField(4, "stars");
  p.intentions = [t("layout", [1])];
  verify(p, options(p));
  delete p.field;
  p.route = emptyRoute(4);
  p.intentions = [t("steps", [0, 1], 1)];
  const r = verify(p, { ...options(p), target: -1 });
  assert.ok(r.rows.some((row) => row.clue.family === "steps"));
  delete p.route;
  p.fill = { max: 3, joins: [], borders: [] };
  p.intentions = [{ ...t("region", [1]), anchor: 0 }];
  verify(p, { ...options(p, 20), types: ["region"] }, 5);
  const c = blank(4);
  c.chaos = emptyChaos();
  c.intentions = [{ ...t("region", [1]), anchor: 0 }];
  verify(c, { ...options(c, 10), types: ["region"] }, 3);
});
test("an aborted trial cannot certify a result or poison later searches", () => {
  const p = blank(4),
    e = new Engine(p);
  assert.equal(e.boundedSearch(500, 0, 2), undefined);
  assert.equal(e.search(500).count, 288);
  p.elements = [{ kind: "negativeRatio", cells: [] }];
  p.houses = { rows: false, columns: false, regions: false };
  p.givens[0] = 2;
  p.givens[1] = 3;
  const r = suggest(p, { ...options(p, 10), types: ["dot"], target: -1 });
  assert.ok(r.skipped > 0);
  assert.equal(r.rows.length, 0);
  p.intentions = [t("digits", [0], 1)];
  assert.throws(() => suggest(p, options(p)), /no answer/i);
});
