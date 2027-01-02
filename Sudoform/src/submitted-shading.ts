import { hasSight } from "./sight-lines.js";
import { Engine } from "./engine.js";
import type { Puzzle } from "./model.js";

// An explicit Check can submit the set of dark cells as an answer. Test
// that exact set before looking for an extension. The first solution of
// an open puzzle may contain more dark cells than the submitted answer.
export function submittedShading(p: Puzzle) {
  const f = p.field;
  if (
    !f ||
    (!hasSight(f.kind) &&
      f.kind !== "mines" &&
      f.kind !== "tapa" &&
      f.kind !== "streams" &&
      f.kind !== "template" &&
      f.kind !== "aqre" &&
      f.kind !== "lits" &&
      f.kind !== "nurikabe" &&
      f.kind !== "kurotto") ||
    (f.kind !== "mines" && !(f.kind === "streams" && f.allowEmpty) && !f.clues.includes(1)) ||
    !f.clues.includes(0) ||
    (f.digits && p.givens.includes(0)) ||
    p.exterior?.cells.some((c) => !c.value)
  )
    return;
  const field = { ...f, clues: f.clues.map((v) => v || 2) };
  const answer = new Engine({ ...p, field }).search(1);
  if (answer.count) return { ...answer, shadingComplete: true };
}
