import type { Move, Position } from "./logic.js";
import { type Puzzle, nameOf, ruleFor } from "./model.js";
import { compileElement, digits, type Rule } from "./rules.js";
import { exteriorKinds, exteriorRay, squareName, variableClue } from "./exterior.js";

export function exteriorMoves(p: Puzzle, s: Position, moves: Move[]) {
  const x = p.exterior!,
    n = p.n;
  const name = (i: number) => squareName(n, i);
  const shown = (i: number) => (!p.perimeterFog && i >= n * n) || !s.visible || s.visible.includes(i);
  function probe(rules: Rule[], focus: number[], title: string, why: string) {
    if (!focus.every(shown)) return;
    const b = Uint16Array.from(s.masks);
    let changed = true;
    while (changed) {
      const before = b.slice();
      for (const rule of rules) if (!rule.filter(b)) throw Error(`Contradiction in ${title}.`);
      changed = focus.some((i) => b[i] !== before[i]);
    }
    const remove: Move["remove"] = [];
    for (const i of focus) if (b[i] !== s.masks[i]) remove.push([i, s.masks[i] & ~b[i]]);
    if (!remove.length) return;
    const i = remove[0][0];
    moves.push({
      title,
      focus,
      remove,
      reason: why + ` This leaves ${digits(b[i]).join(" or ")} at ${name(i)}.`,
    });
  }
  for (const cell of x.cells) {
    if (cell.kind === "free") continue;
    const ray = exteriorRay(n, cell.id, cell.direction);
    const first = ray[0];
    let why = `Read from ${name(first)} toward ${name(ray.at(-1)!)}. The clue at ${name(cell.id)} must match this line.`;
    if (cell.kind === "room") {
      const positions = digits(s.masks[first])
        .filter((d) => d <= ray.length)
        .map((d) => `${d} → ${name(ray[d - 1])}`);
      why = `The first digit at ${name(first)} chooses which cell equals ${name(cell.id)}. ${positions.join(", ")}.`;
    }
    probe([variableClue(p, cell, cell.id)], [cell.id, ...ray], exteriorKinds[cell.kind], why);
  }
  for (const path of x.paths) {
    probe(
      compileElement(p, path),
      path.cells,
      nameOf(path),
      ruleFor(path, p) + " Read through " + path.cells.map(name).join(" → ") + ".",
    );
  }
}
