import assert from "node:assert/strict";
import test from "node:test";
import { candidateChanges } from "../dist/edge-board.js";
import { edgesOf } from "../dist/chaos.js";
import { Engine } from "../dist/engine.js";
import { CandidateIndex } from "../dist/candidate-index.js";
import { startLogic, movesFor, trace } from "../dist/logic.js";
import { emptyMarks, enterValue } from "../dist/marks.js";
import { groups, validate } from "../dist/model.js";
import { newOneUp, runLayout, toggleWall, wallRuns } from "../dist/one-up.js";
import { bit } from "../dist/rules.js";
import { scl } from "../dist/scene.js";
import { applyRepair } from "../dist/wall-repairs.js";
import { prepareWallDigits } from "../dist/wall-digits.js";
import { surveyWalls, balancingWalls } from "../dist/wall-analysis.js";

const walls = [
  [8, 9],
  [0, 4],
  [7, 11],
  [5, 6],
  [0, 1],
  [1, 5],
];
const answer = Array.from("1132212113123241", Number);
const wanted = (i, d) => ({ mode: "every", cells: [i], layer: "digits", mask: bit(d), count: 0 });
function puzzle(count = 6) {
  const p = newOneUp(4);
  p.oneUp.walls = walls.slice(0, count);
  return validate(p);
}

test("One Up has a separate digit range in each direction, including singleton runs", () => {
  const p = puzzle();
  assert.deepEqual(groups(p), []);
  assert.deepEqual(
    wallRuns(p).filter((run) => run.includes(0)),
    [[0], [0]],
  );
  assert.deepEqual(
    wallRuns(p).filter((run) => run.includes(6)),
    [
      [6, 7],
      [2, 6, 10, 14],
    ],
  );
  const engine = new Engine(p);
  assert.deepEqual(engine.search(3, 3).samples, [answer]);
  assert.deepEqual(engine.trueCandidates(8).masks, answer.map(bit));
  const pad = scl(p, answer);
  assert.equal(pad.metadata.norowcol, true);
  assert.deepEqual(pad.regions, []);
  assert.match(pad.metadata.rules, /length of the run/);
  assert.equal(pad.metadata.solution, answer.join(""));
  assert.deepEqual(
    pad.lines.map((line) => line.wayPoints),
    [
      [
        [2, 1],
        [3, 1],
      ],
      [
        [1, 0],
        [1, 1],
      ],
      [
        [2, 3],
        [2, 4],
      ],
      [
        [1, 2],
        [2, 2],
      ],
      [
        [0, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [1, 2],
      ],
    ],
  );
  p.elements.push({ kind: "thermo", cells: [0, 4] });
  assert.deepEqual(new Engine(validate(p)).search(2).solution, answer);
  p.elements[0].cells.reverse();
  assert.equal(new Engine(validate(p)).search(2).count, 0);
});

test("One Up forbids invalid wall records but supports unfinished and contradictory drafts", () => {
  for (const list of [
    null,
    {},
    [[0, 2]],
    [[3, 4]],
    [[2, 1]],
    [
      [0, 4],
      [0, 4],
    ],
    [[14, 18]],
    [[1, 2, 3]],
  ]) {
    const p = newOneUp(4);
    p.oneUp.walls = list;
    assert.throws(() => validate(p));
  }
  const q = puzzle(5);
  assert.equal(runLayout(q.n, q.oneUp.walls).balanced, false);
  assert.equal(new Engine(q).search(2).count, 0);
  const p = puzzle();
  p.givens[0] = 2;
  assert.equal(new Engine(validate(p)).search(2).count, 0);
  p.givens[0] = 0;
  p.givenMarks = emptyMarks(p);
  p.givenMarks.center[0] = bit(2);
  assert.equal(new Engine(validate(p)).search(2).count, 0);
  p.centerHints = true;
  assert.equal(new Engine(validate(p)).search(2).count, 1);
});

test("repairing or moving a wall starts a fresh search even when no current solution exists", () => {
  const p = puzzle(5);
  const proof = new CandidateIndex(p, Array(16).fill(0));
  const base = JSON.stringify(p);
  const repair = surveyWalls(p, { mode: "repair", cap: 3 });
  assert.equal(repair.current.public.count, 0);
  assert.deepEqual(
    repair.options.filter((x) => x.status === "unique").map((x) => x.cells),
    [
      [1, 5],
      [2, 6],
    ],
  );
  const q = toggleWall(p, [1, 5]);
  assert.equal(proof.restrict(q, new Engine(q), 1), undefined);
  assert.deepEqual(new Engine(q).trueCandidates(1).masks, answer.map(bit));
  assert.equal(JSON.stringify(p), base);

  const board = puzzle(4);
  const all = surveyWalls(board, { mode: "pair", cap: 8 });
  const start = all.options.find((r) => String(r.cells) === "0,1");
  assert.equal(start.status, "unique");
  const next = surveyWalls(board, { mode: "pair", cap: 16, first: start.cells });
  const moved = next.options.find((r) => String(r.cells) === "8,9");
  assert.deepEqual(moved.total, { count: 12, capped: false });
  assert.equal(moved.status, "multiple");
  assert.equal(next.current.public.count, 2);
  assert.deepEqual(surveyWalls(board, { mode: "repair", cap: 8 }).options, []);
});

test("a private intention filters partner walls separately from the public count", () => {
  const p = puzzle(5);
  p.intentions = [wanted(0, 2)];
  const privateMap = surveyWalls(validate(p), { mode: "repair", cap: 1, protect: true });
  assert.ok(privateMap.options.length);
  for (const x of privateMap.options) assert.equal(x.status, "conflict");
  const publicMap = surveyWalls(p, { mode: "repair", cap: 1, protect: false });
  assert.deepEqual(
    publicMap.options.map((x) => x.total),
    privateMap.options.map((x) => x.total),
  );
  assert.equal(publicMap.options[0].status, "multiple");
  p.intentions = [wanted(0, 1), wanted(1, 1)];
  const chosen = surveyWalls({ ...puzzle(), intentions: p.intentions }, { mode: "check", cap: 1 });
  assert.deepEqual(chosen.current.jointAnswer, answer);
  assert.deepEqual(chosen.current.masks, answer.map(bit));
});

test("the wall map agrees with trying every one- and two-wall edit, including a shift in one row", () => {
  const edges = edgesOf(4);
  const key = ([a, b]) => a * 16 + b;
  for (let k = 0; k <= walls.length; k++) {
    const p = puzzle(k);
    const toggles = edges.filter((e) => runLayout(4, toggleWall(p, e).oneUp.walls).balanced);
    assert.deepEqual(balancingWalls(p).map(key).sort(), toggles.map(key).sort());
    const all = surveyWalls(p, { mode: "pair", cap: 1 });
    for (const edge of edges) {
      const q = toggleWall(p, edge);
      const partners = surveyWalls(p, { mode: "pair", first: edge, cap: 1 });
      let best = "none";
      for (const other of edges) {
        if (edge === other) continue;
        const actual = partners.options.find((o) => key(o.cells) === key(other))?.status ?? "none";
        const count = new Engine(toggleWall(q, other)).search(2, 0).count;
        assert.equal(actual, ["none", "unique", "multiple"][count]);
        if (count === 1 || best === "none") best = actual;
      }
      assert.equal(all.options.find((o) => key(o.cells) === key(edge))?.status ?? "none", best);
    }
  }
});

test("wall pair counts preserve the exact digit restrictions at each crossing", () => {
  const edits = [
    () => {},
    (p) => {
      p.givens[0] = 4;
    },
    (p) => {
      p.givenMarks = emptyMarks(p);
      p.givenMarks.center[1] = bit(1) | bit(3);
      p.givenMarks.center[7] = bit(2);
    },
    (p) => {
      p.elements.push({ kind: "thermo", cells: [0, 1] });
    },
    (p) => {
      p.houses.regions = true;
      p.regions = Array.from("0011001122332233", Number);
    },
  ];
  for (const edit of edits) {
    for (const count of [0, 2, 4]) {
      const p = puzzle(count);
      edit(p);
      validate(p);
      for (const first of edgesOf(p.n)) {
        const req = { mode: "pair", first, cap: 1000, prove: true };
        const q = toggleWall(p, first);
        for (const { cells, total } of surveyWalls(p, req).options) {
          const { count, capped } = new Engine(toggleWall(q, cells)).search(req.cap, 0);
          assert.deepEqual(total, { count, capped });
        }
      }
    }
  }
});

test("layouts with more than 32 runs keep each crossing separate", () => {
  const p = newOneUp(6);
  p.oneUp.walls = edgesOf(p.n);
  const first = [34, 35];
  const report = surveyWalls(validate(p), { mode: "pair", first, cap: 8 });
  // Joining two singleton runs forces a 2 where they intersect.
  assert.equal(report.options.length, 30);
  assert.deepEqual(
    report.options.filter((r) => r.status === "unique").map((r) => r.cells),
    [
      [28, 34],
      [29, 35],
    ],
  );
  assert.equal(report.options.filter((r) => r.status === "none").length, 28);
});

test("high digits can run out of crossings even when individual runs and their lengths agree", () => {
  const p = newOneUp(5);
  p.oneUp.walls = [
    [17, 18],
    [6, 11],
    [11, 12],
    [10, 15],
    [21, 22],
    [8, 13],
  ];
  const e = new Engine(validate(p));
  assert.ok(runLayout(p.n, p.oneUp.walls).balanced);
  assert.ok(e.propagate(e.root.slice()));
  assert.equal(e.search(1).count, 0);
  prepareWallDigits(p, e);
  assert.equal(e.search(1).visits, 0);
  assert.deepEqual(e.partition(8), []);
  assert.deepEqual(e.trueCandidates(8).masks, Array(25).fill(0));

  // Removing a wall pair restores 144 answers. Preserve every digit
  // frequency, including under a further center-mark restriction.
  p.oneUp.walls.splice(2, 2);
  for (const restricted of [false, true]) {
    if (restricted) {
      p.givenMarks = emptyMarks(p);
      p.givenMarks.center[12] = bit(1) | bit(2);
    }
    const baseline = new Engine(p);
    const expected = baseline.search(1000, 1000);
    assert.equal(expected.count, restricted ? 64 : 144);
    const tightened = new Engine(p);
    prepareWallDigits(p, tightened);
    for (const answer of expected.samples) assert.ok(answer.every((d, i) => tightened.root[i] & bit(d)));
    assert.deepEqual(tightened.trueCandidates(1000), baseline.trueCandidates(1000));
  }
});

test("a late impossible partner is excluded during the One Up preview", () => {
  const p = newOneUp(11);
  p.oneUp.walls = [
    [115, 116],
    [45, 56],
    [102, 103],
    [35, 46],
    [1, 2],
    [97, 108],
    [69, 70],
    [40, 51],
    [63, 64],
    [11, 22],
    [113, 114],
    [75, 86],
    [26, 27],
    [47, 58],
  ];
  p.givenMarks = emptyMarks(p);
  p.givenMarks.center[51] = bit(3) | bit(6) | bit(8) | bit(9);
  const request = { mode: "pair", first: [42, 53], cap: 8 };
  const preview = surveyWalls(validate(p), request);
  assert.equal(preview.options.length, 4);
  assert.ok(preview.options.every((row) => row.status === "none"));
  assert.deepEqual(surveyWalls(p, { ...request, prove: true }), preview);
});

test("One Up logic and note cleanup respect walls and avoid revealing a hidden split", () => {
  const p = puzzle();
  const initial = startLogic(p);
  const moves = movesFor(p, initial);
  assert.ok(moves.some((m) => m.title === "One Up run" && m.remove.some(([i, x]) => i === 0 && x === 14)));
  for (const move of moves) for (const [i, x] of move.remove) assert.equal(x & bit(answer[i]), 0);
  const path = trace(p, initial);
  assert.equal(path.solved, true);
  assert.deepEqual(path.end.values, answer);
  const play = { entries: p.givens.slice(), notes: emptyMarks(p) };
  play.notes.center.fill(15);
  enterValue(p, [1], "digit", 1, { clean: true }, play);
  assert.equal(play.notes.center[0], 15);
  assert.equal(play.notes.center[2], 14);
  assert.equal(play.notes.center[5], 15);
  assert.deepEqual(wallRuns(p, [0]), []);
  assert.equal(wallRuns(p, [0, 1, 4]).filter((g) => g.includes(0)).length, 2);
  assert.equal(movesFor(p, { ...initial, visible: [0] }).length, 0);
});

test("draft comparisons count candidates gained as well as lost, even at equal counts", () => {
  const old = new Engine(toggleWall(puzzle(5), [2, 6])).trueCandidates().masks;
  const next = new Engine(puzzle(6)).trueCandidates().masks;
  const diff = candidateChanges(4, old, next);
  const added = answer.filter((d, i) => !(old[i] & bit(d))).length;
  assert.ok(added > 0);
  assert.match(diff.summary, new RegExp(added + " candidates? gained"));
  assert.deepEqual(
    diff.highlight,
    answer.flatMap((d, i) => (old[i] === bit(d) ? [] : [i])),
  );
});

test("Nearest repairs can keep existing walls and never alter the draft", () => {
  const p = newOneUp(4);
  p.oneUp.walls = [[0, 1], [4, 5], [8, 9]];
  const before = structuredClone(p);
  const req = { mode: "repair", nearby: true, cap: 8, protect: false };
  for (const keep of [false, true]) {
    const { repairs, current } = surveyWalls(p, { ...req, keep });
    assert.equal(current.public.count, 0);
    assert.ok(!repairs.incomplete && repairs.layouts.length > 1);
    assert.equal(repairs.distance, keep ? 5 : 3);
    for (const { changes, total, answer } of repairs.layouts) {
      const q = applyRepair(p, changes);
      assert.equal(changes.length, repairs.distance);
      if (keep) for (const wall of p.oneUp.walls) assert.ok(q.oneUp.walls.includes(wall));
      const actual = new Engine(q).search(8, 1);
      assert.deepEqual(total, { count: actual.count, capped: actual.capped });
      assert.deepEqual(answer, actual.solution);
    }
  }
  assert.deepEqual(p, before);
  p.givens[0] = 2;
  const { repairs } = surveyWalls(p, { ...req, keep: true });
  assert.equal(repairs.incomplete, false);
  assert.equal(repairs.layouts.length, 0);
  assert.ok(surveyWalls(p, req).repairs.layouts.every((fix) => fix.answer[0] === 2));
});

test("A balanced public grid can need multiple wall edits to meet private intentions together", () => {
  const p = newOneUp(4);
  p.intentions = [wanted(0, 1), wanted(1, 1), wanted(6, 2)];
  const req = { mode: "repair", nearby: true, cap: 1000, keep: true };
  assert.equal(surveyWalls(p, { ...req, protect: false }).repairs, undefined);
  const r = surveyWalls(validate(p), { ...req, protect: true });
  assert.equal(r.current.public.count, 576);
  assert.equal(r.current.joint.count, 0);
  assert.equal(r.repairs.distance, 2);
  assert.ok(r.repairs.layouts.length);
  for (const { changes, answer, total } of r.repairs.layouts) {
    assert.deepEqual([answer[0], answer[1], answer[6]], [1, 1, 2]);
    const actual = new Engine(applyRepair(p, changes)).search(1000, 1000);
    assert.equal(total.count, actual.count);
    assert.ok(actual.samples.some((a) => a[0] !== 1 || a[1] !== 1 || a[6] !== 2));
  }
});

test("One-wall repairs remain directly selectable and limited searches report incompleteness", () => {
  const req = { mode: "repair", nearby: true, cap: 1, keep: true, protect: false };
  const p = puzzle(5);
  const r = surveyWalls(p, req);
  assert.equal(r.repairs, undefined);
  assert.ok(r.options.every((row) => !p.oneUp.walls.some((e) => String(e) === String(row.cells))));
  const q = newOneUp(9);
  q.oneUp.walls = [[0, 1], [9, 10], [18, 19], [27, 28], [36, 37]];
  assert.equal(surveyWalls(q, req).repairs.incomplete, true);
});
