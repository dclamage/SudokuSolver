import { connectionCheck, type LinkInput } from "./linked.js";
import { linkedClue } from "./link-presets.js";
import type { ElementSpec, Puzzle } from "./model.js";

export type Source = Extract<LinkInput["read"], "digit" | "visit" | "field">;
export function states(p: Puzzle, read: Source) {
  if (read === "visit") return ["Visited", "Unvisited"];
  switch (p.field?.kind) {
    case "stars":
      return ["Star", "Empty"];
    case "snake":
      return ["Snake", "Egg"];
    default:
      return ["Dark", "Light"];
  }
}

export function connectionClue(p: Puzzle, read: Source, values: number[], cells: number[], target?: number) {
  const all = cells.length === p.n * p.n;
  const digits = values.join(", ");
  const name =
    read === "digit" ? "digits " + digits : states(p, read)[values[0] - 1].toLowerCase() + " cells";
  const subject = read === "digit" ? "Cells containing " + digits : name[0].toUpperCase() + name.slice(1);
  const e = linkedClue(
    "Connected " + name,
    (all ? subject : "Within the marked area, " + subject.toLowerCase()) +
      " form one nonempty orthogonally connected region" +
      (target === undefined ? "." : " of exactly " + target + (target === 1 ? " cell." : " cells.")),
    [cells],
    "connected(A," + values.join(",") + ")" + (target === undefined ? "" : " == " + target),
    "",
    [all ? "none" : "cage"],
    [],
    [read],
  );
  return e;
}

// Only reopen a plain, generated rule in the quick editor. Custom text,
// additional inputs, styling and saved library rules keep the full editor.
export function plainConnection(p: Puzzle, e: ElementSpec) {
  const link = e.linked;
  if (!link || link.unknowns || link.inputs.length !== 1 || e.library) return;
  const parsed = connectionCheck(link.checks);
  const input = link.inputs[0];
  if (
    !parsed ||
    parsed.input !== 0 ||
    input.read === "step" ||
    input.read === "border" ||
    input.read === "region" ||
    (input.read !== "digit" && parsed.values.length !== 1)
  )
    return;
  const standard = connectionClue(p, input.read, parsed.values, e.cells, parsed.target);
  const original = standard.linked!.inputs[0];
  if (
    e.label === standard.label &&
    e.description === standard.description &&
    input.shape === original.shape &&
    input.color === original.color &&
    input.indices.every((v, i) => v === i) &&
    input.indices.length === e.cells.length
  )
    return { ...parsed, read: input.read };
}
