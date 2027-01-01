import assert from "node:assert/strict";
import test from "node:test";
import { blank, range, validate } from "../dist/model.js";
import { itemKey } from "../dist/library-item.js";
import {
  createRule,
  discoverRules,
  isOwnRule,
  paletteRules,
  pinnedRule,
  removeRule,
  saveRule,
  starterRules,
  unpinRule,
} from "../dist/rule-discovery.js";
import {
  emptyPack,
  instantiate,
  latest,
  makeDefinition,
  parsePack,
  readLibrary,
  storedPack,
  writeLibrary,
} from "../dist/library.js";
import { catalog, toolList } from "../dist/ui.js";
import { scl } from "../dist/scene.js";
import { Engine } from "../dist/engine.js";

function storage(t) {
  let data = null;
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => data, setItem: (_, v) => (data = v) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
}
const get = (n, name) => starterRules(n).find((d) => d.name === name);

test("Discover provides ordinary validated rule definitions on 4 to 16 digits", () => {
  for (const n of range(13).map((i) => i + 4)) {
    const pack = starterRules(n);
    assert.equal(pack.length, 13);
    assert.equal(new Set(pack.map(itemKey)).size, pack.length);
    for (const d of pack) {
      const e = instantiate(d);
      assert.equal(e.library.creator, "Pencilshire");
      validate({ ...blank(n), elements: [e] });
    }
  }
  assert.equal(instantiate(get(9, "Ten Lines"), new Map([["Segment total", 11]])).value, 11);
  const twins = instantiate(get(9, "Twin sums"), new Map([["Total", 13]]));
  assert.deepEqual(
    twins.group.children.map((t) => t.value),
    [13, 13],
  );
  const p = blank(4);
  p.elements = [instantiate(get(4, "Dutch Flatmates"))];
  const accepted = new Engine(blank(4))
    .search(300, 300)
    .samples.filter((row) => row.every((d, i) => d !== 2 || row[i - 4] === 1 || row[i + 4] === 4));
  assert.equal(new Engine(p).search(300).count, accepted.length);
});

test("A rule remix keeps its parent credit and old copies stay pinned to their definitions", () => {
  const p = blank(9);
  const d = get(9, "Dutch Flatmates");
  const q = instantiate(d);
  const old = saveRule(emptyPack(), d);
  assert.throws(() => createRule(p, q, "New version", "Other", [], old, true));
  q.recipe.trigger = 4;
  const mine = createRule(p, q, "Roommates", "Setter", [], old, false);
  assert.notEqual(mine.id, d.id);
  assert.deepEqual(mine.source, { id: d.id, revision: 1, name: d.name, creator: d.creator });
  let saved = saveRule(old, mine, true);
  const placed = instantiate(mine);
  p.elements.push(placed);
  const copy = structuredClone(placed);
  copy.recipe.trigger = 3;
  const revision = createRule(p, copy, "Roommates 2", "Someone else", [], saved, true);
  assert.equal(revision.creator, "Setter");
  assert.deepEqual(revision.source, mine.source);
  assert.equal(revision.revision, 2);
  saved = saveRule(saved, revision, true);
  assert.equal(latest(saved, 9).find((t) => t.id === mine.id).revision, 2);
  assert.equal(latest(unpinRule(saved, revision), 9).find((t) => t.id === mine.id).revision, 1);
  assert.equal(placed.library.revision, 1);
  assert.equal(placed.recipe.trigger, 4);
  assert.equal(d.rule.recipe.trigger, 5);
  assert.doesNotMatch(JSON.stringify(scl(p)), /Setter|Pencilshire|Roommates 2/);
  assert.equal(parsePack(JSON.stringify(saved)).local, undefined);
  assert.ok(isOwnRule(storedPack(JSON.stringify(saved)), mine));
  const imported = parsePack(JSON.stringify(saved));
  assert.equal(isOwnRule(imported, mine), false);
  assert.deepEqual(instantiate(imported.rules[0]).library.source, mine.source);
  assert.equal(discoverRules(saved, 9).filter((t) => t.name === d.name).length, 1);
});

test("A legacy rule pack retains its IDs, revisions and parameter links", () => {
  const p = blank(6);
  const d = makeDefinition(p, { kind: "sum", cells: [0, 1], value: 5 }, "A".repeat(80), "abc", 2, [
    { name: "Total", leaf: 0 },
  ]);
  const pack = { ...emptyPack(), rules: [d] };
  assert.deepEqual(storedPack(JSON.stringify(pack)), pack);
  assert.ok(pinnedRule(pack, d));
  const placed = instantiate(d);
  assert.equal(placed.library.creator, undefined);
  const update = createRule(p, placed, d.name, "Me", d.parameters, pack, true);
  assert.equal(update.revision, 3);
  assert.equal(instantiate(update, new Map([["Total", 7]])).value, 7);
  for (const change of [
    { creator: "" },
    { creator: "x".repeat(61) },
    { source: { ...d, id: "abc" } },
    { source: { ...d, id: "?" } },
    { source: null },
  ]) {
    assert.throws(() => parsePack(JSON.stringify({ ...pack, rules: [{ ...d, ...change }] })));
    assert.throws(() =>
      validate({ ...p, elements: [{ ...placed, library: { ...placed.library, ...change } }] }),
    );
  }
});

test("Pin, unpin, remove and undo preserve preferences without masking another tab’s edit", (t) => {
  storage(t);
  const p = blank(6);
  const d = createRule(
    p,
    { kind: "clone", cells: [0, 7], label: "A" },
    "Double <c>",
    "Local <b>",
    [],
    emptyPack(),
    false,
  );
  let current = writeLibrary(emptyPack(), saveRule(emptyPack(), d, true));
  const stale = readLibrary();
  assert.equal(paletteRules(6, "Local")[0].id, d.id);
  assert.deepEqual(paletteRules(9, "Local"), []);
  assert.match(toolList(p, "", "Local"), /Double &lt;c&gt;/);
  assert.match(catalog(p, "Local"), /Local &lt;b&gt;/);
  current = writeLibrary(current, unpinRule(current, d));
  assert.deepEqual(paletteRules(6, "Local"), []);
  assert.throws(() => writeLibrary(stale, emptyPack()), /another tab/);
  current = writeLibrary(current, removeRule(current, d));
  current = writeLibrary(current, saveRule(current, d, true));
  assert.deepEqual(current, readLibrary());
  assert.ok(isOwnRule(readLibrary(), d));
  assert.ok(pinnedRule(readLibrary(), d));
  assert.equal(paletteRules(6, "Flatmates")[0].creator, "Pencilshire");
});
