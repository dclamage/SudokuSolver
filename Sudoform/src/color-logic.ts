import { cloneIndex, colorGroups, digitList, type Category } from "./color-facts.js";
import { type Puzzle, type Kind, type ElementSpec, nameOf, enabled, geometry, rc, range } from "./model.js";
import type { Move, Position } from "./logic.js";
import { hasDigits } from "./route.js";
import { groupRelations, orientations, project, type Edge, type Component } from "./group-links.js";
import { extraGroupings, groupKey, groupLinks, readGroups } from "./group-options.js";
import { bit, compileElement, size } from "./rules.js";

export interface ColorStep {
  kind: "intersection" | "restriction" | "relation" | "transfer" | "quota" | "sum" | "pair";
  title: string;
  house?: string;
  reason: string;
  focus: number[];
  // Opposite sides of one relative coloring. A relation can be useful
  // before a single candidate has been removed.
  sides?: [number[], number[]];
  changes: [cell: number, allowed: number][];
}

export interface ColorProof {
  initial: number[];
  steps: ColorStep[];
}

const binaryKinds: Kind[] = [
  "dot",
  "difference",
  "ratio",
  "xv",
  "whispers",
  "custom",
  "less",
  "palindrome",
  "thermo",
  "nabner",
  "entropy",
  "modular",
];
function label(e: ElementSpec) {
  if (e.kind === "dot") return e.value === 2 ? "Black dot" : "White dot";
  if (e.kind === "xv") return e.value === 5 ? "V" : "X";
  if (e.kind === "difference" || e.kind === "ratio") return nameOf(e) + " " + e.value;
  return nameOf(e);
}

function edgesFor(p: Puzzle) {
  const edges: Edge[] = [];
  for (const e of p.elements) {
    if (!binaryKinds.includes(e.kind)) continue;
    for (const r of compileElement(p, e)) {
      if (!r.allowed || r.cells.length !== 2 || r.cells.some((i) => i >= p.n * p.n)) continue;
      edges.push({ left: r.cells[0], right: r.cells[1], via: label(e), allowed: r.allowed });
    }
  }
  return edges;
}

interface Contribution {
  index: number;
  counts: [number, number];
}
function totals(parts: Contribution[], skip = -1) {
  // Every bit is a reachable count in a house of at most 16 cells.
  let possible = 1;
  for (const {
    index,
    counts: [a, b],
  } of parts)
    if (skip !== index) possible = (possible << a) | (possible << b);
  return possible;
}

// This function has no solution input. Start with public entries, given
// domains and solved peers. Never seed a derivation with True Candidates.
export function deriveColors(p: Puzzle, position: Position, groups = colorGroups(p.n, "parity")): ColorProof {
  return colorSteps(p, position, groups, false);
}

function colorSteps(p: Puzzle, position: Position, groups: Category[], oneStep: boolean): ColorProof {
  const { n } = p;
  if (!hasDigits(p) || p.fill || p.oneUp) throw Error("Choose a digit grid.");
  if (position.visible) throw Error("Color reasoning is unavailable with fog.");
  const initial = position.masks.slice(0, n * n),
    masks = initial.slice();
  const full = (1 << n) - 1;
  let checked = 0;
  for (const { mask } of groups) {
    if (!mask || mask & checked) throw Error("Use disjoint groups.");
    checked |= mask;
  }
  if (checked !== full || groups.length < 2) throw Error("Group every digit once.");
  const isParity = groups.length === 2 && groups[0].mask === (full & 0x5555);
  const members = cloneIndex(p),
    ids = members.map((m) => m.cells[0]);
  const steps: ColorStep[] = [];
  const edges = edgesFor(p);
  // A walkthrough may immediately use its preceding steps. When listing
  // parallel moves, each candidate must start with exactly the same facts.
  function publish(step: ColorStep) {
    steps.push(step);
    if (oneStep) for (const [cell] of step.changes) masks[cell] = initial[cell];
  }
  const all = orientations(groupRelations(edges, ids, groups), ids);
  const learned =
    groupLinks(position, isParity ? undefined : groupKey(groups))?.map(([left]) => left[0]) ?? [];
  const { components, part, side } = oneStep
    ? orientations(
        all.components.flatMap((c) => (learned.includes(c.sides[0][0]) ? c.edges : [])),
        ids,
      )
    : all;
  const name = (i: number) => members[i].labels.join("/") || rc(i, n);
  const list = (cells: number[]) => {
    const names = cells.map(name);
    return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);
  };
  const assignment = (cells: number[], k: number) => {
    const group = groups[k];
    const meaning = isParity ? group.name.toLowerCase() : "in " + group.name;
    return list(cells) + (cells.length === 1 ? " is " : " are ") + meaning + ".";
  };
  const groupOf = (i: number) => groups.findIndex((g) => !(masks[i] & ~g.mask));
  function narrow(cells: number[], allowed: number) {
    const changes: ColorStep["changes"] = [];
    for (const i of cells) {
      for (const cell of members[i].cells) {
        const next = masks[cell] & allowed;
        if (!next) throw Error(`${name(i)} has no candidate left.`);
        if (next === masks[cell]) continue;
        masks[cell] = next;
        changes.push([cell, next]);
      }
    }
    return changes;
  }
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== i) continue;
    const cells = members[i].cells;
    const common = cells.reduce((m, k) => m & masks[k], full);
    const changes = narrow([i], common);
    if (changes.length)
      publish({
        kind: "intersection",
        title: "Shared candidates",
        focus: cells,
        changes,
        reason: `All ${cells.length} cells labeled ${name(i)} need the same digit. Their candidate lists overlap only on ${digitList(common)}.`,
      });
  }
  for (const e of p.elements) {
    if (e.kind !== "odd" && e.kind !== "even" && e.kind !== "values") continue;
    const allowed =
      e.kind === "values" ? e.numbers!.reduce((m, d) => m | bit(d), 0) : e.kind === "odd" ? 0x5555 : 0xaaaa;
    const changes = narrow(e.cells, allowed);
    if (changes.length)
      publish({
        kind: "restriction",
        title: nameOf(e),
        reason: `The clue allows only ${digitList(allowed & full)} here. Matching labels have the same restriction.`,
        focus: e.cells,
        changes,
      });
  }
  const bound = (c: Component) => {
    let axis = -1;
    for (let k = 0; k < 2; k++)
      for (const i of c.sides[k]) {
        const group = groupOf(i);
        if (group === -1) continue;
        if (axis !== -1 && axis !== (k ^ group)) throw Error("A color link disagrees with the known groups.");
        axis = k ^ group;
      }
    return axis;
  };
  function fix(c: Component, axis: number) {
    return c.sides.flatMap((cells, k) => narrow(cells, groups[axis ^ k].mask));
  }
  const focusOf = (c: Component) => [
    ...new Set(c.edges.flatMap((link) => link.evidence.flatMap((e) => [e.left, e.right]))),
  ];
  for (const c of all.components) {
    if (!c.edges.length) continue;
    const [a, b] = c.sides;
    if (oneStep && (learned.includes(a[0]) || a.concat(b).every((i) => groupOf(i) >= 0))) continue;
    const sources = [...new Set(c.edges.flatMap((link) => link.evidence.map((e) => e.via)))];
    const shared = c.edges.find((e) => e.shared)?.shared;
    const intro = shared
      ? c.edges.length === 1
        ? `${list(shared)} use different groups. ${list(a)} must both use the third group.`
        : "Each highlighted pair of overlapping triples shares two different groups. Their other cells must use the same third group."
      : sources.length === 1 && sources[0] === "White dot" && isParity
        ? "Consecutive digits alternate odd and even."
        : sources.join(", ") + " link these groups.";
    const conclusion = b.length
      ? `${list(a)} ${a.length === 1 ? "is" : "are"} on one side. ${list(b)} ${b.length === 1 ? "is" : "are"} on the other.`
      : `${list(a)} must all be in the same group.`;
    publish({
      kind: "relation",
      title: b.length ? "Opposite groups" : "Same group",
      reason:
        (shared ? sources.join(", ") + " · " : "") +
        (shared && c.edges.length === 1 ? intro : intro + " " + conclusion),
      focus: focusOf(c),
      sides: c.sides,
      changes: [],
    });
  }
  const h = enabled(p);
  const houses = geometry(p, h.regions).flatMap((cells, i) => {
    const k = Math.floor(i / n);
    if (![h.rows, h.columns, h.regions][k] || cells.length !== n) return [];
    return [{ cells, label: ["Row", "Column", "Region"][k] + " " + ((i % n) + 1) }];
  });
  function transfer() {
    for (const c of components) {
      if (!c.edges.length) continue;
      if (groups.length > 2) {
        const linked = c.sides[0];
        const common = groups.filter((g) => linked.every((i) => masks[i] & g.mask));
        const changes = narrow(
          linked,
          common.reduce((m, g) => m | g.mask, 0),
        );
        if (changes.length)
          publish({
            kind: "transfer",
            title: "Shared group",
            focus: focusOf(c),
            changes,
            reason: `${list(linked)} belong to the same group. Only ${common.map((g) => digitList(g.mask)).join(" or ")} fits all their candidate lists.`,
          });
        continue;
      }
      const axis = bound(c);
      if (axis === -1) continue;
      const seed = c.sides.flat().find((i) => groupOf(i) >= 0)!;
      const changes = fix(c, axis);
      if (changes.length)
        publish({
          kind: "transfer",
          title: "Follow the links",
          focus: focusOf(c),
          sides: c.sides,
          changes,
          reason: `${name(seed)} is in ${groups[groupOf(seed)].name}. This fixes both sides of the chain.`,
        });
    }
  }
  function balance(cells: number[], label: string) {
    const target = size[groups[0].mask];
    let known = 0;
    const open = new Map<number, Contribution>();
    for (const cell of cells) {
      const i = ids[cell],
        index = part[i],
        group = groupOf(i);
      if (group >= 0) {
        if (!group) known++;
        continue;
      }
      let contribution = open.get(index);
      if (!contribution) {
        contribution = { index, counts: [0, 0] };
        open.set(index, contribution);
      }
      contribution.counts[side[i]]++;
    }
    if (!open.size) return;
    const parts = [...open.values()];
    const need = target - known;
    if (need < 0 || !(totals(parts) & (1 << need))) throw Error(`${label} cannot meet its group counts.`);
    for (const {
      index,
      counts: [a, b],
    } of parts) {
      if (a === b) continue;
      const rest = totals(parts, index);
      const fitsA = need >= a && !!(rest & (1 << (need - a)));
      const fitsB = need >= b && !!(rest & (1 << (need - b)));
      if (fitsA === fitsB) continue;
      const axis = Number(fitsB);
      const c = components[index];
      const qty = axis ? b : a;
      const counts = range(cells.length + 1)
        .filter((i) => rest & (1 << i))
        .map((i) => i + known);
      const other = counts.length === 1 ? "exactly " + counts[0] : "one of " + counts.join(", ");
      const changes = fix(c, axis);
      const title = isParity ? "Count odd digits" : "Balance the groups";
      const what = isParity ? "odd digits" : "digits in " + groups[0].name;
      const involved = cells.filter((i) => part[ids[i]] === index);
      const others = cells.filter((i) => part[ids[i]] !== index);
      const source = others.length <= 5 && others.length ? list(others) : "The other cells";
      const group = involved.length <= 5 ? list(involved) : "The linked cells";
      const forced = c.sides[axis].length ? assignment(c.sides[axis], 0) : assignment(c.sides[axis ^ 1], 1);
      const reason = `${label} needs ${target} ${what}. ${source} can supply ${other}. ${group} can supply ${a} or ${b}, so ${qty} must come from this set. ${forced}`;
      publish({ kind: "quota", title, house: label, reason, focus: cells, changes, sides: c.sides });
    }
  }

  function sum(e: ElementSpec) {
    // Each repeated identity counts once per occurrence. Two equal-parity
    // terms cancel, even if the actual digit on that side is unknown.
    const target = e.kind === "arrow" ? 0 : e.value!;
    let parity = target & 1;
    const odd = new Set<number>();
    for (const cell of e.cells) {
      const id = ids[cell],
        k = groupOf(id);
      if (k >= 0) {
        parity ^= k === 0 ? 1 : 0;
        continue;
      }
      const index = part[id];
      parity ^= side[id];
      if (odd.has(index)) odd.delete(index);
      else odd.add(index);
    }
    if (!odd.size && parity) throw Error(`${nameOf(e)} cannot meet the required parity.`);
    if (odd.size !== 1) return;
    const [index] = odd;
    const c = components[index];
    const axis = parity ^ 1;
    const changes = fix(c, axis);
    if (!changes.length) return;
    const premise =
      e.kind === "arrow"
        ? "The bulb and shaft have the same parity."
        : `The total ${target} is ${target % 2 ? "odd" : "even"}.`;
    const counted = e.cells.map((i) => name(i)).join(" + ");
    const term = ids[e.cells.find((i) => part[ids[i]] === index)!];
    const reason = `${premise} In ${counted}, pairs of the same parity cancel. Opposite pairs count as one odd. This leaves ${name(term)} ${groupOf(term) === 0 ? "odd" : "even"}.`;
    publish({
      kind: "sum",
      title: nameOf(e) + " parity",
      focus: e.cells,
      changes,
      sides: c.sides,
      reason,
    });
  }
  function pair(edge: Edge) {
    const { left: l, right: r } = edge;
    const supports = project(edge, masks[l], masks[r], groups);
    let a = 0,
      b = 0;
    for (let j = 0; j < groups.length; j++) {
      if (!supports[j]) continue;
      a |= groups[j].mask;
      for (const g of groups) if (supports[j] & g.mask) b |= g.mask;
    }
    const changes = [...narrow([l], a), ...narrow([r], b)];
    if (changes.length) {
      const names = (mask: number) =>
        groups
          .filter((g) => g.mask & mask)
          .map((g) => g.name)
          .join(" or ");
      const why = edge.via === "Black dot" && isParity ? "Doubling a digit always gives an even digit. " : "";
      publish({
        kind: "pair",
        title: edge.via + " groups",
        focus: [l, r],
        changes,
        reason:
          why +
          `The remaining ${edge.via} pairs put ${name(l)} in ${names(a)} and ${name(r)} in ${names(b)}.`,
      });
    }
  }
  function quota(cells: number[], label: string) {
    for (const g of groups) {
      const required = size[g.mask];
      const possible = cells.filter((i) => masks[i] & g.mask);
      const known = possible.filter((i) => !(masks[i] & ~g.mask));
      if (known.length > required || possible.length < required)
        throw Error(`${label} cannot meet its group counts.`);
      const filled = known.length === required;
      if (!filled && possible.length !== required) {
        if (linked) linkedQuota(cells, label, g, possible, known.length, required);
        continue;
      }
      const changes = narrow(
        possible.filter((i) => masks[i] & ~g.mask),
        filled ? full ^ g.mask : g.mask,
      );
      if (changes.length)
        publish({
          kind: "quota",
          title: "Group quota",
          house: label,
          focus: cells,
          changes,
          reason:
            `${label} must have ${required} digits in ${g.name}. ` +
            (filled ? "All are accounted for." : "Only the highlighted positions can hold them."),
        });
    }
  }
  // A learned equal-group relation contributes either all its occurrences
  // in a house or none. A bitset of attainable counts avoids enumerating
  // assignments to the other groups.
  function linkedQuota(
    cells: number[],
    label: string,
    g: Category,
    possible: number[],
    known: number,
    required: number,
  ) {
    const sets = new Map<number, number[]>();
    for (const i of possible) {
      if (!(masks[i] & ~g.mask)) continue;
      const index = part[ids[i]];
      if (!sets.has(index)) sets.set(index, []);
      sets.get(index)!.push(i);
    }
    if (sets.size === possible.length - known) return;
    const parts: Contribution[] = Array.from(sets, ([index, c]) => ({ index, counts: [c.length, 0] }));
    const left = required - known;
    if (!(totals(parts) & (1 << left))) throw Error(`${label} cannot meet its group counts.`);
    for (const {
      index,
      counts: [weight],
    } of parts) {
      const rest = totals(parts, index);
      const on = weight <= left && !!(rest & (1 << (left - weight)));
      const off = !!(rest & (1 << left));
      if (on === off) continue;
      const involved = sets.get(index)!;
      const changes = narrow(involved, on ? g.mask : full ^ g.mask);
      if (!changes.length) continue;
      const alternatives = range(cells.length + 1).filter((i) => rest & (1 << i));
      const name = digitList(g.mask);
      const reason =
        `${label} needs ${left} more from ${name}. ` +
        (weight > left
          ? `${list(involved)} share a group. They would use ${weight} places, so none of them can be in ${name}.`
          : `The other cells can supply ${alternatives.join(" or ")}. ${list(involved)} must ${on ? "supply" : "avoid"} ${name}.`);
      publish({ kind: "quota", title: "Count linked groups", house: label, reason, focus: cells, changes });
    }
  }
  const sums = isParity
    ? p.elements.filter((e) => ["sum", "killer", "little", "arrow"].includes(e.kind))
    : [];
  const linked = components.some((c) => c.edges.length);
  // Every pass that continues strictly shrinks a finite digit domain.
  let previous;
  do {
    previous = steps.length;
    transfer();
    for (const { cells, label } of houses) {
      if (linked && groups.length === 2) balance(cells, label);
      else quota(cells, label);
    }
    for (const e of sums) sum(e);
    for (const e of edges) pair(e);
  } while (!oneStep && previous < steps.length);
  return { initial, steps };
}

// Replay the recorded masks without a second solver query. A step cannot
// reintroduce a digit or replace an unexamined cell with a solution value.
export function replayColors(proof: ColorProof, count = proof.steps.length) {
  if (!Number.isInteger(count) || count < 0 || count > proof.steps.length)
    throw Error("Choose a recorded step.");
  const masks = proof.initial.slice();
  for (let i = 0; i < count; i++)
    for (const [cell, next] of proof.steps[i].changes) {
      if (!next || (masks[cell] & next) !== next || masks[cell] === next)
        throw Error("This step no longer fits.");
      masks[cell] = next;
    }
  return masks;
}

export function parityMoves(p: Puzzle, position: Position): Move[] {
  if (
    position.visible ||
    p.fill ||
    p.oneUp ||
    !hasDigits(p) ||
    !p.elements.some(
      (e) =>
        binaryKinds.includes(e.kind) ||
        ["clone", "even", "odd", "values", "little", "sum", "killer", "arrow"].includes(e.kind),
    )
  )
    return [];
  return partitionMoves(p, position, colorGroups(p.n, "parity"));
}

export function colorMoves(p: Puzzle, position: Position, selected?: string) {
  if (position.visible || p.fill || p.oneUp || !hasDigits(p)) return [];
  const moves = parityMoves(p, position);
  for (const key of extraGroupings(p, position, selected)) {
    const choice = readGroups(p.n, key);
    if (choice.kind !== "parity") moves.push(...partitionMoves(p, position, choice.groups, choice.key));
  }
  return moves;
}

// The first cell is a stable representative within a single partition.
// Hints and searches keep the partition with each move and learned fact.
function partitionMoves(p: Puzzle, position: Position, groups: Category[], grouping?: string) {
  const { steps } = colorSteps(p, position, groups, true);
  const moves: Move[] = [];
  let members: ReturnType<typeof cloneIndex> | undefined;
  for (const step of steps) {
    const { focus, reason } = step;
    if (step.kind === "relation" && step.sides) {
      members ??= cloneIndex(p);
      const expand = (side: number[]) => side.flatMap((i) => members![i].cells);
      const sides: [number[], number[]] = [expand(step.sides[0]), expand(step.sides[1])];
      moves.push({
        title: grouping
          ? sides[1].length
            ? "Opposite groups"
            : "Same group"
          : sides[1].length
            ? "Opposite parity"
            : "Same parity",
        ...(grouping ? { grouping } : {}),
        byColor: true,
        focus,
        reason,
        sides,
        remove: [],
      });
      continue;
    }
    // Simple marked cells are already covered by the source rule.
    if (step.kind === "intersection" && (position.labels || grouping)) continue;
    if (step.kind === "restriction" && (grouping || !step.changes.some(([i]) => !focus.includes(i))))
      continue;
    if (!step.changes.length) continue;
    moves.push({
      title: step.title,
      ...(grouping ? { grouping } : {}),
      byColor: true,
      focus,
      reason,
      house: step.house,
      remove: step.changes.map(([i, mask]) => [i, position.masks[i] & ~mask]),
    });
  }
  return moves;
}

// Group identical eliminations only in the presentation. Bypass analysis
// must still see other ways to reach the same result.
export function combineHouseMoves(moves: Move[]) {
  const seen = new Map<string, Move>();
  const shown: Move[] = [];
  for (const m of moves) {
    if (!m.house) {
      shown.push(m);
      continue;
    }
    const signature =
      m.title +
      (m.grouping ? " " + m.grouping : "") +
      (m.label ? ` ${m.label.source} ${m.label.same} ${m.label.targets.join()}` : "") +
      " " +
      m.remove
        .map(([i, mask]) => i + "=" + mask)
        .sort()
        .join(",");
    const first = seen.get(signature);
    if (!first) {
      const copy = { ...m };
      seen.set(signature, copy);
      shown.push(copy);
      continue;
    }
    first.justifications ??= [{ house: first.house!, focus: first.focus, reason: first.reason }];
    if (!first.justifications.some((w) => w.house === m.house))
      first.justifications.push({ house: m.house, focus: m.focus, reason: m.reason });
  }
  return shown;
}
