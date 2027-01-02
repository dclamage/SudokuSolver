import { type Category, colorGroups, digitList } from "./color-facts.js";
import type { Puzzle } from "./model.js";
import type { Position } from "./logic.js";

export type Sides = [number[], number[]];

// A hint keeps the actual partition. Labels and UI option order can change
// without silently reinterpreting a learned relationship.
export const groupKey = (groups: Category[]) => groups.map((g) => digitList(g.mask)).join("/");
export function groupChoices(n: number) {
  const kinds = [
    ["parity", "Parity"],
    ["halves", n % 2 ? "Low, middle, high" : "Low and high"],
    ["bands", "Entropy"],
    ["mod3", "Modulo 3"],
    ["prime", "Primality"],
  ];
  if (n % 3 === 0 && n !== 9) kinds.push(["thirds", "Thirds"]);
  return kinds
    .map(([kind, title]) => {
      const groups = colorGroups(n, kind);
      return { kind, title, groups, key: groupKey(groups) };
    })
    .filter((entry, i, all) => all.findIndex((item) => item.key === entry.key) === i);
}
export function readGroups(n: number, key: string) {
  if (typeof key !== "string" || key.length > 64) throw Error("Choose a valid digit grouping.");
  const groups = colorGroups(n, "custom", key);
  // Equivalent partitions share the same facts, regardless of input order.
  const order = (g: Category[]) =>
    g
      .map((c) => c.mask)
      .sort((a, b) => a - b)
      .join();
  const normalized = order(groups);
  const named = groupChoices(n).find((c) => order(c.groups) === normalized);
  if (named) return named;
  groups.sort((a, b) => (a.mask & -a.mask) - (b.mask & -b.mask));
  groups.forEach((g, i) => {
    g.name = "Group " + (i + 1);
    g.short = String(i + 1);
  });
  return { kind: "custom", title: "My groups", groups, key: groupKey(groups) };
}
export function validGrouping(n: number, key: string) {
  try {
    const c = readGroups(n, key);
    return c.kind !== "parity" && c.key === key;
  } catch {
    return false;
  }
}

export function groupLinks(s: Position, key?: string): Sides[] | undefined {
  return key ? s.groupLinks?.[key] : s.parity;
}

export function viewedGrouping(n: number, s: Position, move?: import("./logic.js").Move, selected?: string) {
  if (move?.byColor) return move.grouping;
  if (selected) return selected === groupKey(colorGroups(n, "parity")) ? undefined : selected;
  return s.activeGrouping;
}

export function extraGroupings(p: Puzzle, s: Position, selected?: string) {
  const keys = new Set<string>();
  if (selected) keys.add(selected);
  if (p.elements.some((e) => e.kind === "entropy")) keys.add(groupKey(colorGroups(p.n, "bands")));
  if (p.elements.some((e) => e.kind === "modular")) keys.add(groupKey(colorGroups(p.n, "mod3")));
  for (const h of p.hints ?? [])
    if (h.n === p.n) {
      if (h.grouping) keys.add(h.grouping);
      if (h.partitions) for (const key of h.partitions) keys.add(key);
    }
  if (s.groupLinks) for (const key of Object.keys(s.groupLinks)) keys.add(key);
  return keys;
}
