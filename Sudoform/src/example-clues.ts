import { rectangularNeighbors } from "./connected.js";
import type { Field } from "./fields.js";
import { circleBase } from "./kurotto.js";
import { mineBase, mineCount, mineRing } from "./mines.js";
import { hasSight, sightRays } from "./sight-lines.js";
import { shipPart } from "./pieces.js";

export interface ClueEdit {
  after: number;
  remove?: number;
}

// Compile the geometry once per board. Return the same buffer for each
// completion so a survey can score all positions without per-cell objects.
export function clueProjector(n: number, f: Field) {
  const size = n * n,
    offset = f.digits ? size : 0;
  const islands = f.kind === "nurikabe";
  const values = new Uint16Array(size);
  if (f.kind === "ships" || f.kind === "park") {
    const ships = f.kind === "ships";
    return {
      project(answer: ArrayLike<number>) {
        const occupied = (i: number) => answer[i + offset] === 1;
        for (let i = 0; i < size; i++)
          values[i] = !occupied(i) ? 2 : ships ? shipPart(n, i, occupied) : 1;
        return values;
      },
    };
  }
  if (islands || f.kind === "kurotto") {
    const neighbors = rectangularNeighbors(n);
    const around = Array.from(values, (_, i) => neighbors(i).filter((j) => j >= 0 && j < size));
    const queue = new Uint16Array(size);
    const owner = new Int16Array(size);
    const seen = new Int16Array(size);
    const tone = islands ? 2 : 1;
    return {
      owner,
      project(answer: ArrayLike<number>) {
        owner.fill(-1);
        seen.fill(-1);
        values.fill(islands ? 0 : circleBase);
        for (let root = 0; root < size; root++) {
          if (answer[root + offset] !== tone || owner[root] !== -1) continue;
          let length = 1;
          queue[0] = root;
          owner[root] = root;
          for (let j = 0; j < length; j++)
            for (const i of around[queue[j]]) {
              if (answer[i + offset] !== tone || owner[i] !== -1) continue;
              owner[i] = root;
              queue[length++] = i;
            }
          if (islands) {
            for (let j = 0; j < length; j++) values[queue[j]] = length + 3;
          } else {
            // Each group contributes only once, even when it wraps around
            // several sides of the same circle.
            for (let j = 0; j < length; j++) {
              const dark = queue[j];
              values[dark] = 0;
              for (const i of around[dark]) {
                if (answer[i + offset] !== 2 || seen[i] === root) continue;
                seen[i] = root;
                values[i] += length;
              }
            }
          }
        }
        return values;
      },
    };
  }
  if (f.kind === "mines") {
    const rings = Array.from(values, (_, i) => mineRing(n, i));
    return {
      project(answer: ArrayLike<number>) {
        for (let i = 0; i < size; i++)
          values[i] = answer[i + offset] === 2 ? mineBase + mineCount(rings[i], answer, offset) : 0;
        return values;
      },
    };
  }
  if (!hasSight(f.kind)) throw Error("Choose a numbered shading puzzle.");
  const views = Array.from(values, (_, i) => sightRays(n, i));
  return {
    project(answer: ArrayLike<number>) {
      for (let i = 0; i < size; i++) {
        let v = 0;
        if (answer[i + offset] === 2) {
          v = 4;
          for (const ray of views[i])
            for (const j of ray) {
              if (answer[j + offset] !== 2) break;
              v++;
            }
        }
        values[i] = v;
      }
      return values;
    },
  };
}

// The proposed numbers remain stable through a stroke, even if the worker
// returns a different example while recounting solutions.
export function exampleClues(n: number, f: Field, answer: number[]) {
  const offset = f.digits ? n * n : 0;
  for (let i = offset; i < offset + n * n; i++)
    if (answer[i] !== 1 && answer[i] !== 2) throw Error("Choose a complete shading first.");
  const projector = clueProjector(n, f);
  const values = projector.project(answer);
  const islands = f.kind === "nurikabe";
  const base = f.kind === "kurotto" ? circleBase : 4;
  function edit(clues: number[], cell: number): ClueEdit | undefined {
    if (!values[cell]) return;
    const old = clues[cell];
    if (f.kind === "ships" || f.kind === "park") {
      // A generic occupancy dot can become the exact part in one tap.
      if (old === 1 && f.kind === "ships") return { after: values[cell] };
      return { after: old ? 0 : values[cell] };
    }
    // Keep explicit marks and unnumbered circles intact.
    if (old) return !islands && old >= base ? { after: 0 } : undefined;
    if (!islands) return { after: values[cell] };
    // A second number would split an island. Move its number in one edit.
    const owner = projector.owner!;
    for (let i = 0; i < clues.length; i++)
      if (owner[i] === owner[cell] && clues[i] === values[cell]) return { after: values[cell], remove: i };
  }
  return { answer, islands, edit };
}

export function applyClueEdit(clues: number[], cell: number, change: ClueEdit) {
  if (change.remove !== undefined) clues[change.remove] = 0;
  clues[cell] = change.after;
}
