import type { Position, Move } from "./logic.js";
import { labelKnown } from "./label-state.js";
import { groupLinks } from "./group-options.js";
import { colorGroups } from "./color-facts.js";

export interface BypassOptions {
  grouping?: string;
  wholeTechnique?: boolean;
  chains?: boolean;
  budget?: number;
}

interface Branch {
  position: Position;
  steps: Move[];
  cost: number;
  score: number;
}

function signature(s: Position) {
  // A singleton pencilmark and a placed digit are not interchangeable.
  const links = s.parity?.map(([left]) => left[0]).sort((a, b) => a - b);
  const base = String.fromCharCode(...s.masks, ...s.values, ...(s.visible ?? []));
  const key = s.labels || links ? base + String.fromCharCode(links?.length ?? 0, ...(links ?? [])) + (s.labels?.key ?? "") : base;
  if (!s.groupLinks) return key;
  return key + Object.keys(s.groupLinks).sort().map(k=> "|" + k + "=" +
    s.groupLinks![k].map(([cells])=>cells[0]).sort((a,b)=>a-b).join(",")).join("");
}

export function reaches(s: Position, goal: Move) {
  if (goal.label) return labelKnown(s.labels, s.masks, goal.label);
  if (goal.sides) {
    const sides = goal.sides;
    if (groupLinks(s,goal.grouping)?.some((pair) => pair === sides || pair.every((cells, k) =>
      cells.length === sides[k].length && cells.every((i, j) => i === sides[k][j])))) return true;
    // An independently resolved class for every cell on both sides
    // establishes the same relationship without using the named technique.
    const groups = goal.grouping && colorGroups(goal.grouping.replaceAll("/","").length,"custom",goal.grouping);
    let first = -1;
    for (const [side, cells] of goal.sides.entries())
      for (const cell of cells) {
        const m = s.masks[cell];
        if (!m) return false;
        const k = groups ? groups.findIndex(g=>!(m&~g.mask)) : (m & 0x5555) ? (m & 0xaaaa) ? -1 : 0 : 1;
        if (k<0) return false;
        const axis = side ^ k;
        if (first !== -1 && axis !== first) return false;
        first = axis;
      }
    return first !== -1;
  }
  return goal.place
    ? s.values[goal.place[0]] === goal.place[1]
    : goal.remove.every(([i, m]) => !(s.masks[i] & m));
}

export function excludes(goal: Move, move: Move, whole = false) {
  if (goal.citation?.key !== move.citation?.key) return false;
  if (goal.title !== move.title) return false;
  if (goal.grouping !== move.grouping) return false;
  if (whole) return true;
  if (goal.partitions?.join("|") !== move.partitions?.join("|")) return false;
  if (goal.citation && move.citation &&
      JSON.stringify(goal.citation.request) !== JSON.stringify(move.citation.request)) return false;
  if (goal.sides) return goal.sides[0][0] === move.sides?.[0][0];
  if (move.focus.length !== goal.focus.length || !move.focus.every((i) => goal.focus.includes(i)))
    return false;
  if (goal.label)
    return goal.label.source === move.label?.source && goal.label.targets.some(i => move.label!.targets.includes(i));
  return goal.place
    ? move.place?.join() === goal.place.join()
    : move.remove.some(([i, m]) => goal.remove.some(([j, mask]) => i === j && !!(m & mask)));
}

// Keep a forward route moving, then explore other orders. Favor shorter
// explanations and deductions affecting the target or its support cells.
// A stalled search never certifies the absence of another human route.
export function searchBypass(
  start: Position,
  goal: Move,
  options: BypassOptions,
  advance: (s: Position, m: Move) => Position,
  available: (s: Position, all: boolean) => Move[],
) {
  const targets = new Set(goal.label?.targets ?? goal.sides?.flat() ?? (goal.place ? [goal.place[0]] : goal.remove.map(([i]) => i)));
  const budget = Math.max(1, Math.min(512, options.budget ?? 96));
  const seen = new Set([signature(start)]);
  let examined = 0,
    limited = false;
  const queue: Branch[] = [];
  let best: Branch = { position: start, steps: [], cost: 0, score: 0 };
  // Rebuild shorter witnesses from currently available deductions. Do
  // not reuse a stale explanation after dropping an intervening step.
  const cache = new Map<string, Move[]>();
  function choices(s: Position) {
    const id = signature(s);
    let list = cache.get(id);
    if (!list) {
      if (examined >= budget) return [];
      examined++;
      list = available(s, true).filter((m) => !excludes(goal, m, options.wholeTechnique));
      cache.set(id, list);
    }
    return list;
  }
  function shorten(branch: Branch) {
    let route = branch.steps;
    let end = branch.position;
    let size = Math.ceil(route.length / 2);
    while (size > 0 && examined < budget) {
      for (let i = 0; i + size < route.length && examined < budget; i++) {
        const trial = route.slice(0, i);
        let s = trial.reduce(advance, start);
        for (const pattern of route.slice(i + size)) {
          const moves = choices(s);
          const step =
            moves.find((m) => reaches(advance(s, m), goal)) ?? moves.find((m) => excludes(pattern, m));
          if (!step) break;
          trial.push(step);
          s = advance(s, step);
          if (reaches(s, goal)) {
            route = trial;
            end = s;
            i--;
            break;
          }
        }
      }
      size = Math.floor(size / 2);
    }
    return { ...branch, steps: route, position: end };
  }
  function finish(b: Branch) {
    return {
      steps: b.steps,
      solved: !b.position.values.includes(0),
      bypass: reaches(b.position, goal),
      end: b.position,
      examined,
      limited,
    };
  }
  if (reaches(start, goal)) return finish(best);
  queue.push(best);
  while (queue.length && examined < budget) {
    const current = queue.pop()!;
    const { position: s, steps, cost } = current;
    const candidates: Branch[] = [];
    const local = new Set<string>();
    for (const m of choices(s)) {
      const end = advance(s, m);
      const id = signature(end);
      if (seen.has(id) || local.has(id)) continue;
      local.add(id);
      const expense = m.chain ? 3 + Math.min(3, m.chain.length / 8) : m.place ? 1 : 1.5;
      const direct = m.place ? targets.has(m.place[0]) : m.remove.some(([i]) => targets.has(i));
      const proximity = m.focus.some((i) => goal.focus.includes(i) || targets.has(i));
      const reveals = (end.visible?.length ?? 0) > (s.visible?.length ?? 0);
      const score = cost + expense - (direct ? 4 : proximity ? 1 : 0) - (reveals ? 1 : 0);
      const child = { position: end, steps: steps.concat(m), cost: cost + expense, score };
      if (reaches(end, goal)) return finish(shorten(child));
      candidates.push(child);
    }
    candidates.sort((a, b) => a.score - b.score);
    if (candidates.length > 8) limited = true;
    const chosen = candidates.slice(0, 8);
    for (const child of chosen) seen.add(signature(child.position));
    if (chosen.length) {
      if (chosen[0].steps.length > best.steps.length) best = chosen[0];
      const follow = chosen.shift()!;
      queue.push(...chosen);
      if (chosen.length) queue.sort((a, b) => b.score - a.score);
      queue.push(follow);
    }
  }
  limited ||= queue.length > 0;
  return finish(best);
}
