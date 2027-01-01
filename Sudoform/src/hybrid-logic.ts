import { enabled, geometry, initialMask, symbol, type Puzzle } from "./model.js";
import { countMoves, templateMoves, type CountMove } from "./count-logic.js";
import {
  digitColors,
  countScopes,
  countMarks,
  countLayers,
  layerFor,
  linkDescription,
  type Template,
} from "./puzzle-types.js";

interface Unit {
  label: string;
  cells: number[];
}

function units(p: Puzzle) {
  const { rows, columns, regions } = enabled(p);
  const result: Unit[] = [];
  geometry(p, regions).forEach((cells, i) => {
    const group = Math.floor(i / p.n);
    if (![rows, columns, regions][group]) return;
    result.push({ cells, label: ["Row", "Column", "Region"][group] + " " + (1 + (i % p.n)) });
  });
  return result;
}

type Counts = Template & { clues: number[] };
const base = (): Omit<CountMove, "reason"> => ({
  anchors: [],
  premises: "0",
  focus: [],
  shared: [],
  dark: [],
  light: [],
});

// Use just the public symbols. Solver witness checks guard consistency but
// supply no facts to these deductions or to the matching of authored nudges.
function fromDigits(p: Puzzle, f: Counts) {
  const { dark, light } = digitColors(p.n, f.allowed);
  const m: CountMove = { ...base(), reason: linkDescription(p.n, f.allowed) };
  for (let i = 0; i < p.givens.length; i++) {
    const d = p.givens[i];
    if (!d || f.clues[i] || dark.includes(d) === light.includes(d)) continue;
    (dark.includes(d) ? m.dark : m.light).push(i);
    m.focus.push(i);
  }
  if (!m.focus.length) return;
  m.reason += " Each highlighted digit allows just one color.";
  m.derived = {
    basis: JSON.stringify(["colors", dark, light, m.focus.map((i) => [i, p.givens[i]])]),
    name: "Digits to colors",
    label: "Placed digits",
    nudge: "Which of the highlighted digits can take only one color?",
    cells: m.focus,
  };
  return m;
}

function countAndHouseSteps(p: Puzzle, f: Counts, houses: Unit[]) {
  const { n } = p;
  const { dark, light } = digitColors(n, f.allowed);
  if (dark.length + light.length !== n || !houses.length) return templateMoves(n, f).moves;
  const layers = countLayers(n, f.definition);
  // Virtual clues live only in this deduction. Resolve them to their
  // actual cells and rule before returning or saving a step.
  const offset = f.counts.length;
  const scopes = [
    ...countScopes(n, f),
    ...houses.map((h, i) => ({ cells: h.cells, total: dark.length, anchor: offset + i })),
  ];
  const { moves } = countMoves(scopes, f.clues, (a) => (a >= offset ? 1 : layerFor(layers, a).tool.tone));
  for (const m of moves) {
    const derived = m.anchors.filter((a) => a >= offset).map((a) => houses[a - offset]);
    if (!derived.length) continue;
    m.anchors = m.anchors.filter((a) => a < offset);
    const label = derived.map((h) => h.label).join(" and ");
    const overlap = derived.length + m.anchors.length === 2;
    const cells = derived.flatMap((h) => h.cells);
    m.derived = {
      basis: JSON.stringify(["quota", dark, light, derived]),
      name: overlap ? "Overlapping counts" : "House count",
      label,
      nudge: overlap
        ? `Use ${label} as a count. What does the overlap force?`
        : `How many dark digits must appear in ${label}?`,
      cells,
    };
    m.reason = `${label} ${derived.length === 1 ? "contains" : "each contain"} every digit once. The dark digits (${dark.map(symbol).join(", ")}) give ${dark.length} dark ${dark.length === 1 ? "cell" : "cells"} per house. ${m.reason}`;
  }
  return moves;
}

function digitSteps(p: Puzzle, f: Counts, houses: Unit[]) {
  const n = p.n,
    { dark, light } = digitColors(n, f.allowed);
  const full = (1 << n) - 1;
  const mask = (ds: number[]) => ds.reduce((m, d) => m | (1 << (d - 1)), 0);
  const colors = [full, mask(dark), mask(light)];
  const location = (i: number) => `R${1 + Math.floor(i / n)}C${1 + (i % n)}`;
  const digits = (m: number) =>
    Array.from({ length: n }, (_, i) => (m & (1 << i) ? symbol(i + 1) : ""))
      .filter(Boolean)
      .join(", ");
  const peers = p.givens.map(() => [] as number[]);
  const candidates = p.givens.map((_, i) => initialMask(p, i) & colors[f.clues[i]]);
  for (const h of houses) {
    for (const j of h.cells) {
      const d = p.givens[j];
      if (!d) continue;
      const bit = 1 << (d - 1);
      for (const i of h.cells)
        if (!p.givens[i] && candidates[i] & bit) {
          candidates[i] &= ~bit;
          peers[i].push(j);
        }
    }
  }
  const moves: CountMove[] = [],
    found = new Set<number>();
  function single(i: number, d: number, house?: Unit) {
    if (found.has(i) || p.givens[i]) return;
    found.add(i);
    const name = house ? "Only place for a digit" : "Only possible digit";
    const scope = house?.cells ?? [i];
    const relevant = scope.flatMap((j) => peers[j].filter((k) => !house || p.givens[k] === d));
    const cells = [...new Set([...scope, ...relevant])];
    const facts = cells.map((j) => [j, p.givens[j], f.clues[j], initialMask(p, j)]);
    const why: string[] = [];
    if (house) {
      why.push(`${house.label} needs a ${symbol(d)}.`);
      for (const j of scope) {
        if (j === i || p.givens[j]) continue;
        const peer = peers[j].find((k) => p.givens[k] === d);
        const cause =
          peer !== undefined
            ? `sees ${symbol(d)} at ${location(peer)}`
            : !(initialMask(p, j) & (1 << (d - 1)))
              ? "has restricted digits"
              : `is ${f.clues[j] === 1 ? "dark" : "light"}`;
        why.push(`${location(j)} ${cause}.`);
      }
      why.push(`Only ${location(i)} can take ${symbol(d)}.`);
    } else {
      if (f.clues[i])
        why.push(
          `${location(i)} is ${f.clues[i] === 1 ? "dark" : "light"}, allowing ${digits(colors[f.clues[i]])}.`,
        );
      if (initialMask(p, i) !== full) why.push(`The given candidates allow ${digits(initialMask(p, i))}.`);
      if (relevant.length)
        why.push(`It sees ${relevant.map((j) => symbol(p.givens[j]) + " at " + location(j)).join(", ")}.`);
      why.push(`Only ${symbol(d)} remains at ${location(i)}.`);
    }
    moves.push({
      ...base(),
      focus: [i],
      place: { cell: i, digit: d },
      reason: why.join(" "),
      derived: {
        basis: JSON.stringify(["digit", i, d, house?.label ?? "", dark, light, facts]),
        name,
        label: house?.label ?? location(i),
        cells,
        nudge: house
          ? `Where can ${symbol(d)} go in ${house.label}?`
          : `Check which digits can still go in ${location(i)}.`,
      },
    });
  }
  candidates.forEach((m, i) => {
    if (m && !(m & (m - 1))) single(i, 32 - Math.clz32(m));
  });
  for (const h of houses)
    for (let d = 1; d <= n; d++) {
      const places = h.cells.filter((i) => candidates[i] & (1 << (d - 1)));
      if (places.length === 1) single(places[0], d, h);
    }
  return moves;
}

export function countSteps(p: Puzzle): CountMove[] {
  if (p.field?.kind !== "template") throw Error("Choose a count puzzle.");
  if (!p.field.digits) return templateMoves(p.n, p.field).moves;
  const f = { ...p.field, clues: countMarks(p.n, p.field) };
  const houses = units(p);
  const direct = fromDigits(p, f);
  const moves = countAndHouseSteps(p, f, houses);
  if (direct) moves.unshift(direct);
  return moves.concat(digitSteps(p, f, houses));
}
