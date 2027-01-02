import { cloneIndex, digitList } from "./color-facts.js";
import { different, initialLabels } from "./label-state.js";
import type { Move, Position } from "./logic.js";
import { enabled, groups, rc, type Puzzle } from "./model.js";
import { hasDigits } from "./route.js";
import { size } from "./rules.js";

export function startLabels(p: Puzzle) {
  if (!p.elements.some((e) => e.kind === "clone") || !hasDigits(p) || p.fill || p.oneUp) return;
  return initialLabels(
    cloneIndex(p).map((id) => id.cells[0]),
    groups(p),
  );
}

export interface LabelView {
  name: string;
  copies: number[];
  possible: number[];
  mask: number;
}

// Project a digit position onto an unknown value, such as the digit
// shared by all copies of A. Every house still needs that value once.
function labelContext(p: Puzzle, s: Position) {
  if (!s.labels || s.visible) return;
  const n = p.n;
  const { root } = s.labels;
  const copies = root.map(() => [] as number[]);
  const masks = new Uint16Array(root.length).fill((1 << n) - 1);
  const names = new Map<number, string>();
  for (let i = 0; i < root.length; i++) {
    copies[root[i]].push(i);
    masks[root[i]] &= s.masks[i];
  }
  for (const e of p.elements) {
    if (e.kind !== "clone" || !e.cells.length) continue;
    const id = root[e.cells[0]];
    const prev = names.get(id);
    names.set(id, prev ? prev + "/" + e.label : e.label!);
  }
  for (const [cell,name] of Object.entries(s.labels.aliases??{})) {
    const id=root[+cell], prev=names.get(id);
    names.set(id, prev ? prev + "/" + name : name);
  }
  function view(id: number): LabelView {
    const possible: number[] = [];
    for (let i = 0; i < root.length; i++)
      if (id !== root[i] && masks[id] & masks[root[i]] && !different(s.labels!, id, root[i]))
        possible.push(i);
    return { name: names.get(id)!, copies: copies[id], possible, mask: masks[id] };
  }
  return { root, names, copies, masks, view };
}

export function inspectLabel(p: Puzzle, s: Position, cell: number) {
  const context = labelContext(p, s);
  if (!context) return;
  const id = context.root[cell];
  if (context.names.has(id)) return context.view(id);
}

export function labelList(p: Puzzle, s: Position) {
  return [...(labelContext(p, s)?.names.entries() ?? [])];
}

// Preserve the original corner labels. Teal annotations fill in the cells
// proved along the path and live only in the current logical view.
export function addedLabels(p: Puzzle, s: Position) {
  if (!s.labels || s.visible) return;
  const { root } = s.labels;
  const marks = new Set<number>();
  const names = new Map<number, string>();
  for (const e of p.elements) {
    if (e.kind !== "clone" || !e.cells.length) continue;
    const id = root[e.cells[0]];
    if (!names.has(id)) names.set(id, e.label!);
    for (const c of e.cells) marks.add(c);
  }
  for (const [cell,name] of Object.entries(s.labels.aliases??{})) {
    const id=root[+cell];
    if(!names.has(id)) names.set(id,name);
  }
  return root.map((key, i) => (marks.has(i) ? undefined : names.get(key)));
}

export function labelMoves(p: Puzzle, s: Position): Move[] {
  const ctx = labelContext(p, s);
  if (!ctx) return [];
  const { names, root, masks, copies } = ctx;
  const { n } = p,
    h = enabled(p);
  const houses = groups(p);
  const labels = [h.rows && "Row", h.columns && "Column", h.regions && "Region"].filter(Boolean);
  const at = (i: number) => rc(i, n);
  const locations = (cells: number[]) => cells.map(at).join(", ");
  const houseName = (index: number) => labels[Math.floor(index / n)] + " " + ((index % n) + 1);
  const moves: Move[] = [];
  const byCell = root.map(() => [] as number[]);
  houses.forEach((cells, index) => {
    for (const c of cells) byCell[c].push(index);
  });
  for (const [source, name] of names) {
    const mask = masks[source];
    if (!mask) throw Error(`No digit is possible in every copy of ${name}.`);
    const known = copies[source];
    const remove: Move["remove"] = [];
    for (const i of known) if (s.masks[i] & ~mask) remove.push([i, s.masks[i] & ~mask]);
    if (remove.length) {
      moves.push({
        title: "Shared candidates",
        reason: `The ${known.length} copies of ${name} must all use the same digit. Their common candidates are ${digitList(mask)}.`,
        focus: known,
        remove,
      });
    }
    if (size[mask] === 1 || (known.length === n && houses.length)) continue;
    const available = new Uint8Array(root.length);
    for (const i of ctx.view(source).possible) available[i] = 1;
    function blockers(cells: number[]) {
      const left = new Set(cells.filter((i) => !available[i]));
      const reasons: string[] = [];
      // Cover direct exclusions with the fewest broad houses first. A
      // clone in another house can rule out a cell that sees no copy.
      const occupied = [...new Set(known.flatMap((i) => byCell[i]))];
      const used: string[] = [];
      while (left.size) {
        let best = -1,
          count = 0;
        for (const j of occupied) {
          let hits = 0;
          for (const i of houses[j]) if (left.has(i)) hits++;
          if (hits > count) {
            best = j;
            count = hits;
          }
        }
        if (best < 0) break;
        used.push(houseName(best));
        for (const i of houses[best]) left.delete(i);
      }
      if (used.length) {
        const last = used.pop()!;
        const what = used.length ? used.join(", ") + " and " + last : last;
        reasons.push(what + (used.length ? " already contain " : " already contains ") + name + ".");
      }
      for (const i of left) {
        const other = names.get(root[i]) ?? at(i);
        const witness = occupied.find((j) => houses[j].some((c) => root[c] === root[i]));
        if (witness !== undefined)
          reasons.push(`${other} sees ${name} in ${houseName(witness).toLowerCase()}.`);
        else if (!(masks[root[i]] & mask)) reasons.push(`${other} and ${name} have no common candidate.`);
        else reasons.push(`${other} was already ruled out for ${name}.`);
      }
      return reasons.join(" ");
    }
    for (const [index, cells] of houses.entries()) {
      if (cells.length !== n || cells.some((i) => root[i] === source)) continue;
      const possible = cells.filter((i) => available[i]);
      const from = houseName(index);
      if (!possible.length) throw Error(`${from} has no place for ${name}.`);
      if (possible.length === 1) {
        const target = possible[0],
          other = names.get(root[target]);
        const title = other ? "Merge labels" : "Place a label";
        const why = other
          ? `Only ${at(target)} remains, so ${other} and ${name} are the same digit.`
          : `That leaves only ${at(target)} for ${name}.`;
        moves.push({
          title,
          house: from,
          focus: cells,
          remove: [],
          label: { name, source, targets: [target], same: true },
          reason: `${from} needs ${name}. ${blockers(cells)} ${why}`,
        });
        continue;
      }
      // Only houses passing through the first possible cell can contain
      // every remaining occurrence. This also covers irregular regions.
      for (const j of byCell[possible[0]]) {
        if (j === index || !possible.every((c) => byCell[c].includes(j))) continue;
        const targets = houses[j].filter((c) => available[c] && !possible.includes(c));
        if (!targets.length) continue;
        const to = houseName(j);
        const title = from.startsWith("Region")
          ? "Label pointing"
          : to.startsWith("Region")
            ? "Label claiming"
            : "Locked label";
        moves.push({
          title,
          house: from,
          focus: cells,
          remove: [],
          label: { name, source, targets, same: false },
          reason: `${from} needs ${name}. ${blockers(cells)} Its only places are ${locations(possible)}, all in ${to.toLowerCase()}. No other cell in ${to.toLowerCase()} can be ${name}.`,
        });
      }
    }
  }
  return moves;
}
