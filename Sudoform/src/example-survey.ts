import { Engine } from "./engine.js";
import { intentionRules } from "./intentions.js";
import { type ClueEdit, applyClueEdit, clueProjector, exampleClues } from "./example-clues.js";
import type { Puzzle } from "./model.js";

export type ClueImpact = { count?: number; capped?: boolean } | null;

// Request diversity only when the setter asks for examples. The public
// search result and its samples also serve Forced, so leave both untouched.
export function guideExamples(p: Puzzle, publicSamples?: number[][]) {
  const f = p.field!;
  const base = new Engine(p);
  const e = publicSamples ? base : new Engine(p, [...intentionRules(p), ...base.rules]);
  const offset = f.digits ? f.clues.length : 0;
  const choices: { score: number; answer: number[] }[] = [];
  const seen = new Set<string>();
  for (const answer of [...e.variedSamples(1, 8), ...(publicSamples ?? [])]) {
    const layout = answer.slice(offset, offset + f.clues.length);
    const key = layout.join("");
    if (seen.has(key)) continue;
    seen.add(key);
    let editable = 0,
      dark = 0;
    for (let i = 0; i < layout.length; i++) {
      if (layout[i] === 1) dark++;
      else if (!f.clues[i]) editable++;
    }
    // Favor a mixture of light and dark, with room to add clues.
    const score = Math.min(editable, 2 * dark) + editable / 4;
    choices.push({ score, answer });
  }
  if (!choices.length) {
    const answer = e.firstAnswer();
    return answer.length ? [answer] : [];
  }
  return choices
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((c) => c.answer);
}

export function exampleSurvey(
  p: Puzzle,
  answer: number[],
  cap: number,
  prove = false,
  update?: (rows: ClueImpact[]) => void,
) {
  const { n, field: f } = p;
  if (!f || !Number.isInteger(cap) || cap < 1 || cap > 10000)
    throw Error("Choose a numbered grid and a cap from 1 to 10,000.");
  const plan = exampleClues(n, f, answer);
  const edits = f.clues.map((_, i) => plan.edit(f.clues, i));
  const rows: ClueImpact[] = edits.map((edit) => (edit ? {} : null));
  // One domain of witnesses scores every additive edit. Erasing a number
  // or moving an island clue can also admit previously excluded answers.
  if (!plan.islands && edits.some((e) => e?.after)) {
    const project = clueProjector(n, f).project;
    const engine = new Engine(p);
    const { samples, complete } = engine.sampleSpace(1, Math.min(128, cap * 3 + 12), 1800, answer);
    const hits = new Uint16Array(edits.length);
    for (const sample of samples) {
      const counts = project(sample);
      for (let i = 0; i < counts.length; i++) if (counts[i] && counts[i] === edits[i]?.after) hits[i]++;
    }
    for (let i = 0; i < rows.length; i++)
      if (edits[i]?.after && (complete || hits[i] > cap))
        rows[i] = { count: Math.min(hits[i], cap), capped: hits[i] > cap };
    if (
      !complete &&
      cap < edits.length &&
      !f.digits &&
      !p.elements.length &&
      answer.length === edits.length &&
      engine.root.length === edits.length &&
      !p.route &&
      !p.exterior &&
      !p.chaos &&
      !p.fill
    )
      countFlips(engine, answer, edits, rows, project, cap);
  }
  let last = 0;
  const budget = Math.max(n * n + 64, Math.min(1200, Math.floor(50000 / (n * n))));
  for (let pass = 0; pass <= (prove ? 1 : 0); pass++) {
    for (let i = 0; i < edits.length; i++) {
      const edit = edits[i];
      if (!edit || rows[i]?.count !== undefined) continue;
      if (update && performance.now() - last > 80) {
        update(rows);
        last = performance.now();
      }
      const clues = f.clues.slice();
      applyClueEdit(clues, i, edit);
      const engine = new Engine({ ...p, field: { ...f, clues } });
      const result = pass
        ? engine.search(cap, 0)
        : engine.boundedSearch(cap, 0, budget, engine.root, answer);
      if (result) rows[i] = { count: result.count, capped: result.capped };
    }
  }
  return rows;
}

// Each single flip gives a different possible witness on a plain binary
// board. Keep this tally separate since a layout may occur in both sets.
function countFlips(
  engine: Engine,
  answer: number[],
  edits: (ClueEdit | undefined)[],
  rows: ClueImpact[],
  project: (answer: ArrayLike<number>) => Uint16Array,
  cap: number,
) {
  const pending: number[] = [];
  for (let i = 0; i < rows.length; i++) if (edits[i]?.after && rows[i]?.count === undefined) pending.push(i);
  if (pending.length < 2) return;
  // The two singleton masks are identical to the values on this layer.
  for (let i = 0; i < edits.length; i++) if (!(answer[i] & engine.root[i])) return;
  const hits = new Uint16Array(edits.length),
    trial = new Uint16Array(edits.length);
  for (let i = 0; i < edits.length && pending.length; i++) {
    if (engine.root[i] !== 3) continue;
    trial.set(answer);
    trial[i] ^= 3;
    if (!engine.propagate(trial)) continue;
    const counts = project(trial);
    for (let j = pending.length - 1; j >= 0; j--) {
      const k = pending[j];
      if (counts[k] !== edits[k]!.after || ++hits[k] <= cap) continue;
      rows[k] = { count: cap, capped: true };
      pending[j] = pending[pending.length - 1];
      pending.pop();
    }
  }
}
