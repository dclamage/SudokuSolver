import { puzzleGroups, type AnswerSelection } from "./answer-groups.js";
import type { Puzzle } from "./model.js";
import { edgeId, routeEdges } from "./route.js";

// Local analysis preferences use stable physical addresses, never current
// indices into the mutable lists of outside cells and route edges.
export type ScopeKind = "digits" | "layout" | "visits" | "links" | "exterior";
export type ScopeMarks = Partial<Record<ScopeKind, number[]>>;
export interface AnswerScope {
  id: string;
  label: string;
  n: number;
  marks: ScopeMarks;
}
export interface ScopeChoice {
  id: string;
  label: string;
  parts: AnswerSelection;
  length: number;
}
export type AnswerOptions = (Omit<ScopeChoice, "parts"> & { parts?: AnswerSelection })[];
export const scopeKinds: ScopeKind[] = ["digits", "layout", "visits", "links", "exterior"];

export function savedScopes(data: unknown): AnswerScope[] {
  if (!Array.isArray(data)) return [];
  const found = new Set<string>();
  return data.filter((s) => {
    if (
      !s ||
      typeof s.id !== "string" ||
      !/^scope-\d{1,6}$/.test(s.id) ||
      found.has(s.id) ||
      !Number.isInteger(s.n) ||
      s.n < 4 ||
      s.n > 16 ||
      typeof s.label !== "string" ||
      !s.label.trim() ||
      s.label.length > 32 ||
      !s.marks ||
      typeof s.marks !== "object"
    )
      return false;
    let values = 0;
    for (const [key, marks] of Object.entries(s.marks)) {
      if (
        !scopeKinds.includes(key as ScopeKind) ||
        !Array.isArray(marks) ||
        marks.length > 2048 ||
        marks.some((m) => !Number.isSafeInteger(m) || m < 0) ||
        new Set(marks).size !== marks.length
      )
        return false;
      values += marks.length;
    }
    if (!values) return false;
    found.add(s.id);
    return true;
  });
}

// If even one address goes away, retire the entire option until restored.
// Dropping one position would silently change which answers are distinct.
export function resolveScope(p: Puzzle, s: AnswerScope): ScopeChoice | undefined {
  if (p.n !== s.n) return;
  const layers = puzzleGroups(p);
  const addresses = new Map<string, number[]>();
  const cells = p.n * p.n;
  let length = 0;
  for (const kind of scopeKinds) {
    const marks = s.marks[kind];
    if (!marks?.length) continue;
    const id = kind === "visits" || kind === "links" ? "route" : kind;
    if (!layers.some((g) => g.id === id)) return;
    const positions = addresses.get(id) ?? [];
    const all =
      kind === "links"
        ? routeEdges(p.n, p.route!).map(([a, b]) => edgeId(a, b))
        : kind === "exterior"
          ? p.exterior!.cells.map((c) => c.id)
          : undefined;
    for (const m of marks) {
      const i = all ? all.indexOf(m) : m;
      if (i < 0 || (!all && i >= cells)) return;
      positions.push(kind === "links" ? cells + i : i);
      length++;
    }
    addresses.set(id, positions);
  }
  if (!length) return;
  const parts = Array.from(addresses, ([group, positions]) => ({ group, positions }));
  return { id: s.id, label: s.label, length, parts };
}

export function answerOptions(p: Puzzle, saved: AnswerScope[]): AnswerOptions {
  const groups: AnswerOptions = puzzleGroups(p);
  if (saved.length) groups.push(...saved.map((s) => resolveScope(p, s)).filter((s) => !!s));
  return groups;
}
export function answerParts(groups: AnswerOptions, ids?: string[]): AnswerSelection | undefined {
  if (ids?.length === 1) return groups.find((s) => s.id === ids[0])?.parts ?? ids;
  return ids;
}
