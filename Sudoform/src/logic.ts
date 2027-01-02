import {
  type Puzzle,
  type ElementSpec,
  groups,
  enabled,
  range,
  rc,
  nameOf,
  ruleFor,
  initialMask,
  leaves,
  negatives,
  physical,
  outside,
} from "./model.js";
import { sharesParameters } from "./link-parameters.js";
import { outerClue, shownCells } from "./fog.js";
import { outsideRecipe, isSumLine } from "./recipe.js";
import { bit, digits, digit, size, type Board, type Rule, compile, runRules } from "./rules.js";
import { subsetSums } from "./rellik.js";
import { wallRuns } from "./one-up.js";

import { squareName, perimeter } from "./exterior.js";
import { exteriorMoves } from "./exterior-logic.js";
import { visibleCells } from "./scene.js";
import { searchBypass, type BypassOptions } from "./bypass.js";
import { splitAt } from "./segments.js";
import { circleTotals } from "./circle-totals.js";
import { renbanLocks, whisperParity } from "./variant-logic.js";
import type { RequiredDigit } from "./grouped-links.js";
import { chains, type LinkPoint } from "./chains.js";
import { colorMoves } from "./color-logic.js";
import { groupLinks, type Sides } from "./group-options.js";
import { initialLabels, learnLabel, type LabelClaim, type LabelState } from "./label-state.js";
import { inspectLabel, labelMoves, startLabels } from "./label-logic.js";
import { identityMoves } from "./group-identities.js";
import { methodMove, prepareMethods, type Citation } from "./method.js";

export interface Position {
  values: number[];
  masks: number[];
  // Immutable sides of each relationship learned in this session.
  parity?: Sides[];
  groupLinks?: Record<string,Sides[]>;
  activeGrouping?: string;
  labels?: LabelState;
  visible?: number[];
  triggers?: number[];
}
export interface Move {
  title: string;
  citation?: Citation;
  reason: string;
  focus: number[];
  chain?: LinkPoint[];
  sides?: Sides;
  grouping?: string;
  byColor?: boolean;
  partitions?: string[];
  label?: LabelClaim;
  house?: string;
  justifications?: { house: string; focus: number[]; reason: string }[];
  // A digit assignment or the masks removed by one deduction.
  place?: [number, number];
  remove: [number, number][];
}

function peers(p: Puzzle) {
  const houses = groups(p);
  const h = enabled(p);
  const labels = [h.rows && "Row", h.columns && "Column", h.regions && "Region"].filter(Boolean);
  return {
    houses,
    names: houses.map((_, i) => labels[Math.floor(i / p.n)] + " " + ((i % p.n) + 1)),
  };
}

function propagateKnown(p: Puzzle, s: Position) {
  for (const g of groups(p).concat(wallRuns(p, s.visible))) {
    let fixed = 0;
    for (const i of g)
      if (s.values[i]) {
        if (fixed & bit(s.values[i])) s.masks[i] = 0;
        fixed |= bit(s.values[i]);
      }
    for (const i of g) if (!s.values[i]) s.masks[i] &= ~fixed;
  }
}

export function startLogic(
  p: Puzzle,
  entries: number[] = [],
  solution: number[] = [],
  respectFog = true,
): Position {
  const visible = respectFog ? visibleCells(p, entries, solution) : null;
  const values = p.givens.map((v, i) => entries[i] || (!visible || visible.has(i) ? v : 0));
  const masks = values.map(
    (v, i) => (v ? bit(v) : (1 << p.n) - 1) & (!visible || visible.has(i) ? initialMask(p, i) : -1),
  );
  // Logical moves carry stable document IDs. Inactive perimeter slots
  // never participate in candidate loops or completion checks.
  if (p.exterior) {
    for (const id of perimeter(p.n)) {
      values[id] = -1;
      masks[id] = 1;
    }
    for (const c of p.exterior.cells) {
      const given = visible && p.perimeterFog && !visible.has(c.id) ? 0 : c.value;
      values[c.id] = given || entries[c.id] || 0;
      masks[c.id] = values[c.id] ? bit(values[c.id]) : (1 << p.n) - 1;
    }
  }
  const s: Position = { values, masks };
  if (!visible) {
    const labels = startLabels(p);
    if (labels) s.labels = labels;
  }
  if (visible) {
    s.visible = [...visible].sort((a, b) => a - b);
    s.triggers = range(p.n * p.n).filter((i) => !!entries[i] && entries[i] === solution[i]);
  }
  propagateKnown(p, s);
  return s;
}

// Only a player entry or a deduced placement can lift fog. A newly
// revealed given does not itself fire another trigger.
export function revealedBy(p: Puzzle, s: Position, move?: Move) {
  if (!s.visible || !move?.place || move.place[0] >= p.n * p.n) return [];
  const placed = new Set(s.triggers);
  placed.add(move.place[0]);
  return [...(shownCells(p, (i) => placed.has(i)) ?? [])].filter((j) => !s.visible!.includes(j));
}

function context(p: Puzzle, s: Position) {
  // Digit walkthroughs cannot assume a value for an unknown layout.
  const partial = p.oneUp && s.visible;
  // Hidden declarations must not narrow the range of a visible unknown.
  if (s.visible && p.elements.some(sharesParameters)) {
    const lit = new Set(s.visible);
    p = {
      ...p,
      elements: p.elements.filter((e) => !sharesParameters(e) || e.cells.every((i) => lit.has(i))),
    };
  }
  const rules = compile(partial ? { ...p, oneUp: undefined } : p).filter((r) =>
    r.cells.every((i) => i < p.n * p.n),
  );
  if (partial) rules.push(...runRules(wallRuns(p, s.visible), p.n));
  if (!s.visible || s.visible.length === (p.n + (p.perimeterFog ? 2 : 0)) ** 2)
    return { p, rules, methods: p.methods?.length && !s.visible ? prepareMethods(p, s).proofs : undefined };
  const visible = new Set(s.visible);
  const lit = (i: number) => visible.has(i);
  const known = (e: ElementSpec) => {
    if (!physical(e.kind)) return false;
    if (
      p.perimeterFog &&
      leaves([e]).some(
        (child) =>
          (outside.includes(child.kind) || outsideRecipe(child.recipe)) && !lit(outerClue(p.n, child)),
      )
    )
      return false;
    if (
      e.group &&
      leaves([e]).some(
        (child) =>
          negatives.includes(child.kind) ||
          child.marks ||
          child.kind === "min" ||
          child.kind === "max" ||
          child.shading,
      )
    )
      return false;
    if (e.shading && e.shading.clues.some((v, i) => v && !lit(i))) return false;
    return e.cells.every(lit);
  };
  const elements = p.elements.filter(known),
    included = new Set(elements);
  return {
    p: { ...p, elements },
    rules: rules.filter((r) => {
      const e = r.source;
      if (!e) return true;
      // A compiled joint clue has a synthetic source spanning its visible members.
      if (!included.has(e)) return sharesParameters(e) && known(e);
      // Missing markers and adjacent extrema only convey information on
      // revealed edges. Preserve the original exemptions during compilation.
      if (negatives.includes(e.kind) || e.marks || e.kind === "min" || e.kind === "max")
        return r.cells.every(lit);
      return true;
    }),
  };
}

export function applyMove(p: Puzzle, s: Position, move: Move): Position {
  const values = s.values.slice(),
    masks = s.masks.slice();
  if (move.place) {
    const [i, d] = move.place;
    values[i] = d;
    masks[i] = bit(d);
    for (const g of groups(p).concat(wallRuns(p, s.visible)))
      if (g.includes(i)) {
        for (const peer of g) if (peer !== i) masks[peer] &= ~bit(d);
      }
  }
  for (const [i, remove] of move.remove) masks[i] &= ~remove;
  if (!s.visible) {
    // Keep the numbers shown on the board stable as new groups are found.
    const { sides, grouping } = move;
    const next: Position = { values, masks };
    if (s.parity) next.parity = s.parity;
    if (s.groupLinks) next.groupLinks = s.groupLinks;
    if (grouping) next.activeGrouping=grouping;
    else if (s.activeGrouping && !sides) next.activeGrouping=s.activeGrouping;
    if (sides) {
      const previous=groupLinks(s,grouping) ?? [];
      if (!previous.some(([left])=>left[0]===sides[0][0])) {
        const links=[...previous,sides];
        if(grouping) next.groupLinks={...s.groupLinks,[grouping]:links};
        else next.parity=links;
      }
    }
    if (move.label && move.partitions) {
      const labels = s.labels ?? initialLabels(range(p.n*p.n), groups(p));
      next.labels = learnLabel(labels, move.label, !inspectLabel(p,s,move.label.source));
      delete next.activeGrouping;
    } else if (s.labels) next.labels = move.label ? learnLabel(s.labels, move.label) : s.labels;
    return next;
  }
  const revealed = revealedBy(p, s, move);
  const next = {
    values,
    masks,
    triggers: move.place && move.place[0] < p.n * p.n ? [...(s.triggers ?? []), move.place[0]] : s.triggers,
    visible: revealed.length ? s.visible.concat(revealed).sort((a, b) => a - b) : s.visible,
  };
  for (const j of revealed) {
    if (j >= p.n * p.n) {
      const c = p.exterior?.cells.find((c) => c.id === j);
      if (c?.value) {
        masks[j] &= bit(c.value);
        if (!masks[j]) throw Error("The outside clue conflicts with this step.");
        values[j] = c.value;
      }
      continue;
    }
    masks[j] &= initialMask(p, j);
    if (p.givens[j]) values[j] = p.givens[j];
    if (!masks[j]) throw Error("The revealed clue conflicts with this step.");
  }
  if (revealed.length) propagateKnown(p, next);
  return next;
}

export function describe(m: Move, n: number) {
  if (m.place) return `${squareName(n, m.place[0])} = ${m.place[1]}`;
  if (m.label && m.partitions)
    return `${rc(m.label.source,n)} = ${rc(m.label.targets[0],n)} = ${m.label.name}`;
  if (m.label) {
    const { name, targets, same } = m.label;
    return targets.map(i => rc(i, n)).join(", ") + (same ? " = " : " ≠ ") + name;
  }
  if (m.sides && m.grouping)
    return m.sides[1].length
      ? `Blue (+) and gold (−) use opposite groups in ${m.grouping}.`
      : `The blue cells share one group in ${m.grouping}.`;
  if (m.sides)
    return m.sides[1].length
      ? "Blue (+) and gold (−) have opposite parity."
      : "The blue cells share a parity.";
  if (m.house && m.remove.length > 8) return `Narrow ${m.grouping ?? "parity"} in ${m.remove.length} cells.`;
  return m.remove.map(([i, mask]) => `${squareName(n, i)} −${digits(mask).join(",")}`).join(" · ");
}

function classic(p: Puzzle, s: Position, moves: Move[]) {
  const { values, masks } = s,
    { n } = p,
    { houses, names } = peers(p);
  const at = (i: number) => squareName(n, i);
  for (const run of wallRuns(p, s.visible)) {
    const name = run.length === 1 ? at(run[0]) : `Run ${at(run[0])}–${at(run.at(-1)!)}`;
    houses.push(run);
    names.push(name);
    const limit = (1 << run.length) - 1;
    const remove: Move["remove"] = [];
    for (const i of run) {
      if (!(masks[i] & limit)) throw Error(`${name} needs numbers from 1 to ${run.length}.`);
      if (masks[i] & ~limit) remove.push([i, masks[i] & ~limit]);
    }
    if (remove.length)
      moves.push({
        title: "One Up run",
        reason: run.length === 1
          ? `${name} is alone between walls, so it must be 1.`
          : `${name} has ${run.length} cells. It uses 1 through ${run.length} once each, ruling out larger numbers.`,
        focus: run,
        remove,
      });
  }
  for (let i = 0; i < values.length; i++)
    if (!values[i] && size[masks[i]] === 1) {
      moves.push({
        title: "Naked single",
        reason: `Only ${digit(masks[i])} remains in ${at(i)}.`,
        focus: [i],
        place: [i, digit(masks[i])],
        remove: [],
      });
    }
  const eliminate = (title: string, reason: string, focus: number[], cells: number[], mask: number) => {
    const remove: Move["remove"] = cells
      .filter((i) => !values[i] && masks[i] & mask && !focus.includes(i))
      .map((i) => [i, masks[i] & mask]);
    if (remove.length) moves.push({ title, reason, focus, remove });
  };
  houses.forEach((g, index) => {
    const empty = g.filter((i) => !values[i]);
    for (let d = 1; d <= g.length; d++) {
      const cells = empty.filter((i) => masks[i] & bit(d));
      if (cells.length === 1) {
        moves.push({
          title: "Hidden single",
          reason: `${names[index]} can hold ${d} only in ${at(cells[0])}.`,
          focus: g,
          place: [cells[0], d],
          remove: [],
        });
      }
      if (cells.length > 1 && cells.length < n) {
        houses.forEach((h, j) => {
          if (j !== index && cells.every((i) => h.includes(i)))
            eliminate(
              "Locked candidates",
              `Every ${d} in ${names[index].toLowerCase()} lies in ${names[j].toLowerCase()}. Other cells there cannot contain ${d}.`,
              cells,
              h,
              bit(d),
            );
        });
      }
    }
    const locations = range(g.length).map((d) => empty.filter((i) => masks[i] & bit(d + 1)));
    locations.forEach((pair, d) => {
      if (pair.length !== 2) return;
      for (let z = d + 1; z < g.length; z++) {
        const second = locations[z];
        if (second.length !== 2 || pair[0] !== second[0] || pair[1] !== second[1]) continue;
        const other = ~(bit(d + 1) | bit(z + 1));
        const remove: Move["remove"] = pair.filter((i) => masks[i] & other).map((i) => [i, masks[i] & other]);
        if (remove.length)
          moves.push({
            title: "Hidden pair",
            focus: pair,
            remove,
            reason: `${names[index]} can put ${d + 1} and ${z + 1} only in ${at(pair[0])} and ${at(pair[1])}. No other digits fit there.`,
          });
      }
    });
    const short = empty.filter((i) => size[masks[i]] <= 3);
    for (const [a, i] of short.entries())
      for (let b = a + 1; b < short.length; b++) {
        const j = short[b],
          pair = masks[i] | masks[j];
        if (size[pair] === 2)
          eliminate(
            "Naked pair",
            `${at(i)} and ${at(j)} use both ${digits(pair).join(" and ")} in ${names[index].toLowerCase()}.`,
            [i, j],
            empty,
            pair,
          );
        if (size[pair] <= 3)
          for (const k of short.slice(b + 1)) {
            const triple = pair | masks[k];
            if (size[triple] === 3)
              eliminate(
                "Naked triple",
                `These three cells reserve ${digits(triple).join(", ")} in ${names[index].toLowerCase()}.`,
                [i, j, k],
                empty,
                triple,
              );
          }
      }
  });
  const bivalue = range(n * n).filter((i) => !values[i] && size[masks[i]] === 2);
  const h = enabled(p);
  const sees = (i: number, j: number) =>
    (h.rows && Math.floor(i / n) === Math.floor(j / n)) ||
    (h.columns && i % n === j % n) ||
    (h.regions && p.regions[i] === p.regions[j]);
  for (const pivot of bivalue) {
    const wings = bivalue.filter((i) => sees(i, pivot) && size[masks[i] & masks[pivot]] === 1);
    for (let a = 0; a < wings.length; a++)
      for (let z = a + 1; z < wings.length; z++) {
        const i = wings[a],
          j = wings[z],
          common = masks[i] & masks[j];
        if (size[common] !== 1 || common & masks[pivot]) continue;
        const cells = range(n * n).filter((t) => sees(t, i) && sees(t, j));
        eliminate(
          "XY-Wing",
          `Either choice at ${at(pivot)} forces ${digit(common)} in ${at(i)} or ${at(j)}. Cells seeing both wings lose that digit.`,
          [pivot, i, j],
          cells,
          common,
        );
      }
  }
  if (!h.rows || !h.columns) return;
  for (const axis of [0, 1])
    for (let d = 1; d <= n; d++) {
      const lines = houses.slice(axis * n, (axis + 1) * n);
      const seen = new Map<string, number[]>();
      for (const line of lines) {
        const slots = range(n).filter((j) => !values[line[j]] && masks[line[j]] & bit(d));
        if (slots.length !== 2) continue;
        const prior = seen.get(slots.join());
        if (prior)
          eliminate(
            "X-Wing",
            `Two ${axis ? "columns" : "rows"} put ${d} in the same two positions. Those corners use both copies.`,
            [...prior, ...slots.map((j) => line[j])],
            slots.flatMap((j) => houses[(1 - axis) * n + j]),
            bit(d),
          );
        seen.set(
          slots.join(),
          slots.map((j) => line[j]),
        );
      }
    }
}

// Enumerate local sums in pencilmark space, respecting pairs that see
// each other. This can show why a digit is locked without solving the board.
function sumLocks(
  p: Puzzle,
  s: Position,
  e: ElementSpec,
  b: Board,
  moves: Move[],
  requiredDigits: RequiredDigit[],
) {
  if (e.kind !== "killer" && e.kind !== "arrow" && e.kind !== "sum") return;
  const cells = e.cells,
    { houses, names } = peers(p);
  if (cells.length > 8 || cells.reduce((v, i) => v * size[b[i]], 1) > 50000) return;
  const arrow = e.kind === "arrow";
  const sees = cells.map((i, j) =>
    range(j).filter((t) => e.kind === "killer" || houses.some((g) => g.includes(i) && g.includes(cells[t]))),
  );
  const positions = new Uint16Array(p.n);
  const tuple = new Uint16Array(cells.length),
    support = b.slice();
  for (const i of cells) support[i] = 0;
  let required = (1 << p.n) - 1,
    count = 0;
  function visit(j: number, remaining: number, used: number) {
    if (j === cells.length) {
      if (remaining !== 0) return;
      count++;
      required &= used;
      cells.forEach((i, t) => {
        support[i] |= tuple[t];
        positions[digit(tuple[t]) - 1] |= 1 << t;
      });
      return;
    }
    for (const d of digits(b[cells[j]])) {
      if (sees[j].some((t) => tuple[t] === bit(d))) continue;
      const next = arrow && !j ? d : remaining - d;
      if (next < 0) continue;
      tuple[j] = bit(d);
      visit(j + 1, next, used | tuple[j]);
    }
  }
  visit(0, e.value ?? 0, 0);
  if (!count) throw Error("No valid sum combinations.");
  const remove = difference(Array.from(b), support);
  if (remove.length)
    moves.push({
      title: "Sum combinations",
      focus: cells,
      remove,
      reason: `${nameOf(e)} has ${count} possible assignments after excluding repeated digits that see each other. None use the marked candidates.`,
    });
  for (const d of digits(required)) {
    const focus = cells.filter((_, t) => positions[d - 1] & (1 << t));
    if (focus.some((i) => s.values[i])) continue;
    requiredDigits.push({ cells: focus, digit: d, via: nameOf(e) });
    houses.forEach((house, j) => {
      if (!focus.every((i) => house.includes(i))) return;
      const remove: Move["remove"] = house
        .filter((i) => !cells.includes(i) && !s.values[i] && s.masks[i] & bit(d))
        .map((i) => [i, bit(d)]);
      if (remove.length)
        moves.push({
          title: "Locked sum digit",
          focus,
          remove,
          reason: `All ${count} assignments of this ${nameOf(e).toLowerCase()} place ${d} in ${focus.map((i) => rc(i, p.n)).join(" or ")}. That uses the ${d} in ${names[j].toLowerCase()}.`,
        });
    });
  }
}

function difference(before: number[], after: Board): Move["remove"] {
  const remove: Move["remove"] = [];
  before.forEach((mask, i) => {
    if (mask !== after[i]) remove.push([i, mask & ~after[i]]);
  });
  return remove;
}

// Treat the marked constraint as one logical unit even when it compiles
// to several propagators (for example, the links along a thermometer).
function variants(p: Puzzle, s: Position, moves: Move[], all: Rule[], requiredDigits: RequiredDigit[]) {
  const bySource = new Map<ElementSpec, Rule[]>();
  for (const r of all)
    if (r.source) {
      if (!bySource.has(r.source)) bySource.set(r.source, []);
      bySource.get(r.source)!.push(r);
    }
  for (const [e, rules] of bySource) {
    const b = Uint16Array.from(s.masks);
    const focus = [...new Set(rules.flatMap((r) => r.cells))];
    let changed = true;
    while (changed) {
      const old = b.slice();
      for (const r of rules) if (!r.filter(b)) throw Error(`Contradiction in ${nameOf(e)}.`);
      changed = focus.some((i) => old[i] !== b[i]);
    }
    const remove = difference(s.masks, b);
    if (remove.length) {
      const [a, ...rest] = e.cells;
      const show = (i: number) => `${rc(i, p.n)} can be ${digits(b[i]).join(" or ")}`;
      let reason = ruleFor(e, p);
      if (e.kind === "thermo" || e.kind === "slow")
        reason += ` ${show(a)}. Working back from ${rc(rest.at(-1)!, p.n)}, each earlier cell needs room for the rest of the line.`;
      else if (e.kind === "hiddenSky") {
        const places = rest.filter((j, i) =>
          (b[j] & bit(e.value!)) && digit(b[e.cells[i]]) >= e.value!,
        );
        reason += ` ${rc(a, p.n)} is visible. Heights must rise until ${e.value} is blocked.`;
        if (places.length === 1)
          reason += ` Only ${rc(places[0], p.n)} can be that first hidden building.`;
        reason += ` ${show(remove[0][0])}.`;
      } else if (e.kind === "arrow")
        reason += ` The sum of ${rest.map((i) => rc(i, p.n)).join(" + ")} restricts the circle to ${digits(b[a]).join(" or ")}.`;
      else if (e.kind === "killer" || e.kind === "sum")
        reason += ` To reach ${e.value}, ${show(remove[0][0])}.`;
      else if (e.kind === "segmentSum" || e.kind === "regionSum") {
        const runs = rules[0].runs ?? splitAt(e.cells, e.cuts ?? []);
        const sums = runs.map((run) => run.map((i) => rc(i, p.n)).join(" + "));
        reason += ` ${sums.join(" = ")}. ${show(remove[0][0])}.`;
      } else if (isSumLine(e.recipe)) {
        const [i] = remove[0];
        if (!e.cells.includes(i)) {
          const rest = focus.filter((j) => !e.cells.includes(j)).map((j) => rc(j, p.n));
          const count = e.cells.length;
          const min = count * (count + 1) / 2;
          const target = e.value!;
          const width = Math.ceil(target / p.n);
          const limit = Math.floor(count / width);
          const total = p.n * (p.n + 1) / 2;
          reason += ` The ${count} digits lie in one house. They are distinct, so they total at least ${min}.`;
          if (Math.ceil(min / target) === limit) {
            const sum = limit * target;
            reason += ` Each ${target} needs at least ${width} ${width === 1 ? "cell" : "cells"}, so at most ${limit} segments fit. The line totals ${sum}, leaving ${total} − ${sum} = ${total - sum} for ${rest.join(" + ")}.`;
          } else {
            reason += ` The line totals a multiple of ${target}. The remaining digits in ${rest.join(", ")} bring the house total to ${total}.`;
          }
        } else if (e.recipe.shape === "loop") {
          reason += " Reading around the loop must return to the same partial sum at the join.";
        }
        reason += ` ${show(i)}.`;
      } else if (e.kind === "rellik") {
        const fixed = focus.reduce((m, i) => m | (size[s.masks[i]] === 1 ? s.masks[i] : 0), 0);
        const table = subsetSums(p.n);
        const target = e.value!;
        let example = "";
        for (const [i, mask] of remove) {
          const d = digits(mask & ~fixed).find((d) => table.has(fixed | bit(d), target));
          if (!d) continue;
          let witness = fixed | bit(d);
          for (const x of digits(fixed)) {
            if (table.has(witness ^ bit(x), target)) witness ^= bit(x);
          }
          example = d === target
            ? ` Even a single ${d} would break the rule.`
            : ` ${rc(i, p.n)} cannot be ${d} because ${digits(witness).join(" + ")} = ${target}.`;
          break;
        }
        reason += example + ` ${show(remove[0][0])}.`;
      } else if (e.kind === "lunchbox") {
        reason += e.value === 0
          ? " A zero sum leaves no digit between the extremes, so they must be neighbors."
          : ` The extremes must enclose distinct digits totaling ${e.value}. Neither 1 nor ${p.n} can be part of that sum.`;
        reason += ` ${show(remove[0][0])}.`;
      } else if (e.kind === "lockout") {
        const last = e.cells.at(-1)!;
        if (size[b[a]] === 1 && size[b[last]] === 1) {
          const x = digit(b[a]), y = digit(b[last]);
          reason += ` The diamonds at ${rc(a, p.n)} and ${rc(last, p.n)} must be ${x} and ${y}.`;
          if (rest.length > 1)
            reason += ` That excludes ${Math.min(x, y)} through ${Math.max(x, y)} from the interior.`;
        } else {
          reason += ` For the diamonds, ${show(a)} and ${show(last)}.`;
        }
        const inside = remove.find(([i]) => i !== a && i !== last);
        if (inside) reason += ` ${show(inside[0])}.`;
      } else if (e.kind === "machine" && new Set(e.cells).size < e.cells.length) {
        reason += ` Each visit to a cell must use the same digit on an accepting path. ${show(remove[0][0])}.`;
      } else if (e.kind === "machine" && e.machine?.boundary === "restart") {
        const run = splitAt(e.cells, e.cuts ?? []).find((g) => g.includes(remove[0][0]))!;
        reason += ` This segment starts at ${rc(run[0], p.n)} and must reach acceptance at ${rc(run.at(-1)!, p.n)}. ${show(remove[0][0])}.`;
      } else if (e.kind === "machine")
        reason += ` Reading from ${rc(a, p.n)}, only digits on a path from a start to an accepting state can remain. ${show(remove[0][0])}.`;
      else if (e.kind === "dot")
        reason += ` This ${e.value === 2 ? "black" : "white"} dot leaves ${digits(b[a]).join(", ")} in ${rc(a, p.n)} and ${digits(b[rest[0]]).join(", ")} in ${rc(rest[0], p.n)}.`;
      else reason += ` Here ${show(remove[0][0])}.`;
      moves.push({ title: nameOf(e), focus, remove, reason });
    }
    sumLocks(p, s, e, b, moves, requiredDigits);
    if (e.kind === "renban") renbanLocks(p, s, e, b, moves, requiredDigits);
    if (e.kind === "whispers") {
      const { houses, names } = peers(p);
      whisperParity(p, s, e, b, moves, houses, names);
    }
    // A user-defined forcing technique performs a bounded number of passes
    // starting with the selected element, then the rest of the puzzle.
    for (const t of p.techniques)
      if (t.kind === e.kind) {
        const invalid: Move["remove"] = [];
        for (const i of focus) {
          if (s.values[i]) continue;
          let rejected = 0;
          for (const d of digits(b[i])) {
            const trial = Uint16Array.from(s.masks);
            trial[i] = bit(d);
            for (let step = 0; step < t.depth; step++) {
              if (!rules.every((r) => r.filter(trial)) || !all.every((r) => r.filter(trial))) {
                rejected |= bit(d);
                break;
              }
            }
          }
          if (rejected) invalid.push([i, rejected]);
        }
        if (invalid.length)
          moves.push({
            title: t.name,
            focus,
            remove: invalid,
            reason: `Assume each candidate on this ${nameOf(e)} in turn. Propagating the rules for up to ${t.depth} passes leaves a contradiction for each highlighted elimination.`,
          });
      }
  }
  // The uncaged remainder of a house has a known sum.
  groups(p).forEach((g, index) => {
    // Cover the house with disjoint cages and givens. If one cell
    // falls outside, its value is the excess over the house total.
    const crossing = p.elements.filter((e) => e.kind === "killer" && e.cells.some((i) => g.includes(i)));
    const covered = crossing.flatMap((e) => e.cells),
      unclaimed = g.filter((i) => !covered.includes(i));
    const outside = covered.filter((i) => !g.includes(i));
    if (
      outside.length === 1 &&
      new Set(covered).size === covered.length &&
      unclaimed.every((i) => s.values[i]) &&
      !s.values[outside[0]]
    ) {
      const combined =
        crossing.reduce((sum, e) => sum + e.value!, 0) + unclaimed.reduce((sum, i) => sum + s.values[i], 0);
      const houseSum = (p.n * (p.n + 1)) / 2;
      moves.push({
        title: "Outie",
        focus: g,
        place: [outside[0], combined - houseSum],
        remove: [],
        reason: `The cages and uncovered digits total ${combined}. Subtract ${houseSum} for ${peers(p).names[index].toLowerCase()} to get ${combined - houseSum} outside it.`,
      });
    }
    const left = new Set(g);
    let total = (p.n * (p.n + 1)) / 2,
      cages = 0;
    for (const e of p.elements)
      if (e.kind === "killer" && e.cells.every((i) => left.has(i))) {
        for (const i of e.cells) left.delete(i);
        total -= e.value!;
        cages++;
      }
    if (!cages) return;
    for (const i of left)
      if (s.values[i]) {
        total -= s.values[i];
        left.delete(i);
      }
    if (left.size === 1) {
      const [i] = left;
      moves.push({
        title: "Innie",
        reason: `${peers(p).names[index]} totals ${(p.n * (p.n + 1)) / 2}. Subtract the complete cages and known digits to leave ${total}.`,
        focus: g,
        place: [i, total],
        remove: [],
      });
    }
  });
}

function circleMoves(n: number, s: Position, rules: Rule[], moves: Move[]) {
  for (const { rule, options, circles, rest, segments, count, total } of circleTotals(n, rules)) {
    const b = Uint16Array.from(s.masks);
    if (!rule.filter(b)) throw Error("No counting circle total fits the equal segments.");
    const remove = difference(s.masks, b);
    if (!remove.length) continue;
    const leftover = rest.length === 1 ? rc(rest[0], n) : `the ${rest.length} remaining cells`;
    const whole = rest.length ? ` and ${leftover}` : "";
    const fits = options.map(({ mask, sum }) => {
      const remaining = rest.length ? `, leaving ${total - segments * sum} for ${leftover}` : "";
      return `${digits(mask).join("² + ")}² = ${sum}${remaining}`;
    });
    moves.push({
      title: "Counting circle totals",
      reason:
        `A circled digit d occurs d times. The digits used must add to ${circles.length} to fill the circles, so their squares add to the segment sum. ` +
        `The ${segments} equal segments${whole} cover ${count} complete houses totaling ${total}. ` +
        `The only possibilities are ${fits.join(" or ")}.`,
      focus: rule.cells,
      remove,
    });
  }
}

function basicMoves(c: ReturnType<typeof context>, s: Position, required: RequiredDigit[], all = true, grouping?:string) {
  const { p, rules, methods } = c;
  if (s.masks.includes(0)) throw Error("An empty cell has no candidates.");
  const moves: Move[] = [];
  classic(p, s, moves);
  if (!p.chaos) circleMoves(p.n, s, rules, moves);
  variants(p, s, moves, rules, required);
  if (methods)
    for (const proof of methods) {
      const move = methodMove(proof, s);
      if (move) moves.push(move);
    }
  if (s.groupLinks && (all || !moves.length)) moves.push(...identityMoves(p, s));
  if (s.labels && (all || !moves.length)) moves.push(...labelMoves(p, s));
  if (all || !moves.length) moves.push(...colorMoves(p, s,grouping));
  if (p.exterior) exteriorMoves(p, s, moves);
  return moves;
}

export function movesFor(p: Puzzle, s: Position, includeChains = true, grouping?:string) {
  const c = context(p, s);
  const required: RequiredDigit[] = [];
  const moves = basicMoves(c, s, required, true, grouping);
  return includeChains ? moves.concat(chains(c.p, s, c.rules, required)) : moves;
}

export function trace(p: Puzzle, start: Position, skip?: Move, options: BypassOptions = {}) {
  let c = context(p, start);
  let visible = start.visible?.join();
  const optionsFor = (s: Position, all: boolean) => {
    const key = s.visible?.join();
    if (visible !== key) {
      c = context(p, s);
      visible = key;
    }
    const required: RequiredDigit[] = [];
    const moves = basicMoves(c, s, required, all, options.grouping);
    if (options.chains === false || (!all && moves.length)) return moves;
    return moves.concat(chains(c.p, s, c.rules, required));
  };
  if (skip) return searchBypass(start, skip, options, (s, m) => applyMove(p, s, m), optionsFor);
  const steps: Move[] = [];
  let s = start;
  while (s.values.includes(0)) {
    const next = optionsFor(s, false)[0];
    if (!next) break;
    steps.push(next);
    s = applyMove(p, s, next);
  }
  return {
    steps,
    solved: !s.values.includes(0),
    bypass: false,
    end: s,
    examined: steps.length,
    limited: false,
  };
}
