import { readFileSync, writeFileSync } from "node:fs";

// Only publish aggregate evidence and per-ID results. No puzzle payloads or author scripts.
const result = JSON.parse(readFileSync(process.argv[2], "utf8"));
const html = readFileSync(new URL("report.html", import.meta.url), "utf8");
const data = JSON.stringify(result).replaceAll("<", "\\u003c");
writeFileSync(
  "dist/iss-coverage.html",
  html.replace("/* results */", () => data),
);
