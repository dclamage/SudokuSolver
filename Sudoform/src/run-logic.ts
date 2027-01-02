import type { CountMove } from "./count-logic.js";
import { runCells, runTransitions, streamStrip, type Streams } from "./streams.js";
import { rc } from "./model.js";

export interface RunProof {
  line: number;
  count: number;
  patterns: number[];
  rejected?: boolean[];
  across?: number;
  target?: number[][];
}
export interface RunMove extends CountMove {
  proof?: RunProof;
}

const limit = 6;
export const lineName = (n: number, i: number) => (i < n ? "Row " : "Column ") + (1 + (i % n));

// Determinize only the reachable prefixes. Even if a wildcard accepts
// a word in several ways, there is exactly one path per color sequence.
// This work is requested by the hint dialog, never by search.
export function linePatterns(clue: string, marks: number[]) {
  const n = marks.length;
  const { accept, whiteStay, whiteNext, whiteBack, darkStay, darkNext, darkSkip } = runTransitions(n, clue);
  const memo = Array.from({ length: n }, () => new Map<number, number>());
  const support = new Uint8Array(n);
  function next(k: number, state: number, color: number) {
    if (marks[k] && marks[k] !== color) return 0;
    return color === 1
      ? (state & darkStay) | ((state & darkNext) << 1) | ((state & darkSkip) << 2)
      : (state & whiteStay) | ((state & whiteNext) << 1) | ((state & whiteBack) >>> 1);
  }
  function ways(k: number, state: number): number {
    if (!state) return 0;
    if (k === n) return Number(!!(state & accept));
    const cached = memo[k].get(state);
    if (cached !== undefined) return cached;
    const dark = ways(k + 1, next(k, state, 1));
    const light = ways(k + 1, next(k, state, 2));
    support[k] |= (dark ? 1 : 0) | (light ? 2 : 0);
    memo[k].set(state, dark + light);
    return dark + light;
  }
  const count = ways(0, 1);
  // Select representative placements by rank without listing all 2^n strings.
  const take = Math.min(limit, count);
  const patterns = Array.from({ length: take }, (_, i) => {
    let rank = take === 1 ? 0 : Math.floor((i * (count - 1)) / (take - 1)),
      state = 1,
      word = 0;
    for (let k = 0; k < n; k++) {
      const dark = next(k, state, 1),
        before = ways(k + 1, dark);
      if (rank < before) {
        state = dark;
        word |= 1 << k;
      } else {
        rank -= before;
        state = next(k, state, 2);
      }
    }
    return word;
  });
  return { count, support, patterns };
}

function changes(cells: number[], marks: number[], support: ArrayLike<number>) {
  const dark: number[] = [],
    light: number[] = [];
  cells.forEach((i, k) => {
    if (!marks[i] && support[k] === 1) dark.push(i);
    if (!marks[i] && support[k] === 2) light.push(i);
  });
  return { dark, light };
}

function explain(n: number, line: number, clue: string, marks: number[], count: number) {
  const label = lineName(n, line);
  const empty = marks.every((v) => !v);
  const wildcard = /[?*]/.test(clue);
  const packed = !wildcard && clue.split(" ").reduce((a, v) => a + Number(v) + 1, -1) === n;
  const common =
    count === 1
      ? "Only one placement fits."
      : `Look for positions that stay the same in all ${count} placements.`;
  if (clue === "0")
    return {
      name: "Empty line",
      nudge: `What does the zero in ${label} mean?`,
      reason: `${label} has no dark runs. Every cell must be light.`,
    };
  if (packed && empty)
    return {
      name: "Exact fit",
      nudge: `Add the runs in ${label}, including a gap between neighbors.`,
      reason:
        clue === String(n)
          ? `One run spans the full line of ${n} cells.`
          : `The runs ${clue} with a single light cell between each pair fill all ${n} cells. There is no space left at either end.`,
    };
  if (empty && /^[1-9]\d*$/.test(clue))
    return {
      name: "Run overlap",
      nudge: `Slide the run in ${label} from one end to the other. Which cells stay covered?`,
      reason: `The run of ${clue} can start in ${count} places. Even the two extreme placements both cover ${count === Number(clue) ? `position ${count}` : `positions ${count} through ${clue}`}.`,
    };
  const definition = wildcard
    ? [
        clue.includes("?") ? "Each ? needs one nonempty run." : "",
        clue.includes("*") ? "Each * can take zero or more runs." : "",
      ]
        .filter(Boolean)
        .join(" ") + " "
    : "";
  return {
    name: wildcard ? "Wildcard runs" : count === 1 ? "Finish a line" : "Run overlap",
    nudge: `Fit ${clue} into ${label}. Where can the runs and their gaps go?`,
    reason:
      definition + `Keep the marks in ${label} and leave a light cell between successive runs. ${common}`,
  };
}

export function runSteps(n: number, f: Streams): RunMove[] {
  const moves: RunMove[] = [];
  const lines = f.runs.map((clue, i) => {
    const cells = runCells(n, i),
      marks = cells.map((j) => f.clues[j]);
    if (!clue || clue === "*" || !marks.includes(0)) return;
    const proof = linePatterns(clue, marks);
    const change = changes(cells, f.clues, proof.support);
    if (change.dark.length || change.light.length) {
      const { name, nudge, reason } = explain(n, i, clue, marks, proof.count);
      moves.push({
        anchors: [i],
        premises: marks.join(""),
        focus: cells,
        shared: [],
        ...change,
        reason,
        proof: { line: i, count: proof.count, patterns: proof.patterns },
        derived: { basis: `runs/${n}/${i}/${clue}`, name, label: clue, nudge, cells },
      });
    }
    return { cells, ...proof };
  });
  const square = f.noSquare ?? 1;
  if (square)
    for (let i = 0; i < n * (n - 1); i++) {
      if ((i + 1) % n === 0) continue;
      const cells = [i, i + 1, i + n, i + n + 1],
        marks = cells.map((j) => f.clues[j]);
      const at = marks.indexOf(0);
      if (at < 0) continue;
      const color = marks.find(Boolean);
      if (!color || !(color & square) || marks.filter((v) => v === color).length !== 3) continue;
      const tone = color === 1 ? "dark" : "light",
        target = cells[at];
      moves.push({
        anchors: [],
        premises: marks.join(""),
        focus: cells,
        shared: [],
        dark: color === 2 ? [target] : [],
        light: color === 1 ? [target] : [],
        reason: `Three cells in this 2×2 are already ${tone}. ${rc(target, n)} has to be the other color to avoid a solid ${tone} square.`,
        derived: {
          basis: `square/${n}/${i}/${color}`,
          name: "Avoid a solid square",
          label: "2×2 at " + rc(i, n),
          nudge: "Can the last cell match its three neighbors?",
          cells,
        },
      });
    }
  if (moves.length) return moves;
  // When independent lines stall, project each placement of one line
  // through the crossing clues. A second parallel line must still fit.
  // Do not deduce from a sample: all placements must be present.
  const masks = Uint16Array.from(f.clues, (v) => v || 3);
  const strips = f.runs.map((clue, i) =>
    clue && clue !== "*" ? streamStrip(runCells(n, i), clue) : undefined,
  );
  for (let i = 0; i < lines.length; i++) {
    const from = lines[i];
    if (!from || from.count < 2 || from.count > limit) continue;
    const base = i < n ? 0 : n;
    const projected = from.patterns.map((word) => {
      const b = masks.slice();
      from.cells.forEach((cell, k) => (b[cell] = (word >> k) & 1 ? 1 : 2));
      for (let k = 0; k < n; k++) if (strips[n - base + k]?.filter(b) === false) return;
      return b;
    });
    if (projected.includes(undefined)) continue;
    for (let j = base; j < base + n; j++) {
      const to = lines[j];
      if (j === i || !to) continue;
      const rejected = projected.map((b) => !strips[j]!.filter(b!.slice()));
      if (!rejected.includes(true) || !rejected.includes(false)) continue;
      const support = new Uint8Array(n);
      from.patterns.forEach((word, k) => {
        if (!rejected[k]) for (let a = 0; a < n; a++) support[a] |= (word >> a) & 1 ? 1 : 2;
      });
      const change = changes(from.cells, f.clues, support);
      if (!change.dark.length && !change.light.length) continue;
      const a = lineName(n, i),
        b = lineName(n, j),
        cross = base ? "rows" : "columns";
      const remaining = rejected.filter((v) => !v).length;
      const target = projected.map((b) => to.cells.map((k) => b![k]));
      const cells = [...from.cells, ...to.cells];
      moves.push({
        anchors: [Math.min(i, j), Math.max(i, j)],
        premises: f.clues.join(""),
        focus: cells,
        shared: [],
        ...change,
        proof: { line: i, across: j, patterns: from.patterns, count: from.count, rejected, target },
        reason: `${a} has ${from.count} placements. Follow the crossing ${cross} to ${b}. Each × rules out a placement that leaves no way to fit ${f.runs[j]} there. ${remaining === 1 ? "Only one placement survives." : `The ${remaining} remaining placements agree on some cells.`}`,
        derived: {
          basis: `parallel/${n}/${i}/${j}/${f.runs.join("/")}`,
          name: "Compare parallel lines",
          label: `test ${a}`,
          nudge: `Try placing ${f.runs[i]} in ${a}. What would the crossing ${cross} force in ${b}?`,
          cells,
        },
      });
    }
  }
  return moves;
}
