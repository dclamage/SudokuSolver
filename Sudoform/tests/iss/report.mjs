import { readFileSync, writeFileSync } from "node:fs";

// Only publish aggregate evidence and per-ID results. No puzzle payloads or author scripts.
const [file, ...input] = process.argv.slice(2);
const labels = input.filter((arg) => arg.startsWith("--build="));
if (labels.length > 1 || labels.some((arg) => !/^--build=[a-f0-9]{7,40}$/.test(arg)))
  throw Error("Supply one Git revision for the shared solver build.");
const args = input.filter((arg) => !arg.startsWith("--build="));
const result = JSON.parse(readFileSync(file, "utf8"));
if (labels.length) result.build = labels[0].slice(8);
const retryFiles = args.filter((arg) => arg.startsWith("--retry="));
if (retryFiles.length) {
  const byId = new Map(result.results.map((row) => [row.id, row]));
  if (byId.size !== result.results.length) throw Error("Duplicate puzzle in audit.");
  result.passes = [{ limit: result.limit, matched: result.results.filter((r) => r.status === "matched").length }];
  result.retries = [];
  for (const arg of retryFiles) {
    const run = JSON.parse(readFileSync(arg.slice(8), "utf8"));
    if (run.generated_at !== result.generated_at || !Number.isInteger(run.limit) || run.limit < 1)
      throw Error("Retry runs need a time budget and the same index snapshot.");
    const seen = new Set();
    for (const row of run.results) {
      const old = byId.get(row.id);
      if (seen.has(row.id) || old?.status !== "timeout" || row.expected !== old.expected)
        throw Error("Only retry unresolved timeouts with the original expected count.");
      seen.add(row.id);
      byId.set(row.id, { ...row, retry: run.limit });
    }
    result.passes.push({ limit: run.limit, matched: run.results.filter((r) => r.status === "matched").length });
    result.retries.push({ limit: run.limit, count: run.results.length });
  }
  result.results = [...byId.values()];
}
const [speedPath, ...settings] = args.filter((arg) => !arg.startsWith("--retry="));
if (speedPath) {
  const speed = JSON.parse(readFileSync(speedPath, "utf8"));
  if (speed.edit) throw Error("The speed chart requires the original uniqueness benchmark.");
  if (speed.generated_at !== result.generated_at)
    throw Error("Use measurements from the same index snapshot.");
  result.speed = speed;
  const setting = {};
  for (const file of settings) {
    const run = JSON.parse(readFileSync(file, "utf8"));
    if (!["remove", "contradict"].includes(run.edit) || !Number.isInteger(run.cap) || run.cap < 1)
      throw Error("Expected a candidate benchmark with an edit and cap.");
    if (
      run.generated_at !== result.generated_at ||
      run.results.length !== speed.results.length ||
      run.results.some((r, i) => r.id !== speed.results[i].id)
    )
      throw Error("Compare the same sample and puzzle order across workloads.");
    const key = run.edit + "-" + run.cap;
    if (setting[key]) throw Error("Duplicate candidate benchmark " + key);
    setting[key] = run;
  }
  if (Object.keys(setting).length) result.setting = setting;
}
const html = readFileSync(new URL("report.html", import.meta.url), "utf8");
const data = JSON.stringify(result).replaceAll("<", "\\u003c");
writeFileSync(
  "dist/iss-coverage.html",
  html.replace("/* results */", () => data),
);
