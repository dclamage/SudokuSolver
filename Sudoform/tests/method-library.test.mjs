import test from "node:test";
import assert from "node:assert/strict";
import { blank, range, validate } from "../dist/model.js";
import { itemKey } from "../dist/library-item.js";
import { Engine } from "../dist/engine.js";
import { startLogic } from "../dist/logic.js";
import { prepareMethods } from "../dist/method.js";
import { readMethod } from "../dist/method-model.js";
import {
  MethodLibrary,
  starterMethods,
  addMethod,
  reviseMethod,
  methodExample,
  methodRules,
} from "../dist/method-library.js";

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}

test("All three starter techniques replay on every supported size", () => {
  for (const n of range(13).map((i) => 4 + i)) {
    const choices = starterMethods(n);
    assert.equal(choices.length, 3);
    for (const m of choices) {
      const p = validate(methodExample(m));
      const {
        reports: [r],
      } = prepareMethods(p, startLogic(p));
      assert.equal(r.ready, 1, JSON.stringify(m));
      assert.equal(r.proved, r.matches);
      assert.ok(new Engine(p).boundedSearch(0, 0, 2000)?.capped);
    }
    assert.equal(
      choices[1].keep,
      range(n).reduce((mask, i) => ((i + 1) % 3 ? mask : mask | (1 << i)), 0),
    );
  }
  const d = starterMethods(9)[0];
  assert.equal(methodRules(d), "Arrow A–B–C · White dot B–C ⇒ A in 13579");
  assert.equal(methodExample({ ...d, keep: 170 }), undefined);
});

test("A library revision remains independent of the project until explicitly installed", () => {
  const store = memory();
  const lib = new MethodLibrary(store),
    stale = new MethodLibrary(store);
  const first = starterMethods(9)[0];
  lib.add(first);
  assert.equal(lib.pinned(first), true);
  assert.throws(() => stale.add(first), /another tab/);
  const remix = reviseMethod(first, false);
  assert.equal(remix.source.id, first.id);
  assert.notEqual(remix.id, first.id);
  assert.equal(remix.creator, "");
  remix.creator = "Setter";
  lib.add(remix, true);
  const d = reviseMethod(remix, true);
  d.keep = 340;
  assert.equal(d.id, remix.id);
  assert.notEqual(itemKey(d), itemKey(remix));
  const p = { ...blank(9), methods: addMethod(blank(9), remix) };
  lib.add(d, true);
  assert.equal(p.methods[0].keep, 341);
  const next = addMethod(p, d);
  assert.equal(next.length, 1);
  assert.equal(next[0].revision, 2);
  assert.equal(p.methods[0].revision, 1);
  lib.unpin(d);
  const reloaded = new MethodLibrary(store);
  assert.equal(reloaded.pinned(d), false);
  assert.equal(reloaded.created(d), true);
  assert.equal(reloaded.pinned(remix), true);
  assert.throws(() => addMethod(p, { ...remix, keep: 170 }), /different rules/);
  assert.throws(() => lib.add({ ...d, keep: 170 }), /different rules/);
  assert.throws(() => addMethod(blank(6), remix), /9×9/);
  assert.equal(addMethod(p, remix), p.methods);
});

test("Technique sharing leaves behind the source puzzle, notes, intentions and solution", () => {
  const d = reviseMethod(starterMethods(4)[0], false);
  d.creator = "Author";
  const extra = { notes: [1], intentions: [{}], givens: [2], solution: [1], proved: true };
  const shared = readMethod({
    ...d,
    ...extra,
    source: { ...d.source, ...extra },
    clues: d.clues.map((c) => ({ ...c, ...extra })),
  });
  assert.deepEqual(d, shared);
  const store = memory(),
    lib = new MethodLibrary(store);
  lib.add(shared, true);
  const unpacked = JSON.parse(JSON.stringify(shared));
  const remote = new MethodLibrary(memory());
  remote.add(unpacked);
  assert.equal(remote.created(unpacked), false);
  const p = methodExample(starterMethods(4)[0]);
  p.methods = [unpacked];
  assert.equal(prepareMethods(p, startLogic(p)).reports[0].ready, 1);
  const changed = { ...unpacked, keep: 10, proved: true };
  p.methods = [changed];
  assert.equal(prepareMethods(p, startLogic(p)).reports[0].refuted, 1);
  const broken = new MethodLibrary({
    getItem: () => "{",
    setItem: () => {
      throw Error("unexpected write");
    },
  });
  assert.match(broken.warning, /unavailable/);
  assert.equal(broken.all.length, 39);
});
