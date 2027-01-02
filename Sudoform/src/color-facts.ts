import { range, symbol, type Puzzle } from "./model.js";
import { bit, digits, size } from "./rules.js";

export interface Category {
  name: string;
  short: string;
  mask: number;
}

export function colorGroups(n: number, kind: string, custom = ""): Category[] {
  const numbers = range(n).map((i) => i + 1);
  const group = (name: string, short: string, test: (d: number) => boolean) => ({
    name,
    short,
    mask: numbers.reduce((m, d) => (test(d) ? m | bit(d) : m), 0),
  });
  switch (kind) {
    case "parity":
      return [group("Odd", "O", (v) => !!(v & 1)), group("Even", "E", (v) => !(v & 1))];
    case "thirds":
      return ["Low", "Middle", "High"].map((name, i) =>
        group(name, name[0], (v) => Math.floor(((v - 1) * 3) / n) === i),
      );
    case "bands":
      return range(Math.ceil(n / 3)).map((i) => {
        const name = n === 9 ? ["Low","Middle","High"][i] : "Band " + (i + 1);
        return group(name, n === 9 ? name[0] : String(i + 1), (d) => Math.floor((d - 1) / 3) === i);
      });
    case "halves":
      return [
        group("Low", "L", (d) => d < (n + 1) / 2),
        ...(n % 2 ? [group("Middle", "M", (d) => d === (n + 1) / 2)] : []),
        group("High", "H", (d) => d > (n + 1) / 2),
      ];
    case "mod3":
      return [0, 1, 2].map((i) => group("Remainder " + i, String(i), (v) => v % 3 === i));
    case "prime":
      return [
        group("Prime", "P", (v) => [2, 3, 5, 7, 11, 13].includes(v)),
        group("Nonprime", "N", (v) => ![2, 3, 5, 7, 11, 13].includes(v)),
      ];
    case "custom": {
      const parts = custom.toUpperCase().replace(/\s/g, "").split("/");
      const all = numbers.map(symbol).join("");
      if (
        parts.length < 2 ||
        parts.length > n ||
        parts.includes("") ||
        parts.join("").split("").sort().join("") !== all
      )
        throw Error(`Use each of ${all} once. Separate groups with /.`);
      return parts.map((s, i) => group("Group " + (i + 1), String(i + 1), (d) => s.includes(symbol(d))));
    }
    default:
      throw Error("Choose a grouping.");
  }
}

export function digitList(mask: number) {
  return digits(mask).map(symbol).join("");
}

// Only unconditional clone rules link identities. A clone inside an
// alternative may never be active, even if its letter appears in the grid.
export function cloneIndex(p: Puzzle) {
  const cells = range(p.n * p.n);
  const root = cells.slice();
  function find(i: number) {
    while (root[i] !== i) i = root[i];
    return i;
  }
  const clones = p.elements.filter((e) => e.kind === "clone" && e.cells.length);
  for (const e of clones) {
    const first = find(e.cells[0]);
    for (const i of e.cells) root[find(i)] = first;
  }
  const identities = cells.map(() => ({
    labels: [] as string[],
    cells: [] as number[],
    mask: (1 << p.n) - 1,
  }));
  for (const e of clones) identities[find(e.cells[0])].labels.push(e.label!);
  return cells.map((i) => {
    const id = identities[find(i)];
    id.cells.push(i);
    return id;
  });
}

// These are facts about solution support. They cannot serve as a human
// derivation. Each call owns its local copy of the label domains.
export function colorFacts(p: Puzzle, data: { masks: number[]; pending?: number[] }, groups: Category[]) {
  const members = cloneIndex(p);
  if (data.pending?.some(Boolean)) throw Error("Waiting for confirmed candidates.");
  if (members.some((_, i) => !data.masks[i]))
    throw Error("No solution. Check the grid before reading colors.");
  members.forEach((id, i) => (id.mask &= data.masks[i]));
  if (members.some((id) => !id.mask)) throw Error("A clone has no shared candidate.");
  const category = members.map(({ mask }) => groups.findIndex((g) => (mask & g.mask) === mask));
  return {
    members,
    category,
    known: category.filter((i) => i >= 0).length,
    fixed: members.filter((id) => size[id.mask] === 1).length,
  };
}
