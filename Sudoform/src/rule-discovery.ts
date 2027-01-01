import { blank, ambiguousLine, ruleGroup, nameOf, type Puzzle, type ElementSpec } from "./model.js";
import {
  type Definition,
  type Pack,
  type Parameter,
  makeDefinition,
  mergePack,
  latest,
  placement,
  libraryKey,
  storedPack,
  emptyPack,
} from "./library.js";
import { itemKey, newId, ruleCredit, type RuleCredit } from "./library-item.js";
import { preset, examples, type Example } from "./recipe-presets.js";
import { isStamp, isGlobal } from "./recipe.js";

const cache = new Map<number, Definition[]>();

// These starters use the same validated definitions and placement tools
// as saved rules. Only build them when a setter searches or opens the library.
export function starterRules(n: number): readonly Definition[] {
  const stored = cache.get(n);
  if (stored) return stored;
  const board = blank(n);
  const build = (id: string, name: string, e: ElementSpec, parameters: Parameter[] = []) =>
    makeDefinition(board, e, name, "pencilshire-" + id + "-" + n, 1, parameters, { creator: "Pencilshire" });
  const recipe = (id: Example, cells = [0, 1, 2], parameter = "") => {
    const e = preset(id, n);
    if (!isGlobal(e.recipe) && !isStamp(e.recipe)) e.cells = cells;
    if (id === "steps") e.cuts = [1];
    if (id === "little") e.cells = Array.from({ length: n }, (_, i) => i * (n + 1));
    return build(id, examples[id], e, parameter ? [{ leaf: 0, name: parameter }] : []);
  };
  const rules = [
    recipe("ten", [0, 1, 2, 3], "Segment total"),
    recipe("steps", [0, 1, 2], "Difference"),
    build("ambiguous-line", "Renban or region sum", ambiguousLine([0, 1, 2])),
    recipe("flat"),
    recipe("taxicab"),
    recipe("knight"),
    recipe("ambiguous"),
    recipe("dots"),
    recipe(
      "run",
      Array.from({ length: Math.min(5, n) }, (_, i) => i),
    ),
    recipe("psycho", [0, 1], "Total"),
    recipe("product", [0, 1], "Product"),
    recipe("little", [], "Sum"),
    build(
      "twins",
      "Twin sums",
      ruleGroup("all", [
        { kind: "sum", cells: [0, 1], value: n + 1 },
        { kind: "sum", cells: [n, n + 1], value: n + 1 },
      ]),
      [
        { leaf: 0, name: "Total" },
        { leaf: 1, name: "Total" },
      ],
    ),
  ];
  cache.set(n, rules);
  return rules;
}

export const isOwnRule = (pack: Pack, d: RuleCredit) => !!pack.local?.own.includes(itemKey(d));
export const pinnedRule = (pack: Pack, d: Definition) =>
  pack.rules.some((t) => itemKey(t) === itemKey(d)) && !pack.local?.unpinned.includes(itemKey(d));

export function saveRule(pack: Pack, d: Definition, own = false) {
  const next = mergePack(pack, [d]);
  const local = (next.local ??= { unpinned: [], own: [] });
  const key = itemKey(d);
  local.unpinned = local.unpinned.filter((k) => k !== key);
  if (own && !local.own.includes(key)) local.own.push(key);
  return next;
}

export function unpinRule(pack: Pack, d: Definition) {
  if (!pinnedRule(pack, d)) return pack;
  const local = pack.local ?? { unpinned: [], own: [] };
  return { ...pack, local: { own: local.own, unpinned: [...local.unpinned, itemKey(d)] } };
}

export function removeRule(pack: Pack, d: Definition): Pack {
  const key = itemKey(d);
  return {
    ...pack,
    rules: pack.rules.filter((t) => itemKey(t) !== key),
    ...(pack.local
      ? {
          local: {
            own: pack.local.own.filter((k) => k !== key),
            unpinned: pack.local.unpinned.filter((k) => k !== key),
          },
        }
      : {}),
  };
}

export function createRule(
  p: Puzzle,
  e: ElementSpec,
  name: string,
  creator: string,
  parameters: Parameter[],
  pack: Pack,
  revise: boolean,
) {
  const parent = e.library;
  if (revise) {
    const versions = pack.rules.filter((d) => d.id === parent?.id);
    if (!parent || !versions.length || (parent.creator && !isOwnRule(pack, parent)))
      throw Error("Remix someone else’s rule to make your own version.");
    return makeDefinition(
      p,
      e,
      name,
      parent.id,
      Math.max(...versions.map((d) => d.revision)) + 1,
      parameters,
      { creator: parent.creator ?? creator, source: parent.source },
    );
  }
  return makeDefinition(p, e, name, newId(), 1, parameters, {
    creator,
    source: parent ? ruleCredit(parent) : undefined,
  });
}

export function discoverRules(pack: Pack, n: number) {
  const seen = new Set(pack.rules.map(itemKey));
  return [...pack.rules, ...starterRules(n).filter((d) => !seen.has(itemKey(d)))];
}

export function ruleMatches(d: Definition, query: string) {
  const text = [
    d.name,
    d.creator,
    d.source?.creator,
    d.source?.name,
    d.rule.kind,
    nameOf(d.rule),
    placement(d.rule),
    ...d.parameters.map((x) => x.name),
  ]
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((t) => text.includes(t));
}

// The palette re-renders on every keystroke. Reuse the validated pack
// until a local edit or another browser tab changes the stored record.
let raw: string | null = null,
  known = emptyPack();
export function paletteRules(n: number, query: string) {
  try {
    const text = localStorage.getItem(libraryKey);
    if (raw !== text) {
      known = text ? storedPack(text) : emptyPack();
      raw = text;
    }
  } catch {
    raw = null;
    known = emptyPack();
  }
  const pinned = latest(known, n);
  const seen = new Set(pinned.map(itemKey));
  return [
    ...pinned,
    ...starterRules(n).filter((d) => !seen.has(itemKey(d)) && !known.local?.unpinned.includes(itemKey(d))),
  ]
    .filter((d) => ruleMatches(d, query))
    .slice(0, 8);
}
