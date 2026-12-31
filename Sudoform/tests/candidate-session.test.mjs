import test from "node:test";
import assert from "node:assert/strict";
import { Tasks } from "../dist/session.js";
import { Engine } from "../dist/engine.js";
import { blank } from "../dist/model.js";

// Model a worker whose last message is already queued when it is terminated.
test("undo can reuse completed proofs across interruptions without exposing partial or stale counts", async (t) => {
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
        send: (result, progress) => this.onmessage({ data: { id, result, progress, ms: 1 } }),
      });
    }
    terminate() {}
  };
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
