import test from "node:test";
import assert from "node:assert/strict";
import { Tasks, candidatesFromCheck } from "../dist/session.js";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";

// Model a worker whose last message is already queued when it is terminated.
function fakeWorkers(t) {
  const previous = { Worker: globalThis.Worker, document: globalThis.document };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const posted = [];
  globalThis.document = { documentElement: { dataset: {} } };
  globalThis.Worker = class {
    postMessage({ id, job, puzzle }) {
      posted.push({
        job,
        puzzle,
        bounds: (bounds) => this.onmessage({ data: { id, bounds, progress: true } }),
        send: (result, progress) => this.onmessage({ data: { id, result, progress, ms: 1 } }),
      });
    }
    terminate() {}
  };
  return posted;
}

test("slow first solutions show only pending digits and never overwrite proof, cancellation or a newer edit", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const posted = fakeWorkers(t);
  const tasks = new Tasks(), p = blank(4);
  const full = new Engine(p).trueCandidates(8);
  const job = { op: "candidates", cap: 8, preview: true, check: true };
  const frames = [], answers = [];
  const request = () => {
    tasks.run(p, job, (r) => answers.push(r), assert.fail, (r) => frames.push(r));
    posted.at(-1).bounds(Uint16Array.from(full.masks));
    return posted.at(-1);
  };
  const slow = request();
  t.mock.timers.tick(50);
  assert.deepEqual(frames, []);
  t.mock.timers.tick(100);
  assert.deepEqual(frames, [{ masks: full.masks, pending: full.masks, frequency: [] }]);
  assert.ok(tasks.pending);
  assert.deepEqual(answers, []);
  tasks.cancel();
  const stale = request();
  const active = request();
  stale.bounds(Uint16Array.of(1));
  slow.send(full);
  const proof = { masks: [3], pending: [2], frequency: [] };
  active.send(proof, true);
  t.mock.timers.tick(200);
  assert.equal(frames.length, 2);
  assert.deepEqual(frames[1], proof);
  request();
  tasks.cancel();
  t.mock.timers.tick(200);
  const fast = request();
  fast.send(full);
  t.mock.timers.tick(200);
  assert.equal(frames.length, 2);
  assert.deepEqual(answers, [full]);
  assert.equal(posted.length, 5);
});

test("the worker bounds include every supported digit before proof and exclude propagated conflicts", async (t) => {
  const replies = [];
  const previous = globalThis.self;
  globalThis.self = { postMessage: (data) => replies.push(structuredClone(data)) };
  t.after(() => {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  });
  await import("../dist/worker.js");
  const puzzle = blank(4);
  puzzle.givens[0] = 1;
  puzzle.elements.push({ kind: "renban", cells: [1, 2] });
  const job = { op: "candidates", cap: 2, preview: true, check: true, reuse: false };
  self.onmessage({ data: { id: 4, puzzle, job } });
  const { bounds, progress } = replies[0];
  assert.equal(progress, true);
  assert.equal(bounds.length, 16);
  assert.equal(bounds[0], 1);
  assert.equal(bounds[1] & 1, 0);
  const exact = new Engine(puzzle).trueCandidates(2);
  assert.deepEqual(replies.at(-1).result.masks, exact.masks);
  assert.deepEqual(replies.at(-1).result.frequency, exact.frequency);
  assert.ok(exact.masks.every((m, i) => !(m & ~bounds[i])));
  replies.length = 0;
  self.onmessage({ data: { id: 5, puzzle, job: { ...job, preview: false } } });
  assert.equal(replies.length, 1);
  assert.deepEqual(replies[0].result, exact);
});

test("undo can reuse completed proofs across interruptions without exposing partial or stale counts", async (t) => {
  const posted = fakeWorkers(t);
  const tasks = new Tasks();
  const p = blank(4);
  const full = new Engine(p).trueCandidates(8);
  const history = [];
  const request = (q, cap, preview = true) =>
    tasks.run(q, { op: "candidates", cap, preview }, (data) => history.push(data), assert.fail);
  request(p, 8);
  posted[0].send(full);
  const q = structuredClone(p);
  q.elements.push({ kind: "diag", cells: [] });
  request(q, 8);
  posted[1].send({ masks: [1], pending: [1], frequency: [] }, true);
  assert.equal(history.length, 1);
  request(structuredClone(p), 2);
  posted[1].send({ masks: [1] });
  await Promise.resolve();
  assert.equal(posted.length, 2);
  assert.equal(history.length, 2);
  assert.deepEqual(history[1], new Engine(p).trueCandidates(2));
  assert.equal(history[0].frequency[0], 8);

  // A second edit must also suppress a queued response served from memory.
  request(p, 1);
  request(q, 8);
  await Promise.resolve();
  assert.equal(history.length, 2);
  assert.equal(posted.length, 3);
  posted[2].send(new Engine(q).trueCandidates(8));
  assert.equal(history.length, 3);
  request(p, 9);
  assert.equal(posted.length, 4, "raising a cap needs another search");
  request(p, 8, false);
  assert.equal(posted.length, 5, "separate analysis requests still run");
  request({ ...p, givenMarks: { center: [1, ...p.givens.slice(1)], corner: p.givens } }, 8);
  assert.equal(posted.length, 6, "given pencilmarks change the query");
  tasks.cancel();
  posted[5].send(full);
  assert.equal(history.length, 3);
  assert.equal(tasks.pending, false);

  for (const cap of [-1, 0, 1.5]) request(p, cap);
  assert.equal(posted.length, 9, "invalid caps must reach worker validation");
  tasks.cancel();

  const large = { ...p, rules: "A".repeat(65536) };
  request(large, 8);
  assert.equal(posted.at(-1).job.reuse, false, "the worker must also bypass its previous-grid index");
  posted.at(-1).send(full);
  request(large, 1);
  assert.equal(posted.length, 11, "oversized documents must bypass the tab cache");
  tasks.cancel();
});

test("an exhaustive live proof can finish the current candidate request before its slower worker", async (t) => {
  const posted = fakeWorkers(t);
  for (const cap of [1, 8]) {
    for (const [count, givens] of ["1100000000000000", "1234341221430000", "1234341220000000"].entries()) {
      const p = blank(4);
      p.givens = Array.from(givens, Number);
      const proof = new Engine(p).search(2, 2);
      assert.equal(proof.count, count);
      const expected = new Engine(p).trueCandidates(cap);
      const tasks = new Tasks();
      const history = [];
      const run = () =>
        tasks.run(p, { op: "candidates", cap, preview: true, check: true }, (r) => history.push(r), assert.fail);
      run();
      const stale = posted.at(-1);
      assert.equal(tasks.finishCandidates(structuredClone(p), proof, 5), false);
      assert.equal(tasks.finishCandidates(p, { ...proof, capped: true }, 5), false);
      if (count) assert.equal(tasks.finishCandidates(p, { ...proof, samples: [] }, 5), false);
      assert.equal(tasks.finishCandidates(p, proof, 5), true);
      assert.equal(tasks.pending, false);
      stale.send({ masks: [99] }, true);
      stale.send({ masks: [99] });
      assert.equal(history.length, 1);
      assert.deepEqual(history[0], { ...expected, check: { result: proof, ms: 5 } });
      run();
      await Promise.resolve();
      assert.equal(history.length, 2);
      assert.deepEqual(history[1], history[0]);
      assert.equal(posted.at(-1), stale);
      assert.equal(tasks.finishCandidates(p, proof, 5), false);
    }
  }
});

test("a live proof cannot interrupt other jobs or a canceled edit", (t) => {
  fakeWorkers(t);
  const p = blank(4);
  p.givens[0] = p.givens[1] = 1;
  const proof = new Engine(p).search(2, 2);
  const tasks = new Tasks();
  const live = { op: "candidates", cap: 8, preview: true, check: true };
  for (const job of [{ op: "check" }, { ...live, preview: false }, { ...live, check: false }]) {
    tasks.run(p, job, assert.fail, assert.fail);
    assert.equal(tasks.finishCandidates(p, proof, 2), false);
    assert.ok(tasks.pending);
  }
  tasks.run(p, live, assert.fail, assert.fail);
  tasks.cancel();
  assert.equal(tasks.finishCandidates(p, proof, 2), false);
});

test("an oversized document accepts a concurrent proof without caching it", (t) => {
  const posted = fakeWorkers(t);
  const tasks = new Tasks();
  const p = blank(4);
  p.rules = "x".repeat(65536);
  p.givens[0] = p.givens[1] = 1;
  const proof = new Engine(p).search(2, 2);
  const answers = [];
  for (let i = 1; i <= 2; i++) {
    tasks.run(p, { op: "candidates", cap: 8, check: true, preview: true }, (r) => answers.push(r), assert.fail);
    assert.equal(posted.length, i);
    assert.equal(posted.at(-1).job.reuse, false);
    assert.equal(tasks.finishCandidates(p, proof, 3), true);
    assert.equal(answers.length, i);
    assert.ok(!answers.at(-1).masks.some(Boolean));
  }
});

test("a finished check can supply fresh counts for any cap, excluding incomplete and mismatched proofs", () => {
  const p = blank(4);
  p.givens = Array.from("1234341220000000", Number);
  const e = new Engine(p);
  const proof = e.search(2, 2);
  assert.equal(proof.count, 2);
  for (const cap of [1, 2, 8, 10000]) assert.deepEqual(candidatesFromCheck(p, proof, cap), e.trueCandidates(cap));
  assert.equal(candidatesFromCheck(p, e.search(2, 1), 1), undefined);
  assert.equal(candidatesFromCheck(p, proof, 0), undefined);
  assert.equal(candidatesFromCheck({ ...p, chaos: true }, proof, 8), undefined);
  assert.equal(candidatesFromCheck(p, { ...proof, samples: [[], []] }, 2), undefined);
});

test("candidate frequency proofs are cached separately for each selected group", async (t) => {
  const posted = fakeWorkers(t);
  const tasks = new Tasks();
  const p = blank(4);
  const received = [];
  const ask = (groups) =>
    tasks.run(
      p,
      { op: "candidates", cap: 8, preview: true, check: true, groups },
      (data) => received.push(data.frequency[0]),
      assert.fail,
    );
  for (const [i, scope] of [undefined, ["digits"], ["layout"]].entries()) {
    ask(scope);
    assert.equal(posted.length, i + 1);
    if (scope) assert.equal(tasks.finishCandidates(p, new Engine(p).search(2), 1), false);
    posted[i].send({ masks: [1], frequency: [i + 1] });
  }
  ask(["digits"]);
  await Promise.resolve();
  ask(undefined);
  await Promise.resolve();
  assert.deepEqual(received, [1, 2, 3, 2, 1]);
  assert.equal(posted.length, 3);
});

test("a complete live check can settle projected colors without losing other valid witnesses", async (t) => {
  const { settingExamples } = await import("../dist/setting-examples.js");
  const p = settingExamples.find((e) => e.tool === "answers").make();
  const proof = new Engine(p).search(2, 2);
  const posted = fakeWorkers(t);
  const tasks = new Tasks();
  for (const groups of [undefined, ["digits"], ["layout"]]) {
    const expected = new Engine(p, undefined, groups).trueCandidates(8);
    assert.deepEqual(candidatesFromCheck(p, proof, 8, groups), expected);
    let received;
    tasks.run(
      p,
      { op: "candidates", cap: 8, preview: true, check: true, groups },
      (data) => {
        received = data;
      },
      assert.fail,
    );
    assert.equal(tasks.finishCandidates(p, { ...proof, capped: true }, 1), false);
    assert.equal(tasks.finishCandidates(p, proof, 2), true);
    assert.deepEqual(received, { ...expected, check: { result: proof, ms: 2 } });
    posted.at(-1).send({ masks: [], frequency: [] });
    assert.deepEqual(received.masks, expected.masks);
  }
  p.givens[0] = p.givens[4];
  const impossible = new Engine(p).search(2, 2);
  assert.equal(impossible.count, 0);
  assert.deepEqual(candidatesFromCheck(p, impossible, 8, ["digits"]), new Engine(p).trueCandidates(8));
});
