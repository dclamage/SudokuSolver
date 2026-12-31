import { readFileSync, writeFileSync } from "node:fs";

// Only publish aggregate evidence and per-ID results. No puzzle payloads or author scripts.
const result = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (process.argv[3]) {
  const speed = JSON.parse(readFileSync(process.argv[3], "utf8"));
  if (speed.edit) throw Error("The speed chart requires the original uniqueness benchmark.");
  if (speed.generated_at !== result.generated_at)
    throw Error("Use measurements from the same index snapshot.");
  result.speed = speed;
  const setting = {};
  for (const file of process.argv.slice(4)) {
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
