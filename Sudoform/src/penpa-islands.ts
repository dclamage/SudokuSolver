import { standalone } from "./fields.js";
import { validate } from "./model.js";
import type { PenpaData } from "./penpa-data.js";
import { checkAnswer, guard } from "./penpa-layout.js";
import { plainNumbers } from "./penpa-numbers.js";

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
