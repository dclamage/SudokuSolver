import { blank, range, validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { entries, guard } from "./penpa-layout.js";
import { plainNumbers, readNumbers } from "./penpa-numbers.js";

export const skyRules =
  "Use each height from 1 to the grid size once in each row and column. Each outside clue counts buildings visible from that side. Taller buildings hide shorter ones beyond them.";

export function hasSkyMargin(data: PenpaData) {
  if (entries(data, "symbol").length) return false;
  const numbers = entries(data, "number");
  if (!numbers.length || !numbers.every(([id, v]) => +id < data.plane && Array.isArray(v) && v[2] === "1"))
    return false;
  return (
    numbers.some(([id]) => data.cell(+id) < 0) ||
    (!!entries(data, "lineE").length && !!entries(data, "deletelineE").length)
  );
}

// Some drawings include a ring of active cells around an inset board.
// Recognize it only when its inner frame and every erased side coincide
// exactly. In particular, never discard internal walls or a partial ring.
function framing(data: PenpaData, inset: number, n: number, origin: number) {
  const { plane, stride } = data;
  const vertex = (x: number, y: number) => origin + plane - stride - 1 + y * stride + x;
  const key = (a: number, b: number) => Math.min(a, b) + "," + Math.max(a, b);
  function perimeter(offset: number) {
    const sides = new Set<string>();
    for (let i = -offset; i < n + offset; i++)
      for (const j of [-offset, n + offset]) {
        sides.add(key(vertex(i, j), vertex(i + 1, j)));
        sides.add(key(vertex(j, i), vertex(j, i + 1)));
      }
    return sides;
  }
  function verify(layer: string, sides: Set<string>, styles: number[]) {
    for (const [edge, style] of entries(data, layer)) {
      const [a, b] = edge.split(",").map(Number);
      if (
        !/^\d+,\d+$/.test(edge) ||
        typeof style !== "number" ||
        !styles.includes(style) ||
        !sides.delete(key(a, b))
      )
        throw Error("Use just a rectangular frame around the Skyscrapers grid.");
    }
    if (sides.size) throw Error("The border of the Skyscrapers grid is incomplete.");
  }
  if (inset || entries(data, "lineE").length) verify("lineE", perimeter(0), [2, 21]);
  const erased = inset ? perimeter(1) : new Set<string>();
  if (inset)
    for (let k = 0; k <= n; k++)
      for (const d of [-1, n]) {
        erased.add(key(vertex(k, d), vertex(k, d + 1)));
        erased.add(key(vertex(d, k), vertex(d + 1, k)));
      }
  verify("deletelineE", erased, [1]);
}

export function penpaSky(data: PenpaData) {
  guard(data, ["lineE", "deletelineE", "number"]);
  const { stride, answer } = data;
  const inset = entries(data, "deletelineE").length ? 1 : 0;
  const origin = data.origin + inset * (stride + 1);
  const n = data.n - 2 * inset;
  if (n < 4) throw Error("Use at least a 4×4 playing area.");
  framing(data, inset, n, origin);
  const x0 = origin % stride,
    y0 = Math.floor(origin / stride);
  const height = data.plane / stride;
  const cell = (id: number) => {
    const x = (id % stride) - x0,
      y = Math.floor(id / stride) - y0;
    return x >= 0 && x < n && y >= 0 && y < n ? y * n + x : -1;
  };
  const p = blank(n);
  p.houses = { rows: true, columns: true, regions: false };
  p.regions.fill(0);
  p.title = data.title.slice(0, 100) || "Skyscrapers";
  p.author = data.author.slice(0, 100);
  const rays = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const row = range(n).map((j) => i * n + j),
      column = range(n).map((j) => j * n + i);
    if (x0 > 2) rays.set(origin + i * stride - 1, row);
    if (x0 + n < stride - 2) rays.set(origin + i * stride + n, row.slice().reverse());
    if (y0 > 2) rays.set(origin - stride + i, column);
    if (y0 + n < height - 2) rays.set(origin + n * stride + i, column.slice().reverse());
  }
  for (const [id, value] of plainNumbers(data, n)) {
    const i = cell(id);
    if (i >= 0) p.givens[i] = value;
    else {
      const cells = rays.get(id);
      if (!cells) throw Error("Place each view directly beside a row or column, away from the corners.");
      p.elements.push({ kind: "sky", cells, value });
    }
  }
  if (!p.elements.length) throw Error("No outside clues found.");
  validate(p);
  if (answer === undefined) return { p, checked: false };
  if (
    !Array.isArray(answer) ||
    answer.length !== 6 ||
    answer.some((row, i) => !Array.isArray(row) || (i !== 4 && row.length))
  )
    throw Error("Use a Skyscrapers answer with only the number layer.");
  const values = readNumbers(answer[4], cell, p.givens, n);
  const ids = range(n);
  for (const i of ids) {
    if (
      new Set(ids.map((j) => values[n * i + j])).size !== n ||
      new Set(ids.map((j) => values[n * j + i])).size !== n
    )
      throw Error("Each row and column of the answer must have distinct heights.");
  }
  for (const clue of p.elements) {
    let high = 0,
      visible = 0;
    for (const i of clue.cells)
      if (values[i] > high) {
        high = values[i];
        visible++;
      }
    if (visible !== clue.value)
      throw Error("An outside clue disagrees with the visible buildings in the answer.");
  }
  return { p, checked: true };
}
