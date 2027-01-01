import { credit, itemKey, type Credit } from "./library-item.js";

// Slots are the distinct cells in traversal order. A method file contains
// a proposal to check, never a trusted move or a copy of a puzzle.
export interface Method extends Credit {
  format: "pencilshire-method-1";
  source?: Credit;
  n: number;
  clues: { key: string; slots: number[] }[];
  houses: number[][];
  facts: [number, number][];
  target: number;
  keep: number;
  note: string;
}

const valid = (i: number, limit: number) => Number.isSafeInteger(i) && i >= 0 && i < limit;
export function readMethod(m: Method): Method {
  const info = credit(m);
  if (
    m.format !== "pencilshire-method-1" ||
    !valid(m.n, 17) ||
    m.n < 4 ||
    !Array.isArray(m.clues) ||
    !m.clues.length ||
    m.clues.length > 8 ||
    !Array.isArray(m.houses) ||
    m.houses.length > 8 ||
    !Array.isArray(m.facts) ||
    m.facts.length > 32 ||
    typeof m.note !== "string" ||
    m.note.length > 360
  )
    throw Error("Choose up to eight connected clues, eight houses and a short nudge.");
  let size = 0,
    chars = 0;
  const clues = m.clues.map((c, i) => {
    if (
      !c ||
      typeof c.key !== "string" ||
      !c.key.length ||
      (chars += c.key.length) > 8192 ||
      !Array.isArray(c.slots) ||
      !c.slots.length ||
      c.slots.length > 64 ||
      (i > 0 && !c.slots.some((j) => valid(j, size)))
    )
      throw Error("Use a connected pattern of short clues.");
    for (const j of c.slots) {
      if (j === size) size++;
      if (!valid(j, size) || size > Math.min(m.n * m.n, 32))
        throw Error("Use at most 32 cells in a connected pattern.");
    }
    return { key: c.key, slots: c.slots.slice() };
  });
  const slot = (j: number) => valid(j, size);
  const mask = (v: number) => valid(v, (1 << m.n) - 1) && v !== 0;
  if (!slot(m.target) || !mask(m.keep)) throw Error("Choose a target on the clues and a subset of digits.");
  const houses = m.houses.map((h) => {
    if (!Array.isArray(h) || h.length < 2 || h.length > m.n || !h.every(slot) || new Set(h).size !== h.length)
      throw Error("Each cited house must contain at least two cells of the pattern.");
    return h.slice();
  });
  const seen = new Set<number>();
  const facts = m.facts.map((a): [number, number] => {
    if (!Array.isArray(a) || a.length !== 2 || !slot(a[0]) || !mask(a[1]) || seen.has(a[0]))
      throw Error("Use one candidate condition per pattern cell.");
    seen.add(a[0]);
    if (a[0] === m.target && !(a[1] & ~m.keep))
      throw Error("The conclusion already follows from the target’s candidate list. Remove that premise.");
    return [a[0], a[1]];
  });
  return {
    ...info,
    format: m.format,
    ...(m.source !== undefined ? { source: credit(m.source) } : {}),
    n: m.n,
    clues,
    houses,
    facts,
    target: m.target,
    keep: m.keep,
    note: m.note.trim(),
  };
}

export function validateMethods(input?: Method[]) {
  if (input === undefined) return;
  if (!Array.isArray(input) || input.length > 32) throw Error("Use up to 32 techniques per puzzle.");
  const ids = new Set<string>();
  for (const m of input) {
    const key = itemKey(readMethod(m));
    if (ids.has(key)) throw Error("This technique revision is already in the puzzle.");
    ids.add(key);
  }
}
