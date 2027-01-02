import test from "node:test";
import assert from "node:assert/strict";
import { blank, kinds, physical, validate } from "../dist/model.js";
import {
  categories,
  edgeAt,
  isMarker,
  markers,
  matchingTools,
  toggleMarker,
  toolKey,
} from "../dist/editing.js";
import { scene } from "../dist/scene.js";
import { Engine } from "../dist/engine.js";

test("every constraint is accessible in the palette, including both choices for each edge family", () => {
  const keys = categories.flatMap(([, group]) => group);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(
    new Set(keys.map((k) => (isMarker(k) ? markers[k].kind : k === "ten" ? "recipe" : k === "same" || k === "broken" ? "linked" : k))),
    new Set(kinds.filter(physical)),
  );
  for (const [key, marker] of Object.entries(markers)) assert.equal(toolKey(marker.kind, marker), key);
});

test("search recognizes common f-puzzles and Sudoku Maker terms", () => {
  for (const [query, key] of [
    ["AntiKnight", "knight"],
    ["anti king", "king"],
    ["non-consecutive", "nc"],
    ["ratio kropki dots", "black"],
    ["black dot", "black"],
    ["white", "white"],
    ["difference kropki", "white"],
    ["XV", "x"],
    ["arrows", "arrow"],
    ["thermometers", "thermo"],
    ["rsl", "regionSum"],
    ["unique", "unique"],
    ["partial jigsaw", "unique"],
    ["broken arrows", "broken"],
    ["loose circles", "broken"],
    ["Same values", "same"],
    ["multiset", "same"],
    ["Ten Lines", "ten"],
    ["custom pair", "recipe"],
    ["ratio dots", "black"],
    ["marked edges", "recipe"],
    ["sum loop", "ten"],
    ["negative diagonal", "diag"],
    ["positive diagonal", "antiDiag"],
    ["fog lights", "light"],
    ["German Whispers", "whispers"],
    ["given", "given"],
    ["v", "v"],
  ])
    assert.equal(matchingTools(query)[0], key, query);
  assert.ok(matchingTools("ratio dots").includes("recipe"));
});

test("edge targets cover internal borders in either orientation without capturing corners or centers", () => {
  for (const n of [4, 6, 9, 16]) {
    for (let i = 0; i < n * n; i++) {
      const x = i % n,
        y = Math.floor(i / n);
      assert.equal(edgeAt(n, x + 0.5, y + 0.5), undefined);
      assert.equal(edgeAt(n, x, y), undefined);
      assert.deepEqual(edgeAt(n, x, y + 0.5), x ? [i - 1, i] : undefined);
      assert.deepEqual(edgeAt(n, x + 0.5, y), y ? [i - n, i] : undefined);
      if (x > 0)
        for (const offset of [-0.2, 0.2]) assert.deepEqual(edgeAt(n, x + offset, y + 0.55), [i - 1, i]);
    }
    assert.equal(edgeAt(n, -0.2, 0.5), undefined);
    assert.equal(edgeAt(n, n, 0.5), undefined);
  }
});

test("changing the marker replaces the matching edge only and retains other groups", () => {
  const p = blank(4);
  const set = (key, cells) => {
    const { kind, value } = markers[key];
    toggleMarker(p, { kind, cells, value });
    validate(p);
  };
  set("black", [0, 1]);
  set("v", [1, 0]);
  set("white", [4, 5]);
  assert.equal(p.elements.length, 3);
  set("white", [1, 0]);
  assert.deepEqual(
    p.elements.map((e) => toolKey(e.kind, e)),
    ["white", "v", "white"],
  );
  set("v", [0, 1]);
  set("white", [0, 1]);
  set("white", [4, 5]);
  assert.deepEqual(p.elements, []);
});

test("one-click Kropki presets enforce and export the same rule as manually edited dots", () => {
  const p = blank(4);
  p.givens[0] = 2;
  p.givens[1] = 4;
  toggleMarker(p, { kind: "dot", cells: [0, 1], value: 2 });
  assert.ok(new Engine(p).search(1).count);
  assert.equal(scene(4, p.elements).overlays[0].backgroundColor, "#181820");
  toggleMarker(p, { kind: "dot", cells: [1, 0], value: 1 });
  assert.equal(new Engine(p).search(1).count, 0);
  assert.equal(scene(4, p.elements).overlays[0].backgroundColor, "#ffffff");
});
