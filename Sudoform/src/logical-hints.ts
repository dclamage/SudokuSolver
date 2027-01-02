import { reaches } from "./bypass.js";
import { validGrouping, groupKey } from "./group-options.js";
import { colorGroups } from "./color-facts.js";
import type { Move, Position } from "./logic.js";

// Saved moves identify a proof to look for. Only a newly discovered
// move may supply an explanation, a highlight or an action in play.
export interface LogicalHint {
  version: 1;
  n: number;
  title: string;
  focus: number[];
  house?: string;
  place?: Move["place"];
  sides?: Move["sides"];
  grouping?: string;
  partitions?: string[];
  label?: Move["label"];
  remove: Move["remove"];
  basis: string;
  nudge: string;
  direction: string;
}
export interface HintMatch {
  hint: LogicalHint;
  status: "ready" | "known" | "waiting" | "review";
  move?: Move;
}

const numberIn = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
const text = (s: string, max: number) => typeof s === "string" && s.trim().length > 0 && s.length <= max;

function validHint(h: LogicalHint) {
  if (!h || h.version !== 1 || !numberIn(h.n, 4, 16)) return false;
  const last = (h.n + 2) ** 2 - 1;
  if (h.partitions !== undefined &&
      (!h.label?.same || h.grouping || !Array.isArray(h.partitions) ||
       !h.partitions.length || h.partitions.length>=h.n ||
       new Set(h.partitions).size!==h.partitions.length ||
       !h.partitions.every(k=>validGrouping(h.n,k) || k===groupKey(colorGroups(h.n,"parity")))))
    return false;
  const cell = (i: number) => numberIn(i, 0, last);
  const cells = (a: number[]) => Array.isArray(a) && a.length <= 1024 && a.every(cell);
  if (
    !text(h.title, 512) ||
    (h.grouping !== undefined && (!validGrouping(h.n,h.grouping) || h.label || h.place)) ||
    !text(h.nudge, 360) ||
    !text(h.basis, 16384) ||
    typeof h.direction !== "string" ||
    h.direction.length > 600 ||
    (h.house !== undefined && !text(h.house, 100)) ||
    !cells(h.focus)
  )
    return false;
  if (
    !Array.isArray(h.remove) ||
    h.remove.length > 1024 ||
    !h.remove.every(
      (a) => Array.isArray(a) && a.length === 2 && cell(a[0]) && numberIn(a[1], 1, (1 << h.n) - 1),
    )
  )
    return false;
  if (h.label !== undefined)
    return (
      !!h.label &&
      h.sides === undefined &&
      h.place === undefined &&
      !h.remove.length &&
      numberIn(h.label.source, 0, h.n * h.n - 1) &&
      text(h.label.name, 512) &&
      typeof h.label.same === "boolean" &&
      cells(h.label.targets) &&
      h.label.targets.length > 0 &&
      h.label.targets.length <= (h.label.same ? 1 : h.n) &&
      h.label.targets.every((i) => i < h.n * h.n && i !== h.label!.source)
    );
  if (h.sides !== undefined)
    return (
      !h.remove.length &&
      h.place === undefined &&
      Array.isArray(h.sides) &&
      h.sides.length === 2 &&
      h.sides.every(cells) &&
      (!h.grouping || (!h.sides[1].length || h.grouping.split("/").length===2)) &&
      !!h.sides[0].length &&
      new Set(h.sides.flat()).size === h.sides.flat().length
    );
  if (h.place !== undefined)
    return (
      !h.remove.length &&
      Array.isArray(h.place) &&
      h.place.length === 2 &&
      cell(h.place[0]) &&
      numberIn(h.place[1], 1, h.n)
    );
  return h.remove.length > 0;
}

export function validateLogicalHints(hints?: LogicalHint[]) {
  if (hints !== undefined && (!Array.isArray(hints) || hints.length > 128 || !hints.every(validHint)))
    throw Error("Use up to 128 valid logical hints with a short nudge for each step.");
}

const basis = (m: Move) =>
  m.citation ? JSON.stringify([m.reason, m.citation.key, m.citation.pattern]) :
  m.chain ? JSON.stringify([m.reason, m.chain]) : m.reason;

export function makeHint(n: number, move: Move, nudge: string, direction = ""): LogicalHint {
  const { title, focus, house, place, sides, label, remove } = move;
  const hint: LogicalHint = {
    version: 1,
    n,
    title,
    focus,
    house,
    place,
    sides,
    ...(move.grouping ? {grouping:move.grouping} : {}),
    ...(move.partitions ? {partitions:move.partitions} : {}),
    label,
    remove,
    basis: basis(move),
    nudge: nudge.trim(),
    direction: direction.trim(),
  };
  validateLogicalHints([hint]);
  return structuredClone(hint);
}

// Recheck the outstanding conclusion against the current pencilmarks. A
// player may have independently made some but not all of the eliminations.
function remaining(h: LogicalHint, s: Position) {
  const map = new Map<number, number>();
  for (const [i, mask] of h.remove) {
    const pending = mask & s.masks[i];
    if (pending) map.set(i, (map.get(i) ?? 0) | pending);
  }
  return map;
}
function equal(a: number[], b: number[]) {
  return a.length === b.length && a.every((i, j) => i === b[j]);
}
function sameGoal(h: LogicalHint, pending: Map<number, number>, m: Move) {
  if (h.label)
    return (
      !!m.label &&
      h.label.name === m.label.name &&
      h.label.same === m.label.same &&
      h.label.source === m.label.source &&
      equal(h.label.targets, m.label.targets)
    );
  if (h.place) return !!m.place && equal(h.place, m.place);
  if (h.sides) return !!m.sides && equal(h.sides[0], m.sides[0]) && equal(h.sides[1], m.sides[1]);
  if (!pending.size || !m.remove.length) return false;
  const live = new Map<number, number>();
  for (const [i, mask] of m.remove) live.set(i, (live.get(i) ?? 0) | mask);
  return pending.size === live.size && [...pending].every(([cell, mask]) => live.get(cell) === mask);
}

function match(hint: LogicalHint, n: number, s: Position, moves: Move[]): HintMatch {
  if (n !== hint.n || s.visible) return { hint, status: "review" };
  const goal: Move = { ...hint, reason: hint.basis };
  // A link representative alone cannot identify a component after an
  // edit. Compare both sides with a live move before displaying any text.
  if (reaches(s, goal)) return { hint, status: "known" };
  const pending = remaining(hint, s);
  let changed = false;
  for (const m of moves) {
    if (hint.title !== m.title || hint.grouping !== m.grouping ||
        hint.partitions?.join("|") !== m.partitions?.join("|")) continue;
    const witness = m.justifications?.find((w) => w.house === hint.house);
    const move = witness ? { ...m, ...witness } : m;
    const sameFocus = hint.house === move.house && equal(hint.focus, move.focus);
    if (!sameGoal(hint, pending, move)) {
      // An early version of the same proof may cover just one label.
      // Wait for the full step if every live elimination is a subset.
      const partial =
        move.remove.length && move.remove.every(([i, mask]) => !(mask & ~(pending.get(i) ?? 0)));
      changed ||= sameFocus && !partial && basis(move) === hint.basis;
      continue;
    }
    if (sameFocus && basis(move) === hint.basis) return { hint, status: "ready", move };
    changed = true;
  }
  return { hint, status: changed ? "review" : "waiting" };
}

export function matchHints(
  n: number,
  hints: LogicalHint[] | undefined,
  s: Position,
  moves: Move[],
): HintMatch[] {
  return hints?.map((h) => match(h, n, s, moves)) ?? [];
}

export function suggestHint(matches: HintMatch[], moves: Move[]) {
  const ready = matches.find((m) => m.status === "ready");
  return { hint: ready?.hint, move: ready?.move ?? moves[0] };
}
