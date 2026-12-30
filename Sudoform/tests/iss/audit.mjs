import { profile } from "./profile.mjs";
import { Worker } from "node:worker_threads";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { availableParallelism } from "node:os";
const [data, solver, output, limit = "1000", filter] = process.argv.slice(2);
if (!data || !solver || !output || !Number.isInteger(+limit) || +limit < 1)
  throw Error(
    "Supply the ISS index, trusted ISS solver checkout, output file and optional milliseconds per puzzle.",
  );
const index = resolve(data),
  upstream = resolve(solver);
const { rows, generated_at } = JSON.parse(readFileSync(join(index, "data/mappings.json"), "utf8"));
const ids = filter ? new Set(filter.split(",")) : null;
const results = [],
  pending = [];
for (const r of rows) {
  const id = r.puzzle_id;
  if (ids && !ids.has(id)) continue;
  if (!/^[\w-]+(\.\d+)?$/.test(id)) throw Error("Invalid index id");
  const entry = {
    id,
    source: r.status,
    types: [...new Set(r.constraint_types.map((x) => x.split(":")[0]))],
    expected: r.solutions_found,
  };
  results.push(entry);
  if (
    r.status === "validated" &&
    r.search_completed &&
    !r.hit_cap &&
    Number.isInteger(entry.expected) &&
    entry.expected >= 1 &&
    entry.expected <= 10
  )
    pending.push(entry);
  else entry.status = "no completed reference";
}
if (!results.length || (ids && ids.size !== results.length)) throw Error("Check requested puzzle IDs.");
let done = 0;
async function run() {
  let w;
  while (pending.length) {
    const item = pending.shift();
    if (!w) {
      w = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: { index, upstream } });
      await new Promise((resolve, reject) => {
        w.once("error", reject);
        w.once("message", resolve);
      });
    }
    let stage = "ISS or translation";
    const result = await new Promise((resolve, reject) => {
      const end = (result) => {
        clearTimeout(timer);
        w.off("message", receive);
        w.off("error", reject);
        resolve(result);
      };
      const receive = (message) => {
        if (message.stage) stage = message.stage;
        else end(message);
      };
      const timer = setTimeout(() => end({ status: "timeout", stage }), +limit);
      w.on("message", receive);
      w.once("error", reject);
      w.postMessage({ id: item.id, expected: item.expected });
    });
    if (result.status === "timeout") {
      await w.terminate();
      w = null;
    }
    Object.assign(item, result);
    if (["mismatch", "error", "reference drift"].includes(result.status))
      console.log(item.id, result.status, result.reason || item.types.join(" "));
    if (++done % 500 === 0) console.log(done, "checked,", pending.length, "remaining");
  }
  if (w) await w.terminate();
}
await Promise.all(Array.from({ length: Math.min(6, availableParallelism()) }, run));
const stats = await profile(
  index,
  upstream,
  rows.filter((r) => !ids || ids.has(r.puzzle_id)),
);
writeFileSync(output, JSON.stringify({ generated_at, limit: +limit, stats, results }));
console.log(
  Object.fromEntries(Object.entries(Object.groupBy(results, (r) => r.status)).map(([k, v]) => [k, v.length])),
);
if (results.some((x) => ["error", "mismatch", "reference drift"].includes(x.status))) process.exitCode = 1;
