import { type Method, readMethod } from "./method-model.js";
import { clueKey } from "./method.js";
import { blank, range, isKind, tools, type Puzzle } from "./model.js";
import { digitList } from "./color-facts.js";
import { itemKey, newId, credit } from "./library-item.js";
import { LocalLibrary } from "./local-library.js";

export function starterMethods(n: number): Method[] {
  const full = (1 << n) - 1;
  const arrow = { key: clueKey({ kind: "arrow", cells: [] }), slots: [0, 1, 2] };
  const dot = (value: number) => ({ key: clueKey({ kind: "dot", cells: [], value }), slots: [1, 2] });
  const chain = clueKey({ kind: "thermo", cells: [] });
  const data = {
    format: "pencilshire-method-1" as const,
    n,
    creator: "Pencilshire",
    revision: 1,
    target: 0,
    houses: [],
    facts: [],
  };
  return [
    {
      ...data,
      name: "Odd bulb",
      id: "pencilshire-odd-bulb-" + n,
      clues: [arrow, dot(1)],
      keep: 0x5555 & full,
      note: "What happens when you add two consecutive numbers?",
    },
    {
      ...data,
      name: "Triple bulb",
      id: "pencilshire-triple-bulb-" + n,
      clues: [arrow, dot(2)],
      keep: 0x4924 & full,
      note: "Can you write both shaft digits in terms of the smaller one?",
    },
    {
      ...data,
      name: "Linked thermometers",
      id: "pencilshire-thermos-" + n,
      clues: [
        { key: chain, slots: [0, 1] },
        { key: chain, slots: [1, 2] },
      ],
      keep: full >>> 2,
      note: "Follow both thermometers through their shared cell. How many larger digits do you need?",
    },
  ].map(readMethod);
}

export function exampleIndex(m: Method) {
  if (!m.id.startsWith("pencilshire-")) return -1;
  return starterMethods(m.n).findIndex(
    (t) => itemKey(t) === itemKey(m) && JSON.stringify(t) === JSON.stringify(readMethod(m)),
  );
}
export function methodExample(m: Method) {
  const i = exampleIndex(m);
  if (i === -1) return;
  const p = blank(m.n);
  p.title = m.name;
  p.elements =
    i === 2
      ? [
          { kind: "thermo", cells: [0, 1] },
          { kind: "thermo", cells: [1, 1 + m.n] },
        ]
      : [
          { kind: "arrow", cells: [2, 1, 0] },
          { kind: "dot", cells: [0, 1], value: i + 1 },
        ];
  p.methods = [readMethod(m)];
  return p;
}

let starters: Method[] | undefined;
export class MethodLibrary extends LocalLibrary<Method> {
  constructor(storage?: Storage) {
    super(
      storage,
      "pencilshire.methods.v1",
      (starters ??= range(13).flatMap((i) => starterMethods(i + 4))),
      readMethod,
    );
  }
}

export function role(i: number) {
  return String.fromCharCode(65 + (i % 26)) + (i >= 26 ? "2" : "");
}
export function methodRules(m: Method) {
  const path = (slots: number[]) => slots.map(role).join("–");
  const clauses = m.clues.map((c) => {
    let name = "Clue";
    try {
      const [kind, value] = JSON.parse(c.key);
      if (isKind(kind)) {
        name =
          kind === "dot"
            ? value === 2
              ? "Black dot"
              : "White dot"
            : tools[kind][0] + (Number.isFinite(value) ? " " + value : "");
      }
    } catch {
      /* Unknown signatures cannot match any live clue. */
    }
    return name + " " + path(c.slots);
  });
  for (const h of m.houses) clauses.push("Shared house " + path(h));
  for (const [slot, mask] of m.facts) clauses.push(role(slot) + " in " + digitList(mask));
  return clauses.join(" · ") + " ⇒ " + role(m.target) + " in " + digitList(m.keep);
}

export function reviseMethod(m: Method, own: boolean): Method {
  return {
    ...readMethod(m),
    ...(own
      ? { revision: m.revision + 1 }
      : { source: credit(m), id: newId(), revision: 1, name: m.name.slice(0, 53) + " remix", creator: "" }),
  };
}

export function addMethod(p: Puzzle, m: Method) {
  const d = readMethod(m);
  if (d.n !== p.n) throw Error("This technique needs a " + d.n + "×" + d.n + " board.");
  const methods = p.methods ?? [];
  const match = methods.find((t) => itemKey(t) === itemKey(d));
  if (match) {
    if (JSON.stringify(readMethod(match)) !== JSON.stringify(d))
      throw Error("This revision in the puzzle has different rules. Remix it first.");
    return methods;
  }
  const rest = methods.filter((t) => t.id !== d.id);
  if (rest.length >= 32) throw Error("The puzzle already uses 32 techniques.");
  return [...rest, d];
}
