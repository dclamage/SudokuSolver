import { standalone } from "./fields.js";
import { validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { guard, entries, areas, checkAnswer } from "./penpa-layout.js";

function count(data: PenpaData, id: string, v: unknown, small: boolean) {
  if (!/^(0|[1-9]\d*)$/.test(id) || !Number.isSafeInteger(+id)) return;
  const cell = data.cell(small ? +id / 4 - data.plane : +id);
  if (
    cell < 0 ||
    !Array.isArray(v) ||
    v[1] !== 1 ||
    typeof v[0] !== "string" ||
    !/^(0|[1-9]\d*)$/.test(v[0]) ||
    (small ? v.length !== 2 : v.length !== 3 || v[2] !== "1")
  )
    return;
  return { cell, value: Number(v[0]) };
}

export function canBeAqre(data: PenpaData) {
  const edges = entries(data, "lineE");
  if (!edges.some(([, v]) => v === 21) || edges.some(([, v]) => v !== 21 && v !== 80)) return false;
  if (entries(data, "symbol").length || entries(data, "surface").length) return false;
  const small = entries(data, "numberS"),
    normal = entries(data, "number");
  return (
    !!(small.length + normal.length) &&
    small.every(([k, v]) => count(data, k, v, true)) &&
    normal.every(([k, v]) => count(data, k, v, false))
  );
}

export function penpaAqre(data: PenpaData) {
  guard(data, ["number", "numberS", "lineE"]);
  if (!entries(data, "lineE").length) throw Error("Use an outlined Aqre drawing.");
  const p = standalone("aqre", data.n),
    f = p.field!;
  if (f.kind !== "aqre") throw Error("Choose Aqre.");
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  f.areas = areas(data).regions;
  for (const layer of ["number", "numberS"]) {
    for (const [k, v] of entries(data, layer)) {
      const clue = count(data, k, v, layer === "numberS");
      if (!clue || f.counts[clue.cell] !== -1) throw Error("Use one ordinary or upper-left count per room.");
      f.counts[clue.cell] = clue.value;
    }
  }
  validate(p);
  return { p, checked: checkAnswer(data, p) };
}
