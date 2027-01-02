import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { cpus } from "node:os";

const [data, solver, output, sample = "400", budget = "1000", edit, cap = "1", offset = "0", given] = process.argv.slice(2);
if (edit && (!["remove", "contradict"].includes(edit) || !Number.isInteger(+cap) || +cap < 1 || +cap > 255))
  throw Error("Use remove or contradict and a candidate count cap from 1 to 255.");
if (!output || ![sample, budget].every((s) => Number.isInteger(+s) && +s > 0))
  throw Error("Supply index, trusted solver, output file, optional sample size and milliseconds per trial.");
if (!Number.isSafeInteger(+offset) || +offset < 0 || (+offset && !edit))
  throw Error("Use a nonnegative sample offset only with a setting benchmark.");
if (given !== undefined && (edit !== "contradict" || +sample !== 1 || !given))
  throw Error("Replay a fixed given on one puzzle in contradict mode.");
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
if (+offset >= population.length) throw Error("The sample offset is outside the benchmark population.");
const results = [];
const run = {
  generated_at,
  started: new Date().toISOString(),
  cpu: cpus()[0].model,
  node: process.version,
  population: population.length,
  budget: +budget,
  repeats: 3,
  ...(edit && { edit, cap: +cap, offset: +offset }),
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
  const prepared = await send({ id, engine, edit, given }, 15000);
  if (!prepared.ready) {
    if (prepared.status === "timeout") return { status: "preparation timeout" };
    return prepared;
  }
  const result = await send({ engine, edit, cap: +cap }, run.budget);
  // Even two timeouts should leave enough information to replay the edit.
  if (prepared.given && result.status === "timeout") result.given = prepared.given;
  return result;
}
try {
  const start = Number(offset);
  for (const [i, r] of population.slice(start, start + Number(sample)).entries()) {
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
        if (result.given) {
          if (row.given && result.given !== row.given) throw Error("Trial changed its wrong given.");
          row.given = result.given;
        }
        if (result.status === "timeout") {
          row[engine] = null;
          continue;
        }
        if (result.status) {
          Object.assign(row, result);
          break rounds;
        }
        if (
          !result.solution ||
          (solution && result.solution !== solution) ||
          (edit === "contradict" && result.group !== "none")
        ) {
          row.status = "mismatch";
          break rounds;
        }
        if (edit) {
          row.group = result.group;
          row.marks = result.marks;
          row.gridGroup = result.gridGroup;
          row.gridMarks = result.gridMarks;
          row.slots = result.slots;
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
if (edit) {
  for (const group of ["multiple", "none", "unique"]) {
    const matches = results.filter((r) => r.group === group && r.status === "matched");
    if (!matches.length) continue;
    const stats = (solver) => {
      const times = matches
        .map((r) => r[solver].toSorted((a, b) => a - b)[Math.floor(run.repeats / 2)])
        .sort((a, b) => a - b);
      const n = times.length;
      const median = (times[Math.floor(n / 2)] + times[Math.floor((n - 1) / 2)]) / 2;
      return [+median.toFixed(3), +times[Math.ceil(n * 0.9) - 1].toFixed(3)];
    };
    console.log(group, matches.length, "median and p90 in ms", { ISS: stats("ISS"), Sudoform: stats("Sudoform") });
  }
  for (const solver of ["ISS", "Sudoform"])
    console.log(solver, "timeouts", results.filter((r) => r[solver] === null).length);
}
const known = ["matched", "timeout", "unsupported", "no edit", "preparation timeout"];
if (results.some((r) => !known.includes(r.status))) process.exitCode = 1;
