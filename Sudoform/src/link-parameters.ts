import type { ElementSpec } from "./model.js";

export function declarations(source: string) {
  return source
    .split(/[;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(?:(shared)\s+)?([a-z][a-z_0-9]{0,19})\s*=\s*(\d+)\s*\.\.\s*(\d+)$/.exec(line);
      if (!m) throw Error("Write each unknown like red = 1..4 or shared red = 1..4.");
      const [, shared, name, a, b] = m;
      return { name, shared: !!shared, lo: Number(a), hi: Number(b) };
    });
}

export const sharesParameters = (e: ElementSpec) =>
  !!e.linked && /(?:^|[;\n])\s*shared\s+[a-z]/.test(e.linked.unknowns);

interface Domain {
  name: string;
  lo: number;
  hi: number;
  members: ElementSpec[];
}

// Only names that cross clue boundaries need join slots. Disjoint sets
// stay independent, even when the product of their sizes is very large.
export function parameterGroups(elements: ElementSpec[]) {
  const ranges = new Map<string, Domain>();
  for (const e of elements) {
    if (!sharesParameters(e)) continue;
    for (const { name, shared, lo, hi } of declarations(e.linked!.unknowns)) {
      if (!shared) continue;
      const d = ranges.get(name) ?? { name, lo, hi, members: [] };
      d.members.push(e);
      d.lo = Math.max(d.lo, lo);
      d.hi = Math.min(d.hi, hi);
      ranges.set(name, d);
    }
  }
  const edges = new Map<ElementSpec, Domain[]>();
  for (const d of ranges.values())
    if (d.members.length > 1)
      for (const e of d.members) {
        if (!edges.has(e)) edges.set(e, []);
        edges.get(e)!.push(d);
      }
  const groups = [];
  for (const first of edges.keys()) {
    const members = new Set([first]);
    const domains = new Set<Domain>();
    for (const e of members) {
      for (const d of edges.get(e)!)
        if (!domains.has(d)) {
          domains.add(d);
          for (const other of d.members) members.add(other);
        }
      edges.delete(e);
    }
    let size = 1;
    for (const d of domains) size *= Math.max(0, d.hi - d.lo + 1);
    if (size > 4096)
      throw Error(
        "Use at most 4,096 combinations of shared values in one connected set of clues. Narrow a range or make an unknown local.",
      );
    groups.push({ members: [...members], domains: [...domains], size });
  }
  return groups;
}
