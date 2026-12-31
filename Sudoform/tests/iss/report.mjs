import { readFileSync, writeFileSync } from "node:fs";

// Only publish aggregate evidence and per-ID results. No puzzle payloads or author scripts.
const result = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (process.argv[3]) {
  const speed = JSON.parse(readFileSync(process.argv[3], "utf8"));
  if (speed.edit) throw Error("The speed chart requires the original uniqueness benchmark.");
  if (speed.generated_at !== result.generated_at)
    throw Error("Use measurements from the same index snapshot.");
  result.speed = speed;
}
const html = readFileSync(new URL("report.html", import.meta.url), "utf8");
const data = JSON.stringify(result).replaceAll("<", "\\u003c");
writeFileSync(
  "dist/iss-coverage.html",
  html.replace("/* results */", () => data),
);
