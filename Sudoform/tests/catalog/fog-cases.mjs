import assert from "node:assert/strict";
import { blank, range, validate } from "../../dist/model.js";
import { scl } from "../../dist/scene.js";
import { spot } from "../../dist/exterior.js";
import { Engine } from "../../dist/engine.js";

const solution = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
export function fogCase(id) {
  if (id !== 56 && id !== 72) return;
  const p = blank(4);
  p.givens = solution.slice();
  if (id === 56) {
    p.givens[5] = p.givens[6] = 0;
    p.perimeterFog = true;
    p.elements = [
      { kind: "light", cells: [5, 6, 9, 10] },
      { kind: "sky", cells: [0, 4, 8, 12], value: 3 },
      {
        kind: "reveal",
        triggers: 2,
        cells: [5, 6, spot(4, -1, 0), ...range(16).filter((i) => ![5, 6, 9, 10].includes(i))],
      },
    ];
  } else {
    p.givens[0] = 0;
    p.elements = [
      { kind: "light", cells: range(16).filter((i) => i !== 4 && i !== 9) },
      { kind: "reveal", cells: [0, 4, 9] },
      { kind: "line", cells: [4, 9], color: "#ef0066", width: 16 },
    ];
  }
  return { mode: "artwork", layout: validate(p) };
}

// Read the emitted geometry independently of the renderer. Sample round
// strokes in both neighboring corners as well as the two connected cells.
function ink(lines, y, x) {
  return lines.some(({ wayPoints: points, thickness }) =>
    points.slice(1).some(([b, a], k) => {
      const [r, c] = points[k],
        dx = a - c,
        dy = b - r;
      const t = Math.max(0, Math.min(1, ((y - r) * dy + (x - c) * dx) / (dx * dx + dy * dy)));
      return Math.hypot(y - r - t * dy, x - c - t * dx) <= thickness / 128;
    }),
  );
}
export function artwork(id, p) {
  const result = new Engine(p).search(2);
  assert.equal(result.count, 1);
  assert.deepEqual(result.solution, solution);
  const data = scl(p, result.solution);
  if (id === 56) {
    assert.equal(data.cells.length, 6);
    assert.ok(data.foglight.every(([r, c]) => r > 0 && r < 5 && c > 0 && c < 5));
    assert.equal(data.triggereffect[0].trigger.cell, "r3c3r3c4");
    assert.ok(data.triggereffect[0].effect.cells.includes("r1c2"));
    assert.ok(data.overlays.some((o) => o.text === "3" && o.center[0] < 1));
    const bitmap = Array(16).fill(0);
    for (const [r, c] of data.foglight) bitmap[4 * (r - 1) + c - 1] = 1;
    return (a) => a.every((d, i) => d === bitmap[i]);
  }
  const lines = data.lines.filter((l) => l.color === "#ef0066");
  assert.ok(lines.length);
  assert.ok(data.foglight.some(([y, x]) => y === 1 && x === 1));
  assert.ok(!data.foglight.some(([y, x]) => (y === 1 && x === 0) || (y === 2 && x === 1)));
  for (let i = 1; i <= 12; i++)
    for (let j = 1; j <= 12; j++)
      for (const sign of [-1, 1])
        assert.ok(
          !ink(lines, 2 + (sign * i) / 128, 1 - (sign * j) / 128),
          "A neighboring corner reveals the diagonal",
        );
  const untrimmed = scl({ ...p, trimFog: false }, solution).lines;
  assert.ok(ink(untrimmed, 1.96, 1.04), "Control must show leaking ink");
  const absent = scl({ ...p, elements: p.elements.filter((e) => e.kind !== "line") }, solution).lines;
  const covered = scl(p, solution),
    uncovered = scl({ ...p, elements: [...p.elements, { kind: "light", cells: [4, 9] }] }, solution);
  return ([lit, line, drawn]) => {
    const output = lit ? uncovered : covered;
    const visible = output.foglight.some(([r, c]) => r === 1 && c === 0);
    const present = ink(line ? lines : absent, 1.75, 0.75);
    return drawn === Number(visible && present);
  };
}
