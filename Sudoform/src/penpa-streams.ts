import { standalone } from "./fields.js";
import { validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { checkAnswer, entries, guard } from "./penpa-layout.js";
import { readRuns } from "./streams.js";

function position(data: PenpaData, k: string) {
  const { n, origin, stride, plane } = data;
  if (!/^\d+$/.test(k) || +k >= plane) return;
  const x = +k % stride,
    y = Math.floor(+k / stride);
  if (x < 2 || y < 2) return;
  const dx = x - (origin % stride),
    dy = y - Math.floor(origin / stride);
  if (dx < 0 && dy >= 0 && dy < n) return { line: dy, distance: -dx };
  if (dy < 0 && dx >= 0 && dx < n) return { line: n + dx, distance: -dy };
}

// One number per side could be Skyscrapers. Never infer the genre from
// which answer checks happen to be present.
export function canBeStreams(data: PenpaData) {
  const values = entries(data, "number");
  return values.some(([k, v]) => {
    const at = position(data, k);
    return (
      at &&
      Array.isArray(v) &&
      (v[0] === "?" || v[0] === "*" || at.distance > 1 || /\bcross the streams\b/i.test(data.title))
    );
  });
}

export function penpaStreams(data: PenpaData) {
  guard(data, ["number", "lineE", "deletelineE", "freelineE"]);
  let formatting = false;
  for (const layer of ["lineE", "deletelineE", "freelineE"]) {
    const styles = layer === "deletelineE" ? [1] : layer === "lineE" ? [2, 80] : [80];
    for (const [edge, style] of entries(data, layer)) {
      if (!/^\d+,\d+$/.test(edge) || typeof style !== "number" || !styles.includes(style))
        throw Error("Use ordinary grid and margin strokes around the run clues.");
      formatting = true;
    }
  }
  const p = standalone("streams", data.n),
    f = p.field!;
  if (f.kind !== "streams") throw Error("Choose Cross the Streams.");
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  const lines = f.runs.map(() => new Map<number, string>());
  for (const [k, v] of entries(data, "number")) {
    const at = position(data, k);
    if (
      !at ||
      !Array.isArray(v) ||
      v[1] !== 1 ||
      v[2] !== "1" ||
      typeof v[0] !== "string" ||
      !/^(?:\d{1,2}|[?*])$/.test(v[0]) ||
      lines[at.line].has(at.distance)
    )
      throw Error("Use one plain run length, ? or * per cell above or to the left of the grid.");
    lines[at.line].set(at.distance, v[0]);
  }
  lines.forEach((line, i) => {
    const sequence = [];
    for (let k = line.size; k > 0; k--) {
      const token = line.get(k);
      if (!token) throw Error("Run clues must be contiguous against the edge of the grid.");
      sequence.push(token);
    }
    f.runs[i] = readRuns(sequence.join(" "), data.n);
  });
  if (!f.runs.some(Boolean)) throw Error("No run clues found.");
  validate(p);
  return { p, checked: checkAnswer(data, p), formatting };
}
