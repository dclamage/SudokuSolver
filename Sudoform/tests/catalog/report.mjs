import { readFileSync, writeFileSync } from "node:fs";
import { inventory, cases, source } from "./fixtures.mjs";
import { verify } from "./check.mjs";
import "./all.mjs";

const rows = inventory.map(({ id }) => {
  const { oracle, witnesses, ...entry } = cases.get(id);
  return { ...entry, ...verify(cases.get(id)) };
});
for (const type of ["rule", "template"]) {
  const list = rows.filter((r) => r.type === type);
  const tested = list.filter((r) => r.puzzle && r.mode !== "artwork");
  const visual = list.filter((r) => r.mode === "artwork").length;
  console.log(
    `${type}: ${tested.length}/${list.length} rows with solver comparisons, ${visual} artwork, ${list.length - tested.length - visual} reference only. ${tested.reduce((s, r) => s + r.accepted + r.rejected, 0)} checks on complete assignments.`,
  );
}
const data = JSON.stringify({ source, rows }).replaceAll("<", "\\u003c");
if (process.argv.includes("--json")) writeFileSync("dist/compatibility.json", data);
const template = readFileSync(new URL("report.html", import.meta.url), "utf8");
writeFileSync(
  "dist/compatibility.html",
  template.replace("/* results */", () => data),
);
