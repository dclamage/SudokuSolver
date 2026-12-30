import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { cpus } from "node:os";

const [data, solver, output, sample = "400", budget = "1000"] = process.argv.slice(2);
if (!output || ![sample, budget].every((s) => Number.isInteger(+s) && +s > 0))
  throw Error("Supply index, trusted solver, output file, optional sample size and milliseconds per trial.");
const index = resolve(data),
  upstream = resolve(solver);
const { rows, generated_at } = JSON.parse(readFileSync(join(index, "data/mappings.json"), "utf8"));
const population = rows
  .filter((r) => r.status === "validated" && r.solutions_found === 1 && r.search_completed && !r.hit_cap)
  .map((r) => ({
    ...r,
    rank: createHash("sha256")
      .update("sudoform-1/" + r.puzzle_id)
      .digest("hex"),
  }))
  .sort((a, b) => a.rank.localeCompare(b.rank));
const results = [];
const run = {
  generated_at,
  started: new Date().toISOString(),
  cpu: cpus()[0].model,
  node: process.version,
  population: population.length,
  budget: +budget,
  repeats: 3,
  results,
};
let worker;
async function send(message, limit) {
  const result = await new Promise((resolve, reject) => {
    const done = (value) => {
      clearTimeout(timer);
      worker.off("message", done);
      worker.off("error", reject);
      resolve(value);
    };
    const timer = setTimeout(() => done({ status: "timeout" }), limit);
    worker.once("message", done);
    worker.once("error", reject);
    if (message) worker.postMessage(message);
  });
  if (result.status === "timeout") {
    await worker.terminate();
    worker = null;
  }
  return result;
}
async function trial(id, engine) {
  if (!worker) {
    worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: { index, upstream } });
    if (!(await send(null, 15000)).ready) throw Error("Worker startup failed");
  }
  const prepared = await send({ id, engine }, 15000);
  if (!prepared.ready) {
    if (prepared.status === "timeout") throw Error("Preparation timed out for " + id);
    return prepared;
  }
  return send({ engine }, run.budget);
}
try {
  for (const [i, r] of population.slice(0, +sample).entries()) {
    const id = r.puzzle_id;
    if (!/^[\w-]+(\.\d+)?$/.test(id)) throw Error("Invalid puzzle ID");
    const row = {
      id,
      types: [...new Set(r.constraint_types.map((x) => x.split(":")[0]))],
      ISS: [],
      Sudoform: [],
    };
    results.push(row);
    let solution;
    rounds: for (let pass = 0; pass <= run.repeats; pass++) {
      const order = (i + pass) % 2 ? ["ISS", "Sudoform"] : ["Sudoform", "ISS"];
      for (const engine of order) {
        if (row[engine] === null) continue;
        const result = await trial(id, engine);
        if (result.status === "timeout") {
          row[engine] = null;
          continue;
        }
        if (result.status) {
          Object.assign(row, result);
          break rounds;
        }
        if (!result.solution || (solution && result.solution !== solution)) {
          row.status = "mismatch";
          break rounds;
        }
        solution = result.solution;
        if (pass) row[engine].push(result.ms);
      }
    }
    row.status ??= row.ISS && row.Sudoform ? "matched" : "timeout";
    if (i % 50 === 49) console.log(i + 1, "sampled");
  }
} finally {
  if (worker) await worker.terminate();
}
writeFileSync(output, JSON.stringify(run));
console.log(
  Object.fromEntries(Object.entries(Object.groupBy(results, (r) => r.status)).map(([k, v]) => [k, v.length])),
);
if (results.some((r) => !["matched", "timeout", "unsupported"].includes(r.status))) process.exitCode = 1;
