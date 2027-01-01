import type { GridGeometry } from "./custom-grid.js";
import { exact, tally } from "./edit-outcomes.js";
import type { Loops } from "./grid-loops.js";
import { loopCounter } from "./loop-search.js";
import type { LoopClue, LoopOption, LoopSurvey, LoopSurveyRequest } from "./loop-survey.js";
import { directions, ray, type Direction, type Arrow } from "./yajilin.js";

type Edit = Arrow | "erase";

export function sameClue(a: LoopClue, b: LoopClue) {
  if (typeof a !== "object" || typeof b !== "object") return a === b;
  return a.direction === b.direction && a.count === b.count;
}

export function arrowEdit(clue: LoopClue | undefined): Edit {
  if (clue === "erase" || clue === "block") return clue;
  if (
    clue &&
    typeof clue === "object" &&
    typeof clue.direction === "string" &&
    Object.hasOwn(directions, clue.direction) &&
    Number.isInteger(clue.count) &&
    clue.count >= 0 &&
    clue.count <= 15
  )
    return { direction: clue.direction, count: clue.count };
  throw Error("Choose a Yajilin arrow, gray cell or eraser.");
}

function changed(p: Loops, cell: number, clue: Edit) {
  const y = p.yajilin!,
    arrows = { ...y.arrows };
  if (clue === "erase") delete arrows[cell];
  else arrows[cell] = clue;
  return { ...p, yajilin: { ...y, arrows } };
}

export function surveyArrows(
  request: LoopSurveyRequest,
  g: GridGeometry,
  progress?: (r: LoopSurvey) => void,
) {
  const { cell, cap, prove, brush } = request,
    p = request.grid.loops!,
    y = p.yajilin!,
    graph = g.loops!;
  const goals = p.intentions.map((m) => ({ slot: graph.slot(m), value: m.value }));
  for (const [id, value] of Object.entries(y.intentions))
    goals.push({ slot: graph.cells.length + g.index.get(+id)!, value });
  const at = (i: number): Edit => y.arrows[i] ?? "erase";
  const editable = (i: number) => !y.marks[i] && !y.intentions[i];
  const choices: { cell: number; clue: Edit }[] = [];
  const sight = (i: number, d: Direction) => ray(i, d, g.width, g.height);
  if (cell === undefined) {
    const pen = arrowEdit(brush);
    for (const i of g.active) {
      if (!editable(i)) continue;
      const old = at(i);
      if (old === "erase" && pen === "erase") continue;
      choices.push({ cell: i, clue: sameClue(old, pen) ? "erase" : pen });
    }
  } else {
    if (brush !== undefined || !g.index.has(cell)) throw Error("Select one active cell to compare.");
    if (editable(cell)) {
      for (const d of Object.keys(directions) as Direction[]) {
        const ids = sight(cell, d);
        if (!ids.length) continue;
        // Greedily take the first square of each remaining pair to
        // bound possible counts. A gap starts a fresh run.
        let maximum = 0;
        for (let j = 0; j < ids.length; j++)
          if (g.index.has(ids[j]) && !y.arrows[ids[j]]) {
            maximum++;
            j++;
          }
        for (let count = 0; count <= maximum; count++) choices.push({ cell, clue: { direction: d, count } });
      }
      const old = y.arrows[cell];
      if (old && old !== "block" && !choices.some((c) => sameClue(c.clue, old)))
        choices.push({ cell, clue: old });
      choices.push({ cell, clue: "block" });
      if (old) choices.push({ cell, clue: "erase" });
    }
  }
  const limit = prove ? Infinity : cell === undefined ? Math.max(1500, cap * 2) : 16000;
  const samples = Math.min(cap + 1, Math.floor(500000 / (graph.cells.length + g.active.length)));
  const probe = (game: Loops, take = 0, budget = limit, honor = false) =>
    loopCounter(game, graph, honor).count(honor ? 0 : cap, take, budget);
  const current = probe(p, cell === undefined ? 0 : samples, prove ? Infinity : 16000);
  const report: LoopSurvey = {
    current: tally(current),
    goals: !!goals.length,
    options: [],
    size: choices.length,
  };
  progress?.(report);

  // A playable cell must either be shaded or on the loop. A clue
  // forbids both. Adding or removing it has zero overlap with the
  // original answer set. Only arrows on the SAME blocked square can
  // share solutions. A blank gray square is their common relaxation.
  const pool =
    cell === undefined || !choices.length
      ? undefined
      : y.arrows[cell] === "block"
        ? current
        : probe(changed(p, cell, "block"), samples);
  const complete = !!pool && !pool.capped && pool.samples.length === pool.count;
  const joint = pool?.samples.map((a) => goals.every((t) => a[t.slot] === t.value)) ?? [];
  const counts = new Map<Direction, number[]>();
  if (cell !== undefined && pool)
    for (const d of Object.keys(directions) as Direction[]) {
      const slots = sight(cell, d)
        .filter((i) => g.index.has(i))
        .map((i) => graph.cells.length + g.index.get(i)!);
      counts.set(
        d,
        pool.samples.map((a) => {
          let n = 0;
          for (const slot of slots) if (a[slot] === 1) n++;
          return n;
        }),
      );
    }
  let last = performance.now();
  for (const { cell: i, clue } of choices) {
    const old = at(i),
      same = sameClue(old, clue);
    const opt: LoopOption = { cell: i, clue };
    if (same) opt.total = report.current;
    if (
      !same &&
      (old === "erase" ||
        clue === "erase" ||
        (typeof old === "object" && typeof clue === "object" && old.direction === clue.direction))
    )
      opt.disjoint = true;
    if (pool && clue !== "erase") {
      let n = 0,
        fits = false;
      for (let k = 0; k < pool.samples.length; k++) {
        if (clue !== "block" && counts.get(clue.direction)![k] !== clue.count) continue;
        n++;
        if (joint[k]) fits = true;
      }
      if (complete) opt.total = exact(n);
      else if (n > cap) opt.total = { count: cap, capped: true };
      else if (clue === "block") opt.total = tally(pool);
      if (goals.length && (fits || complete)) opt.intended = fits;
    }
    if (!opt.total || (goals.length && opt.total.count && opt.intended === undefined)) {
      const q = same ? p : changed(p, i, clue);
      if (!opt.total && !same) {
        const trial = probe(q, goals.length ? 1 : 0);
        opt.total = tally(trial);
        if (goals.length && trial?.count && goals.every((t) => trial.solution[t.slot] === t.value))
          opt.intended = true;
      }
      if (goals.length && opt.total?.count && opt.intended === undefined)
        opt.intended = probe(q, 0, limit, true)?.capped;
    }
    if (goals.length && opt.total?.count === 0) opt.intended = false;
    report.options.push(opt);
    if (performance.now() - last > 60) {
      progress?.(report);
      last = performance.now();
    }
  }
  return report;
}
