import { type ElementSpec, type Puzzle, validate } from "./model.js";
import { shadeRule } from "./shading.js";
import { Engine } from "./engine.js";
import { impact, makeUnique } from "./impact.js";
import { movesFor, startLogic, trace, type Move, type Position } from "./logic.js";

export type Job =
  | { op: "sketch" }
  | { op: "check" | "estimate" | "unique" }
  | { op: "count" | "candidates"; cap: number }
  | { op: "partition"; cap: number; index: number; workers: number }
  | { op: "moves" | "path"; position?: Position; skip?: Move }
  | { op: "impact"; template: ElementSpec; length: number; bend: boolean; anchor?: number };

function run(p: Puzzle, job: Job, id: number) {
  switch (job.op) {
    case "sketch": {
      const rule = shadeRule(p.n, p.shadeSketch!, false);
      const engine = new Engine(p, [rule]);
      engine.root.fill(3);
      const masks = engine.root.slice();
      const valid = engine.propagate(masks);
      const result = engine.search(100, 100, masks);
      if (valid && result.count && !result.capped) {
        masks.fill(0);
        for (const sample of result.samples) for (let i = 0; i < masks.length; i++) masks[i] |= sample[i];
      }
      return { ...result, masks };
    }
    case "check":
      return new Engine(p).search(2);
    case "partition":
      return new Engine(p).countPart(job.cap, job.index, job.workers, (result) =>
        self.postMessage({ id, result, progress: true }),
      );
    case "count":
      return new Engine(p).search(job.cap, 10);
    case "unique":
      return makeUnique(p);
    case "estimate":
      return new Engine(p).estimate();
    case "candidates":
      return new Engine(p).trueCandidates(job.cap);
    case "moves":
    case "path": {
      const position = job.position ?? startLogic(p);
      const engine = new Engine(p);
      if (!engine.propagate(Uint16Array.from(position.masks)))
        throw Error("This position has a contradiction.");
      return job.op === "moves" ? movesFor(p, position) : trace(p, position, job.skip);
    }
    case "impact":
      return impact(p, job.template, job.length, job.bend, job.anchor);
  }
}

self.onmessage = ({ data }: { data: { id: number; puzzle: Puzzle; job: Job } }) => {
  const start = performance.now();
  try {
    const result = run(validate(data.puzzle), data.job, data.id);
    self.postMessage({ id: data.id, result, ms: performance.now() - start });
  } catch (err) {
    self.postMessage({ id: data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
