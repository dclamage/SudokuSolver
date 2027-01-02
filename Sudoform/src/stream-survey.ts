import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import type { Puzzle } from "./model.js";
import { answerRuns, readRuns, runCells, exactRuns, streamStrip } from "./streams.js";

export interface RunOption {
  clue: string;
  count?: number;
  capped?: boolean;
  intended?: boolean;
}
export interface RunComparison {
  choices: RunOption[];
  pending: number;
}

// List ordered sequences that physically fit, without considering the
// exponentially many placements of their intervening white cells.
function sequences(n: number) {
  const options: string[] = ["0"];
  function add(prefix: string, free: number) {
    for (let length = 1; length <= free; length++) {
      const clue = prefix + length;
      options.push(clue);
      add(clue + " ", free - length - 1);
    }
  }
  add("", n);
  return options;
}

// A replacement can restore previously eliminated layouts. Relax only
// this line, retaining all paint, perpendicular clues and linked digits.
export function compareRuns(
  p: Puzzle,
  line: number,
  cap: number,
  prove = false,
  progress?: (r: RunComparison) => void,
) {
  const { field: f, n } = p;
  if (f?.kind !== "streams" || !Number.isInteger(line) || line < 0 || line >= 2 * n)
    throw Error("Choose a row or column.");
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000) throw Error("Use a cap from 1 to 10,000.");
  const runs = f.runs.slice(),
    prior = runs[line];
  runs[line] = "";
  const q = { ...p, field: { ...f, runs } };
  const cells = runCells(n, line, f.digits ? n * n : 0);
  const { samples, complete } = new Engine(q).sampleSpace(1, 512, 2200);
  const tally = new Map<string, number>();
  for (const a of samples) {
    const key = answerRuns(cells, a);
    tally.set(key, (tally.get(key) || 0) + 1);
  }
  const exact = exactRuns(f);
  const edits = new Set(exact ? [prior, "", "0"] : [prior, "", "*", "?"]);
  if (!exact && prior && prior !== "0") {
    const tokens = prior.split(" ");
    for (let i = 0; i < tokens.length; i++)
      for (const edit of ["?", "*", ""]) {
        const next = tokens.slice();
        next[i] = edit;
        const value = next.filter(Boolean).join(" ");
        // A star may take no space. Requiring an extra run in its
        // place can exceed the physical length of the line.
        if (edit === "?" && tokens[i] === "*") {
          try {
            readRuns(value, n);
          } catch {
            continue;
          }
        }
        if (!value.includes("* *")) edits.add(value);
      }
  }
  const proposed = new Set([...edits, ...tally.keys()]);
  if (!complete) for (const s of sequences(n)) proposed.add(s);
  const result: RunComparison = { choices: [], pending: 0 };
  const knownMask = new Uint16Array((f.digits ? 2 : 1) * n * n);
  // The fast check gives preference to the current line, its wildcard
  // relaxations and observed sequences. Finish checks every other sequence.
  let index = 0;
  const budget = prove ? Infinity : Math.max(300, Math.floor(14000 / Math.min(42, proposed.size)));
  for (const clue of proposed) {
    if (!prove && index >= Math.max(42, edits.size) && !tally.has(clue)) {
      result.pending++;
      continue;
    }
    const option: RunOption = { clue };
    runs[line] = clue;
    let count = tally.get(clue) || 0;
    if (!clue || clue === "*") count = samples.length;
    else if (/[?*]/.test(clue)) {
      const rule = streamStrip(cells, clue);
      for (const answer of samples) {
        for (const i of cells) knownMask[i] = answer[i];
        if (rule.filter(knownMask)) count++;
      }
    }
    if (complete || count > cap) {
      option.count = Math.min(cap, count);
      option.capped = count > cap;
    } else {
      const answer = new Engine(q).boundedSearch(cap, 0, budget);
      option.count = answer?.count;
      option.capped = answer?.capped;
    }
    if (option.count && q.intentions?.length) {
      const goals = intentionRules(q);
      option.intended = new Engine(q, [...goals, ...new Engine(q).rules]).boundedSearch(0, 0, budget)?.capped;
    }
    if (option.count === undefined || (q.intentions?.length && option.count && option.intended === undefined))
      result.pending++;
    if (option.count !== 0 || edits.has(clue)) result.choices.push(option);
    if (++index % 32 === 0) progress?.(result);
  }
  return result;
}
