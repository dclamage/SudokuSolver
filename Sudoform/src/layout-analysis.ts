import { intentionRule } from "./intentions.js";
import { type Puzzle, range } from "./model.js";
import { afterExterior, afterRoute, edgeOffset, routeEdges, hasDigits } from "./route.js";
import { unplaced } from "./region-plan.js";
import { Engine } from "./engine.js";
import { starCounts } from "./star-counts.js";
import { type Board, type Rule, bit } from "./rules.js";

// Block a projection of one answer. A different assignment in the other
// half cannot satisfy the block, even if there are millions of them.
export function alternatives(p: Puzzle) {
  if (!p.exterior && !p.field?.digits && !p.chaos && !p.route)
    throw Error("Select a puzzle with more than one layer.");
  const engine = new Engine(p),
    n = p.n * p.n;
  const first = engine.firstAnswer();
  if (!first.length) throw Error("There is no solution to compare.");
  function alternative(offset: number, length = n) {
    const cells = range(length).map((i) => i + offset);
    const block: Rule = {
      cells,
      filter(b) {
        let last = -1;
        for (const i of cells) {
          const match = bit(first[i]);
          if (!(b[i] & match)) return true;
          if (b[i] !== match) {
            if (last !== -1) return true;
            last = i;
          }
        }
        if (last < 0) return false;
        b[last] &= ~bit(first[last]);
        return true;
      },
    };
    return new Engine(p, [block, ...engine.rules]).firstAnswer();
  }
  function otherRegions() {
    if (!p.chaos) return [];
    const cells = range(n).map((i) => i + afterExterior(p));
    const previous = cells.map((i) => cells.find((j) => first[j] === first[i])!);
    // An alternative must split at least one old region. Internal labels
    // depend on the order in which shapes were found and can change freely.
    const block: Rule = {
      cells,
      filter(b) {
        for (let i = 0; i < n; i++) {
          if (b[cells[i]] === unplaced || b[cells[i]] !== b[previous[i]]) return true;
        }
        return false;
      },
    };
    return new Engine(p, [block, ...engine.rules]).firstAnswer();
  }
  return {
    first,
    digits: hasDigits(p) ? alternative(0) : [],
    layout: p.field ? alternative(p.field.digits ? n : 0) : [],
    regions: otherRegions(),
    ...(p.exterior ? { exterior: alternative(afterRoute(p), p.exterior.cells.length) } : {}),
    route: p.route ? alternative(edgeOffset(p), routeEdges(p.n, p.route).length) : [],
  };
}

export interface Survey {
  cells: number[];
  edits?: { after: number; count?: number; capped?: boolean; intended?: boolean }[];
  // Counts for the right and lower edges inside the board.
  // An edge is forced iff both cells are forced on.
  edges: { a: number; b: number; count: number; forced: boolean }[];
}
function adjacent(i: number, n: number) {
  return [i - n, i - 1, i + 1, i + n].filter((j) => j >= 0 && j < n * n && Math.abs((j % n) - (i % n)) <= 1);
}

// Reuse complete witnesses. A sample can prove a lower bound, never an
// impossibility. Every unresolved count gets its own bounded search.
export function survey(p: Puzzle, brush: number, cap: number, prove = false): Survey {
  const f = p.field,
    n = p.n;
  if (f?.kind === "nurikabe" || f?.kind === "kurotto") {
    if (
      !Number.isInteger(brush) ||
      brush < 0 ||
      brush === 3 ||
      brush > n * n + (f.kind === "kurotto" ? 4 : 3) ||
      !Number.isInteger(cap) ||
      cap < 1 ||
      cap > 10000
    )
      throw Error("Choose a valid layout clue and a cap from 1 to 10,000.");
    // Adding a numbered island changes the total area of land. None of
    // the existing layouts survive. Rebuild the trial from its own clues,
    // including swaps, deletions and recovery from zero solutions.
    const budget = prove ? Infinity : Math.max(2000, cap * 2);
    const edits: NonNullable<Survey["edits"]> = f.clues.map((old, i) => {
      const after = old === brush ? 0 : brush;
      if (!after && !old) return { after };
      const clues = f.clues.slice();
      clues[i] = after;
      const q = { ...p, field: { ...f, clues } },
        e = new Engine(q);
      const answer = e.boundedSearch(cap, 0, budget);
      let intended: boolean | undefined;
      if (answer?.count && q.intentions?.length) {
        const goals = q.intentions.map((t) => intentionRule(q, t));
        intended = new Engine(q, [...goals, ...e.rules]).boundedSearch(0, 0, budget)?.capped;
      }
      return { after, count: answer?.count, capped: answer?.capped, intended };
    });
    return { cells: edits.map((t) => t.count ?? -1), edges: [], edits };
  }
  if (
    !f ||
    !Number.isInteger(brush) ||
    brush < 1 ||
    (brush > 2 && (f.kind !== "snake" || (brush > 3 && !f.sizes.includes(brush - 3)))) ||
    !Number.isInteger(cap) ||
    cap < 1 ||
    cap > 10000
  )
    throw Error("Invalid layout survey.");
  const stars = starCounts(p, cap, [], false, 0);
  if (stars)
    return { cells: range(n * n).map((i) => stars.frequency[i * 16 + brush - 1]), edges: [] };
  const offset = f.digits ? n * n : 0,
    all = range(n * n),
    engine = new Engine(p);
  const root = engine.root.slice();
  if (!engine.propagate(root)) return { cells: all.map(() => 0), edges: [] };
  const budget = n >= 8 ? 8 : 256;
  const { samples, capped } = engine.search(budget, budget, root);
  const count = (e: Engine, b: Board) => {
    if (b.includes(0)) return 0;
    const s = e.search(cap, 0, b);
    return s.count;
  };
  const neighbors = all.map((i) => adjacent(i, n));
  const values = samples.map((s) => s.slice(offset));
  // Annotate sample layouts with derived clues, without ever treating an
  // endpoint direction or a component label as a separate solution.
  if (brush > 2) {
    for (const layout of values) {
      if (brush === 3) {
        for (const i of all)
          if (layout[i] === 1 && neighbors[i].filter((j) => layout[j] !== 2).length === 1) layout[i] = 3;
      } else
        for (const start of all)
          if (layout[start] === 2) {
            layout[start] = 0;
            const egg = [start];
            for (const i of egg)
              for (const j of neighbors[i])
                if (layout[j] === 2) {
                  layout[j] = 0;
                  egg.push(j);
                }
            for (const i of egg) layout[i] = egg.length + 3;
          }
    }
  }
  function tally(test: (s: number[]) => boolean, resolve: () => number) {
    let k = 0;
    for (const s of values) if (test(s) && ++k === cap) return cap;
    return capped ? resolve() : k;
  }
  const cells = all.map((i) =>
    tally(
      (s) => s[i] === brush,
      () => {
        const state = brush === 3 ? 1 : brush > 3 ? 2 : brush;
        const b = root.slice();
        if (!(b[offset + i] &= state)) return 0;
        if (brush <= 2) return count(engine, b);
        if (f.clues[i] > 3 && f.clues[i] !== brush) return 0;
        const clues = f.clues.slice();
        clues[i] = brush;
        return count(new Engine({ ...p, field: { ...f, clues } }), b);
      },
    ),
  );
  const edges: Survey["edges"] = [];
  if (f.kind === "snake" && brush === 1) {
    const forced = all.map(
      (i) =>
        cells[i] > 0 &&
        tally(
          (s) => s[i] === 2,
          () => {
            const b = root.slice();
            b[i + offset] &= 2;
            return count(engine, b);
          },
        ) === 0,
    );
    for (const a of all)
      for (const b of neighbors[a])
        if (a < b) {
          const k =
            cells[a] && cells[b]
              ? tally(
                  (s) => s[a] === 1 && s[b] === 1,
                  () => {
                    const trial = root.slice();
                    trial[offset + a] = trial[offset + b] = 1;
                    return count(engine, trial);
                  },
                )
              : 0;
          edges.push({ a, b, count: k, forced: forced[a] && forced[b] });
        }
  }
  return { cells, edges };
}
