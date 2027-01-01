import type { DomainProblem } from "./engine.js";
import type { Puzzle } from "./model.js";
import { hasDigits, routeLength } from "./route.js";
import type { Rule } from "./rules.js";

// Contiguous ranges in solver order. Only answer groups distinguish
// solutions by default. Other roles still participate in every constraint.
export interface VariableGroup {
  id: string;
  length: number;
  role: "answer" | "helper" | "derived" | "choice";
}

export function puzzleGroups(p: Puzzle) {
  const groups: (VariableGroup & { label: string })[] = [];
  const cells = p.n * p.n;
  function add(id: string, label: string, length = cells) {
    groups.push({ id, label, length, role: "answer" });
  }
  if (hasDigits(p)) add("digits", "Digits");
  if (p.field)
    add("layout", p.field.kind === "stars" ? "Stars" : p.field.kind === "snake" ? "Snake" : "Shading");
  // The incident edges determine cell use. Keep them in one answer group.
  if (p.route) add("route", "Route", routeLength(p.n, p.route));
  if (p.exterior?.cells.length) add("exterior", "Outside", p.exterior.cells.length);
  if (p.chaos) add("regions", "Regions");
  return groups;
}

function offsets(groups: readonly VariableGroup[]) {
  const starts = new Map<string, { start: number; length: number }>();
  let size = 0;
  for (const { id, length, role } of groups) {
    if (typeof id !== "string" || !id.trim() || starts.has(id)) throw Error("Name each variable group once.");
    if (!Number.isSafeInteger(length) || length < 1)
      throw Error("A variable group needs at least one position.");
    if (!["answer", "helper", "derived", "choice"].includes(role)) throw Error("Unknown variable role.");
    starts.set(id, { start: size, length });
    size += length;
  }
  return { size, starts };
}

// Resolve names at compile time. Rules can share a scalar, address any
// position, and repeat a read without copying a variable into another slot.
export function groupedProblem(
  definitions: readonly (Omit<VariableGroup, "length"> & { domains: ArrayLike<number> })[],
  compile: (slot: (id: string, position?: number) => number) => Rule[],
): DomainProblem {
  const groups = definitions.map(({ id, role, domains }) => ({ id, role, length: domains.length }));
  const { size, starts } = offsets(groups);
  const domains = new Uint16Array(size);
  let symbols = 0,
    index = 0;
  for (const group of definitions)
    for (let i = 0; i < group.domains.length; i++) {
      const mask = group.domains[i];
      if (!Number.isInteger(mask) || mask < 0 || mask > 65535) throw Error("Invalid variable domain.");
      domains[index++] = mask;
      symbols = Math.max(symbols, 32 - Math.clz32(mask));
    }
  const filters = compile((id, position = 0) => {
    const group = starts.get(id);
    if (!group || !Number.isInteger(position) || position < 0 || position >= group.length)
      throw Error("Unknown variable position in " + id + ".");
    return group.start + position;
  });
  return { groups, domains, filters, symbols: Math.max(1, symbols) };
}

// Addresses within a layer are relative to the compiled layer. The UI
// resolves durable cell and edge addresses before posting a worker job.
export type AnswerSelection = readonly (string | { group: string; positions: readonly number[] })[];

// A partition is selected as a whole. Its internal labels are assigned
// by the shape search and are never independent digit decisions.
export function answerProjection(
  groups: readonly VariableGroup[],
  selected: AnswerSelection | undefined,
  length: number,
  partition: boolean,
) {
  const { size, starts } = offsets(groups);
  if (size !== length) throw Error("Variable groups must cover the entire board.");
  const parts = selected ?? groups.filter((g) => g.role === "answer").map((g) => g.id);
  const included = new Uint8Array(length);
  const ids = new Set<string>();
  if (!parts.length) throw Error("Choose at least one answer group.");
  let route = false;
  for (const part of parts) {
    const id = typeof part === "string" ? part : part.group;
    const group = starts.get(id);
    if (!group || ids.has(id)) throw Error("Choose different answer groups.");
    ids.add(id);
    const { start, length } = group;
    if (typeof part === "string") {
      included.fill(1, start, start + length);
      if (id === "route") route = true;
    } else {
      if (partition && id === "regions") throw Error("Count partitions as a whole.");
      if (!part.positions.length) throw Error("Choose at least one position.");
      for (const i of part.positions) {
        if (!Number.isInteger(i) || i < 0 || i >= length || included[start + i])
          throw Error("Choose different positions in the answer group.");
        included[start + i] = 1;
      }
    }
  }
  if (!included.includes(0)) return;
  const regions = partition && ids.has("regions");
  const end = partition ? starts.get("regions")!.start : length;
  const slots = [];
  for (let i = 0; i < end; i++) if (included[i]) slots.push(i);
  return { included, slots: Uint32Array.from(slots), regions, route };
}
