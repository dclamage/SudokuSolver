import { repetition } from "./machine-search.js";
import { shadeArea } from "./shading.js";
import { bit, size, type Board, type Rule } from "./rules.js";

// A 2×2 face must contain at least one instance of this color.
// Only collapse these checks when they cover every face.
function faceRules(n: number, rules: Rule[], cells: number[], width: number, color: number) {
  const missing = new Set<string>();
  for (let k = 0; k + width + 1 < cells.length; k++) {
    if ((k + 1) % width === 0) continue;
    missing.add(
      [cells[k], cells[k + 1], cells[k + width], cells[k + width + 1]].sort((a, b) => a - b).join(),
    );
  }
  const result: Rule[] = [];
  for (const r of rules) {
    const e = r.source;
    if (r.segment || e?.kind !== "machine" || e.cells.length !== 4) continue;
    const key = e.cells
      .slice()
      .sort((a, b) => a - b)
      .join();
    if (!missing.has(key)) continue;
    const counter = repetition(e, n);
    if (counter?.mask !== 30 || counter.d !== color) continue;
    missing.delete(key);
    result.push(r);
  }
  return missing.size ? [] : result;
}

// Two complementary connected colors on a rectangular lattice cannot
// cross. A fixed, single-color frame is equivalent to one exterior
// vertex. Retain the variables themselves in the answer and in every
// other rule, including clues which read across the frame.
export function connectedLayers(n: number, rules: Rule[], root: Board) {
  const regions = rules.filter(
    (r) =>
      r.connection?.width &&
      r.connection.separateLayer &&
      r.connection.target === undefined &&
      size[r.connection.mask] === 1,
  );
  if (regions.length < 2) return rules;
  const allowed = root.slice();
  for (const r of rules) {
    const e = r.source;
    if (e?.kind !== "values") continue;
    const mask = e.numbers!.reduce((m, d) => m | bit(d), 0);
    for (const i of r.cells) allowed[i] &= mask;
  }
  const replaced = new Set<Rule>(),
    layers: Rule[] = [];
  for (const a of regions) {
    if (replaced.has(a)) continue;
    const { cells } = a;
    const width = a.connection!.width!;
    const mask = a.connection!.mask;
    const other = regions.find(
      (r) =>
        !replaced.has(r) &&
        r.connection!.width === width &&
        r.connection!.mask !== mask &&
        r.cells.length === cells.length &&
        r.cells.every((i, j) => cells[j] === i && allowed[i] && !(allowed[i] & ~(mask | r.connection!.mask))),
    );
    if (!other) continue;
    const second = other.connection!.mask;
    const interior = (i: number) =>
      i >= width && i < cells.length - width && i % width !== 0 && i % width !== width - 1;
    const first = allowed[cells[0]];
    const frame =
      width >= 4 &&
      cells.length >= 4 * width &&
      size[first] === 1 &&
      cells.every((i, k) => interior(k) || allowed[i] === first);
    const area = frame ? cells.filter((_, k) => interior(k)) : cells;
    const w = frame ? width - 2 : width;
    const dark = frame ? first : mask,
      light = dark === mask ? second : mask;
    const requireLight = faceRules(n, rules, area, w, light),
      requireDark = faceRules(n, rules, area, w, dark);
    const noSquare = (requireLight.length ? 1 : 0) | (requireDark.length ? 2 : 0);
    const layer = shadeArea(w, area, { connected: 3, noSquare, clues: [] }, dark, light, frame);
    replaced.add(a);
    replaced.add(other);
    for (const r of requireLight) replaced.add(r);
    for (const r of requireDark) replaced.add(r);
    layers.push({ ...layer, colorLayer: true });
  }
  return layers.length ? layers.concat(rules.filter((r) => !replaced.has(r))) : rules;
}
