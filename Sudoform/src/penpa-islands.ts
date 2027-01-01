import { mineBase } from "./mines.js";
import { blankCircle, circleBase } from "./kurotto.js";
import { standalone } from "./fields.js";
import { validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { checkAnswer, guard, entries } from "./penpa-layout.js";
import { plainNumbers } from "./penpa-numbers.js";

export function canBeMines(data: PenpaData) {
  const labels = entries(data, "number");
  return (
    !!labels.length &&
    !["numberS", "symbol", "lineE", "surface"].some((k) => entries(data, k).length) &&
    labels.every(
      ([key, v]) =>
        String(Number(key)) === key &&
        data.cell(+key) >= 0 &&
        Array.isArray(v) &&
        v.length === 3 &&
        v[1] === 1 &&
        v[2] === "1" &&
        typeof v[0] === "string" &&
        /^[0-8]$/.test(v[0]),
    )
  );
}

export function penpaMines(data: PenpaData) {
  guard(data, ["number"]);
  if (!canBeMines(data)) throw Error("Use ordinary counts from 0 to 8 on the grid.");
  const p = standalone("mines", data.n);
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  for (const [key, v] of entries(data, "number"))
    p.field!.clues[data.cell(+key)] = mineBase + Number((v as string[])[0]);
  validate(p);
  return { p, checked: checkAnswer(data, p) };
}

export function penpaNurikabe(data: PenpaData) {
  guard(data, ["number"]);
  const { n } = data;
  const p = standalone("nurikabe", n),
    clues = p.field!.clues;
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  for (const [id, size] of plainNumbers(data, n * n)) {
    const i = data.cell(id);
    if (i < 0 || clues[i]) throw Error("Place one island size per active cell.");
    clues[i] = size + 3;
  }
  if (!clues.some(Boolean)) throw Error("Choose a drawing with numbered islands.");
  validate(p);
  return { p, checked: checkAnswer(data, p) };
}

export function hasKurottoCircles(data: PenpaData) {
  return (
    entries(data, "symbol").some(([, v]) => Array.isArray(v) && v[1] === "circle_L") ||
    entries(data, "number").some(([, v]) => Array.isArray(v) && v[1] === 6 && v[2] === "1")
  );
}

export function penpaKurotto(data: PenpaData) {
  guard(data, ["number", "symbol"]);
  const { n } = data;
  const p = standalone("kurotto", n),
    clues = p.field!.clues;
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  function inside(key: string) {
    const cell = data.cell(+key);
    if (key !== String(+key) || cell < 0) throw Error("Keep the circles inside the active area.");
    return cell;
  }
  for (const [key, v] of entries(data, "symbol")) {
    if (!Array.isArray(v) || v.length !== 3 || v[0] !== 1 || v[1] !== "circle_L" || v[2] !== 2)
      throw Error("Use ordinary large circles for Kurotto.");
    clues[inside(key)] = blankCircle;
  }
  for (const [key, v] of entries(data, "number")) {
    const i = inside(key);
    if (
      !Array.isArray(v) ||
      v.length !== 3 ||
      typeof v[0] !== "string" ||
      !(
        (v[1] === 6 && v[2] === "1") ||
        (v[1] === 1 && clues[i] === blankCircle && ["1", "10"].includes(v[2]))
      )
    )
      throw Error("Put each Kurotto count in a circle.");
    if (v[0] === "") {
      clues[i] = blankCircle;
      continue;
    }
    if (!/^(?:0|[1-9]\d*)$/.test(v[0]) || Number(v[0]) >= n * n)
      throw Error("Choose a nonnegative count smaller than the grid area.");
    clues[i] = circleBase + Number(v[0]);
  }
  if (!clues.some(Boolean)) throw Error("Choose a drawing with Kurotto circles.");
  validate(p);
  return { p, checked: checkAnswer(data, p) };
}

// Style 6 is a circled number. Positive counts alone cannot tell a
// visibility puzzle from Kurotto. The answer never selects the rules.
export function sightStyle(data: PenpaData) {
  const numbers = entries(data, "number");
  if (!numbers.length || entries(data, "symbol").length || entries(data, "lineE").length) return;
  let style: 1 | 6 | undefined;
  for (const [id, v] of numbers) {
    if (
      !/^\d+$/.test(id) ||
      String(+id) !== id ||
      data.cell(+id) < 0 ||
      !Array.isArray(v) ||
      v.length !== 3 ||
      (v[1] !== 1 && v[1] !== 6) ||
      (style !== undefined && v[1] !== style) ||
      v[2] !== "1" ||
      typeof v[0] !== "string" ||
      !/^[1-9]\d*$/.test(v[0]) ||
      +v[0] > 2 * data.n - 1
    )
      return;
    style = v[1];
  }
  return style;
}

export function penpaSight(data: PenpaData, kind: "cave" | "kuromasu") {
  guard(data, ["number"]);
  const style = sightStyle(data);
  if (!style) throw Error("Use plain or circled sight counts within the grid.");
  const p = standalone(kind, data.n),
    f = p.field!;
  if (f.kind !== "cave" && f.kind !== "kuromasu") throw Error("Choose Cave or Kuromasu.");
  if (data.title) p.title = data.title.slice(0, 100);
  p.author = data.author.slice(0, 100);
  f.circled = style === 6;
  for (const [id, v] of entries(data, "number")) {
    const i = data.cell(+id);
    if (f.clues[i]) throw Error("Use one sight count per cell.");
    f.clues[i] = 3 + Number((v as string[])[0]);
  }
  validate(p);
  return { p, checked: checkAnswer(data, p) };
}
