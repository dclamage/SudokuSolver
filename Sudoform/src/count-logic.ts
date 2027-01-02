import {
  countScopes,
  countLayers,
  countMarks,
  layerFor,
  type CountScope,
  type Template,
} from "./puzzle-types.js";

export interface CountMove {
  anchors: number[];
  premises: string;
  focus: number[];
  shared: number[];
  dark: number[];
  light: number[];
  reason: string;
  derived?: {
    basis: string;
    name: string;
    label: string;
    nudge: string;
    cells: number[];
  };
  place?: { cell: number; digit: number };
}

interface Residual {
  anchor: number;
  tone: 1 | 2;
  marks: string;
  open: number[];
  need: number;
}

function remaining(scope: CountScope, known: number[], tone: 1 | 2): Residual {
  const open: number[] = [];
  let need = scope.total;
  for (const cell of scope.cells) {
    if (!known[cell]) open.push(cell);
    else if (known[cell] === 1) need--;
  }
  // Solver quotas are normalized to dark. Explain the clue in its own color.
  return {
    anchor: scope.anchor,
    tone,
    marks: scope.cells.map((i) => known[i]).join(""),
    open,
    need: tone === 1 ? need : open.length - need,
  };
}

// Exact for two binary counts. The shared part can take every integer between
// these bounds. Only a fixed count at an extreme fixes individual cells.
export function countMoves(
  scopes: CountScope[],
  known: number[],
  tones: 1 | 2 | ((anchor: number) => 1 | 2) = 1,
) {
  const moves: CountMove[] = [];
  const open = scopes.map((s) => remaining(s, known, typeof tones === "function" ? tones(s.anchor) : tones));
  for (const a of open) {
    if (a.need < 0 || a.need > a.open.length) return { conflict: [a.anchor], moves: [] };
    if (a.open.length && (!a.need || a.need === a.open.length)) {
      const { tone } = a;
      const color = tone === 1 ? "dark" : "light",
        other = tone === 1 ? "light" : "dark";
      const dark = !!a.need === (tone === 1);
      moves.push({
        anchors: [a.anchor],
        premises: a.marks,
        focus: a.open,
        shared: [],
        dark: dark ? a.open : [],
        light: dark ? [] : a.open,
        reason: a.need
          ? `Every remaining cell must be ${color} to meet the count.`
          : `No more ${color} cells are allowed. Mark the rest ${other}.`,
      });
    }
  }
  // Index by undecided cell. Disjoint neighborhoods cannot force another
  // mark, so no quadratic scan of all clue pairs is needed.
  const byCell: Residual[][] = Array.from({ length: known.length }, () => []);
  for (const next of open) {
    if (!next.open.length) continue;
    const peers = new Set<Residual>();
    for (const cell of next.open) {
      for (const prior of byCell[cell]) peers.add(prior);
      byCell[cell].push(next);
    }
    for (const prior of peers) {
      const tone = prior.tone === next.tone ? prior.tone : 1;
      const color = tone === 1 ? "dark" : "light";
      const a = prior.tone === tone ? prior : { ...prior, need: prior.open.length - prior.need };
      const b = next.tone === tone ? next : { ...next, need: next.open.length - next.need };
      const shared = a.open.filter((i) => b.open.includes(i));
      const onlyA = a.open.filter((i) => !b.open.includes(i)),
        onlyB = b.open.filter((i) => !a.open.includes(i));
      const low = Math.max(0, a.need - onlyA.length, b.need - onlyB.length);
      const high = Math.min(shared.length, a.need, b.need);
      const anchors = [a.anchor, b.anchor];
      if (low > high) return { conflict: anchors, moves: [] };
      if (low !== high || !a.need || !b.need || a.need === a.open.length || b.need === b.open.length)
        continue;
      const dark: number[] = [],
        light: number[] = [];
      const force = (cells: number[], n: number) => {
        if (!n) (tone === 1 ? light : dark).push(...cells);
        else if (n === cells.length) (tone === 1 ? dark : light).push(...cells);
      };
      force(shared, low);
      force(onlyA, a.need - low);
      force(onlyB, b.need - low);
      if (!dark.length && !light.length) continue;
      const bound = a.need - onlyA.length === low ? a : b;
      const limit = bound === a ? b : a;
      const outside = bound.open.length - shared.length;
      const converted = prior.tone !== tone ? prior : next.tone !== tone ? next : undefined;
      const intro = converted
        ? `The light count needs ${converted.need} light out of ${converted.open.length} open cells, so ${converted.open.length - converted.need} must be dark. `
        : "";
      let reason = intro;
      if (!onlyA.length || !onlyB.length) {
        const larger = onlyA.length ? a : b;
        const rest = larger.open.length - shared.length;
        const outsideColor = larger.need === low ? (tone === 1 ? "light" : "dark") : color;
        reason += `All ${shared.length} open cells of the smaller count are shared. Exactly ${low} must be ${color}. The larger count needs ${larger.need} more ${color} in total, so ${rest === 1 ? "its only other cell" : `its ${rest} other cells`} must be ${outsideColor}.`;
      } else {
        reason += `One count needs ${bound.need} more ${color} ${bound.need === 1 ? "cell" : "cells"} but has only ${outside} outside the overlap. At least ${low} must be shared. The other count allows at most ${limit.need}, so exactly ${low} must be shared.`;
      }
      moves.push({
        anchors,
        premises: a.marks + b.marks,
        focus: [...a.open, ...onlyB],
        shared,
        dark,
        light,
        reason,
      });
    }
  }
  return { conflict: [] as number[], moves };
}
export function templateMoves(n: number, f: Template & { clues: number[] }) {
  const height = f.clues.length / n;
  const layers = countLayers(n, f.definition, height);
  return countMoves(
    countScopes(n, f, height),
    countMarks(n, f),
    (anchor) => layerFor(layers, anchor).tool.tone,
  );
}
type HintSource = Partial<Pick<Template, "tips">>;
export function tipFor(f: HintSource, move: CountMove) {
  return f.tips?.find(
    (t) =>
      t.basis === move.derived?.basis &&
      t.premises === move.premises &&
      t.anchors.join() === move.anchors.join(),
  )?.text;
}
export function setTip(f: HintSource, move: CountMove, text: string) {
  const next = (f.tips ?? []).filter(
    (t) =>
      t.basis !== move.derived?.basis ||
      t.premises !== move.premises ||
      t.anchors.join() !== move.anchors.join(),
  );
  if (text.trim()) {
    if (text.trim().length > 400) throw Error("Use up to 400 characters for the hint.");
    if (next.length >= 256) throw Error("Save at most 256 setter hints.");
    next.push({
      anchors: move.anchors.slice(),
      premises: move.premises,
      text: text.trim(),
      ...(move.derived ? { basis: move.derived.basis } : {}),
    });
  }
  f.tips = next;
}
