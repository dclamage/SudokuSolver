import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("timing reports keep candidate tasks separate and reject different samples", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "sudoform-report-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "dist"));
  const file = (name, data) => {
    writeFileSync(join(cwd, name), JSON.stringify(data));
    return name;
  };
  const report = fileURLToPath(new URL("./iss/report.mjs", import.meta.url));
  function run(...args) {
    execFileSync(process.execPath, [report, ...args], { cwd, stdio: "pipe" });
    const html = readFileSync(join(cwd, "dist/iss-coverage.html"), "utf8");
    const json = html.split('id="results" type="application/json">')[1].split("</script>")[0];
    return JSON.parse(json);
  }
  const audit = file("audit", { generated_at: "snapshot", results: [] });
  const attempt = (name, status, limit = 1000, expected = 1) =>
    file(name, { generated_at: "snapshot", limit, results: [{ id: "a", expected, status }] });
  const base = attempt("base", "timeout");
  const again = attempt("again", "timeout", 10000);
  const solved = attempt("solved", "matched", 300000);
  assert.equal(run(audit, "--build=abc1234").build, "abc1234");
  assert.throws(() => run(audit, "--build=bad"), /revision/);
  assert.throws(() => run(audit, "--build=abc1234", "--build=abc5678"), /revision/);
  const reportWithRetries = run(base, "--retry=" + again, "--retry=" + solved);
  assert.deepEqual(reportWithRetries.passes, [
    { limit: 1000, matched: 0 },
    { limit: 10000, matched: 0 },
    { limit: 300000, matched: 1 },
  ]);
  assert.deepEqual(reportWithRetries.results, [{ id: "a", expected: 1, status: "matched", retry: 300000 }]);
  assert.deepEqual(reportWithRetries.retries, [{ limit: 10000, count: 1 }, { limit: 300000, count: 1 }]);
  assert.throws(() => run(audit, "--retry=" + solved), /unresolved/);
  assert.throws(() => run(base, "--retry=" + solved, "--retry=" + again), /unresolved/);
  assert.throws(() => run(base, "--retry=" + attempt("bad", "matched", 10000, 2)), /expected count/);
  const sample = { generated_at: "snapshot", results: [{ id: "a" }, { id: "b" }] };
  const speed = file("speed", sample);
  const edited = { ...sample, edit: "remove", cap: 8 };
  const counts = file("counts", edited);
  assert.deepEqual(run(audit, speed).speed, sample);
  const { speed: original, setting } = run(audit, speed, counts);
  assert.deepEqual(original, sample);
  assert.deepEqual(setting, { "remove-8": edited });
  assert.throws(() => run(audit, counts), /uniqueness/);
  assert.throws(() => run(audit, speed, counts, counts), /Duplicate/);
  for (const change of [
    { generated_at: "other" },
    { results: sample.results.toReversed() },
    { results: sample.results.slice(1) },
  ]) {
    assert.throws(() => run(audit, speed, file("other", { ...edited, ...change })), /same sample/);
  }
});
