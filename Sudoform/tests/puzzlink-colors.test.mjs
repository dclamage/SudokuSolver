import assert from "node:assert/strict";
import test from "node:test";
import { Engine } from "../dist/engine.js";
import { standalone, newField, fieldDescription } from "../dist/fields.js";
import { blank, validate } from "../dist/model.js";
import { layoutArt, scene } from "../dist/scene.js";
import { compareIslands } from "../dist/island-survey.js";
import { readPuzzLink, writePuzzLink } from "../dist/puzzlink.js";

const url = (body) => "https://puzz.link/p?" + body;
const read = (body) => readPuzzLink(url(body)).puzzle;

for (const [id, kind, blankCount, clue, printed, withClue, unmarked] of [
  ["kurodoko", "kuromasu", 561, 7, 10, 107, 459],
  ["cave", "cave", 9349, 7, 10, 383, 6816],
  ["kurotto", "kurotto", 65535, 0, 5, 2047, 32767],
]) {
  test(kind + " keeps the player rules when erasing its last number or leaving it unnumbered", () => {
    const link = id + "/4/4/k" + clue + "p";
    const q = read(link);
    assert.equal(q.field.kind, kind);
    assert.equal(q.field.requiredColors, 1);
    assert.equal(q.field.clues[5], printed);
    assert.match(fieldDescription(q.field, 4), /at least one cell/);
    assert.equal(writePuzzLink(q), url(link));
    assert.equal(new Engine(q).search(65536).count, withClue);
    const rows = compareIslands(q, 5, 10000, true);
    const empty = rows.find((r) => r.after === 0);
    assert.equal(empty.count, Math.min(blankCount, 10000));
    assert.equal(empty.capped, blankCount > 10000);
    assert.equal(rows.find((r) => r.after === printed).count, withClue);
    const circle = kind === "kurotto" ? 4 : 2;
    assert.equal(rows.find((r) => r.after === circle).count, Math.min(unmarked, 10000));
    q.field.clues[5] = circle;
    assert.equal(writePuzzLink(q), url(id + "/4/4/k.p"));
    const copy = read(id + "/4/4/k.p");
    assert.deepEqual(q.field, copy.field);
    const art = scene(4, []);
    layoutArt(art, 4, copy.field);
    assert.equal(art.overlays[0].text, kind === "cave" ? "?" : kind === "kurotto" ? "" : "○");
    assert.equal(new Engine(copy).trueCandidates(2).masks[5], 2);
    copy.field.clues[5] = 0;
    const restored = validate(JSON.parse(JSON.stringify(copy)));
    assert.equal(writePuzzLink(restored), url(id + "/4/4/v"));
    assert.equal(new Engine(restored).search(65536).count, blankCount);
    assert.equal(restored.puzzLinkSource, url(id + "/4/4/k.p"));
  });

  test(
    kind + " distinguishes color occurrence from connectivity, across hybrids, intentions and private marks",
    () => {
      for (const digits of [false, true]) {
        const q = digits ? blank(4) : standalone(kind, 4);
        q.field = newField(4, kind, digits);
        const f = q.field;
        f.clues.fill(2);
        const count = () => new Engine(validate(q)).search(1).count;
        assert.equal(count(), 1);
        f.requiredColors = 1;
        assert.equal(count(), 0);
        f.clues[0] = 0;
        assert.equal(new Engine(q).trueCandidates(2).masks[digits ? 16 : 0], 1);
        f.clues.fill(1);
        assert.equal(count(), Number(kind !== "kuromasu"));
        f.requiredColors = 3;
        assert.equal(count(), 0);
        f.requiredColors = 0;
        assert.equal(count(), Number(kind !== "kuromasu"));
        f.clues.fill(0);
        f.requiredColors = 4;
        assert.throws(() => validate(q), /which colors/);
      }
      const q = read(id + "/4/4/v");
      q.field.clues.fill(2);
      q.field.clues[0] = q.field.clues[1] = 0;
      q.intentions = [{ cells: [1], layer: "layout", mask: 2, mode: "every", count: 1 }];
      const rows = compareIslands(q, 0, 100, true);
      assert.equal(rows.find((r) => r.after === 1).intended, true);
      assert.equal(rows.find((r) => r.after === 2).intended, false);
      assert.equal(rows.find((r) => r.after === 0).intended, true);
    },
  );

  test(kind + " rejects incomplete or lossy conversions and separates a zero from an empty circle", () => {
    const q = read(id + "/4/4/v");
    assert.throws(() => writePuzzLink(standalone(kind, 4)), /Must appear/);
    assert.throws(() => read(id + "/4/4/-10u"), /value/);
    if (kind !== "kurotto") {
      assert.throws(() => read(id + "/4/4/0u"), /value/);
      q.field.circled = !q.field.circled;
      assert.throws(() => writePuzzLink(q), /Circle the numbers/);
      q.field.circled = !q.field.circled;
    } else {
      assert.deepEqual(read(id + "/4/4/.0t").field.clues.slice(0, 3), [4, 5, 0]);
      q.field.clues[0] = 2;
      assert.throws(() => writePuzzLink(q), /fixed mark/);
    }
    q.field.clues[0] = 1;
    assert.throws(() => writePuzzLink(q), /fixed mark/);
    q.field.clues[0] = 0;
    q.field.requiredColors = 2;
    assert.throws(() => writePuzzLink(q), /Must appear/);
  });
}
